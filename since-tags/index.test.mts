import * as util from 'node:util';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import * as childProcess from 'node:child_process';

import * as ts from 'typescript';
import { describe, afterEach, beforeEach, it, expect, vi } from 'vitest';

import { commentsOnly, main, newSymbols, surface } from './index.mts';

const exec = util.promisify(childProcess.exec);

const report = (declarations: string) => `## API Report File for "pkg"\n\n\`\`\`ts\n\n${declarations}\n\`\`\`\n`;

const V1_REPORT = report(`// @public
export class Client {
    constructor(name: string);
    get(): string;
}

// @public
export type Inline = {
    a: string;
};

// @public
export interface Options {
    // (undocumented)
    a?: string;
}
`);

const V1_SOURCE = `export class Client {
    constructor(name: string) {}

    get(): string {
        return '';
    }
}

export type Inline = { a: string };

export interface Options {
    a?: string;
}
`;

const V2_REPORT = report(`// @public
export class Client {
    constructor(name: string);
    get(): string;
    list(): string[];
}

// @public
export type Extra = string;

// @public
export const FIRST = 1;

// Not exported by the entry point; reachable only as a referenced type.
// @public (undocumented)
interface Hidden {
}

// @public
export type Inline = {
    a: string;
    b: number;
};

// @public
export interface Options {
    // (undocumented)
    a?: string;
    // (undocumented)
    b?: string;
    // @deprecated (undocumented)
    c?: string;
    d?: string;
}

// @public
export const SECOND = 2;
`);

const V2_SOURCE = `export * from './extra.js';

export class Client {
    constructor(name: string) {}

    get(): string {
        return '';
    }

    /**
     * Lists everything.
     *
     * @returns The items
     */
    list(): string[] {
        return [];
    }
}

export type Inline = { a: string; b: number };

export interface Options {
    a?: string;
    b?: string;
    /** @deprecated Use \`b\`. */
    c?: string;
    /**
     * @since Added in 1.0.5
     */
    d?: string;
}

export const FIRST = 1,
    SECOND = 2;
`;

const V2_EXTRA = `﻿/** An extra string. */
export type Extra = string;
`;

const EXPECTED_SOURCE = `export * from './extra.js';

export class Client {
    constructor(name: string) {}

    get(): string {
        return '';
    }

    /**
     * Lists everything.
     *
     * @returns The items
     * @since Added in 1.1.0
     */
    list(): string[] {
        return [];
    }
}

export type Inline = { a: string; /** @since Added in 1.1.0 */ b: number };

export interface Options {
    a?: string;
    /**
     * @since Added in 1.1.0
     */
    b?: string;
    /** @deprecated Use \`b\`. */
    c?: string;
    /**
     * @since Added in 1.0.5
     */
    d?: string;
}

/**
 * @since Added in 1.1.0
 */
export const FIRST = 1,
    SECOND = 2;
`;

const EXPECTED_EXTRA = `﻿/**
 * An extra string.
 * @since Added in 1.1.0
 */
export type Extra = string;
`;

function makeCore() {
    const summary = { addRaw: vi.fn(), write: vi.fn() };
    summary.addRaw.mockReturnValue(summary);
    return { info: vi.fn(), setOutput: vi.fn(), setFailed: vi.fn(), summary };
}

describe('since tags action', () => {
    let repoDir!: string;

    const read = async (file: string) => fs.readFile(path.join(repoDir, file), 'utf8');

    async function commit(files: Record<string, string>, tag: string) {
        for (const [file, content] of Object.entries(files)) await fs.writeFile(path.join(repoDir, file), content);
        await exec(`git add . && git commit --no-gpg-sign --allow-empty -m ${tag} && git -c tag.gpgSign=false tag ${tag}`, { cwd: repoDir });
    }

    beforeEach(async () => {
        repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-actions-test-'));
        await fs.mkdir(path.join(repoDir, 'src'));
        await fs.mkdir(path.join(repoDir, 'docs/public-api'), { recursive: true });
        await fs.writeFile(path.join(repoDir, 'package.json'), '{ "name": "pkg" }');
        await exec('git init && git config user.name "test" && git config user.email "test@apify.com"', { cwd: repoDir });

        await commit({ 'src/index.ts': V1_SOURCE, 'docs/public-api/pkg.api.md': V1_REPORT }, 'v1.0.0');
        await commit({}, 'v1.1.0-beta.0');
        await commit({ 'src/index.ts': V2_SOURCE, 'src/extra.ts': V2_EXTRA, 'docs/public-api/pkg.api.md': V2_REPORT }, 'v1.1.0');
    });

    afterEach(async () => {
        await fs.rm(repoDir, { recursive: true, force: true });
    });

    it('lists declarations and their members', () => {
        expect([...surface(ts, V1_REPORT)]).toEqual(['Client', 'Client.get', 'Inline', 'Inline.a', 'Options', 'Options.a']);
    });

    it('tells comment changes apart from code changes', () => {
        expect(commentsOnly(ts, 'index.ts', V2_SOURCE, EXPECTED_SOURCE)).toBe(true);
        expect(commentsOnly(ts, 'index.ts', V2_SOURCE, EXPECTED_SOURCE.replace('b: number', 'b: string'))).toBe(false);
        expect(commentsOnly(ts, 'index.ts', V2_SOURCE, V2_SOURCE.replace(`'./extra.js'`, `"./extra.js"`))).toBe(false);
    });

    it('only lists members of declarations that already existed', () => {
        expect(newSymbols(new Set(['A', 'A.x']), new Set(['A', 'A.x', 'A.y', 'B', 'B.z']))).toEqual(['A.y', 'B']);
    });

    it('tags the symbols that are new since the previous stable release', async () => {
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.1.0' } });

        expect(core.setFailed).not.toHaveBeenCalled();
        expect(await read('src/index.ts')).toBe(EXPECTED_SOURCE);
        expect(await read('src/extra.ts')).toBe(EXPECTED_EXTRA);
        expect(core.setOutput).toHaveBeenCalledWith('tagged', 5);
        expect(core.info).toHaveBeenCalledWith(expect.stringContaining('at v1.0.0 and v1.1.0'));
        expect(core.info).toHaveBeenCalledWith('  skipped Hidden: not exported by src/index.ts');
        expect(core.info).toHaveBeenCalledWith(expect.stringContaining('skipped SECOND: shares its doc comment with FIRST'));
    });

    it('skips excluded paths', async () => {
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.1.0', EXCLUDE: 'src/' } });

        expect(await read('src/index.ts')).toBe(V2_SOURCE);
        expect(await read('src/extra.ts')).toBe(V2_EXTRA);
        expect(core.setOutput).toHaveBeenCalledWith('tagged', 0);
    });

    it('fails when the previous release has no report', async () => {
        await exec('git rm -q docs/public-api/pkg.api.md && git commit --no-gpg-sign -m drop && git -c tag.gpgSign=false tag v1.2.0', { cwd: repoDir });
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.3.0', REF: 'HEAD', PREVIOUS_REF: 'v1.2.0' } });

        expect(core.setFailed).toHaveBeenCalledWith(expect.stringContaining('Cannot read the API report at v1.2.0:docs/public-api/pkg.api.md'));
    });
});
