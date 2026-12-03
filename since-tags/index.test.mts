import * as util from 'node:util';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import * as childProcess from 'node:child_process';

import ts from 'typescript';
import { describe, afterEach, beforeEach, it, expect, vi } from 'vitest';

import { main, newSymbols, surface } from './index.mts';

const exec = util.promisify(childProcess.exec);

const report = (declarations: string) => `## API Report File for "pkg"\n\n\`\`\`ts\n\n${declarations}\n\`\`\`\n`;

const V1_REPORT = report(`// @public
export class Client {
    get(): string;
}

// @public
export interface Options {
    // (undocumented)
    a?: string;
}
`);

const V1_SOURCE = `export class Client {
    get(): string {
        return '';
    }
}

export interface Options {
    a?: string;
}
`;

const V2_REPORT = report(`// @public
export class Client {
    get(): string;
    list(): string[];
}

// @public
export type Extra = string;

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
export const VALUE = 1;
`);

const V2_SOURCE = `export class Client {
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

/** An extra string. */
export type Extra = string;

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

export const VALUE = 1;
`;

const EXPECTED_SOURCE = `export class Client {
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

/**
 * An extra string.
 * @since Added in 1.1.0
 */
export type Extra = string;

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
export const VALUE = 1;
`;

function makeCore() {
    const summary = { addRaw: vi.fn(), write: vi.fn() };
    summary.addRaw.mockReturnValue(summary);
    return { info: vi.fn(), setOutput: vi.fn(), setFailed: vi.fn(), summary };
}

describe('since tags action', () => {
    let repoDir!: string;

    async function commit(source: string, apiReport: string, tag: string) {
        await fs.writeFile(path.join(repoDir, 'src/index.ts'), source);
        await fs.writeFile(path.join(repoDir, 'docs/public-api/pkg.api.md'), apiReport);
        await exec(`git add . && git commit --no-gpg-sign --allow-empty -m ${tag} && git -c tag.gpgSign=false tag ${tag}`, { cwd: repoDir });
    }

    beforeEach(async () => {
        repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-actions-test-'));
        await fs.mkdir(path.join(repoDir, 'src'));
        await fs.mkdir(path.join(repoDir, 'docs/public-api'), { recursive: true });
        await fs.writeFile(path.join(repoDir, 'package.json'), '{ "name": "pkg" }');
        await exec('git init && git config user.name "test" && git config user.email "test@apify.com"', { cwd: repoDir });

        await commit(V1_SOURCE, V1_REPORT, 'v1.0.0');
        await commit(V1_SOURCE, V1_REPORT, 'v1.1.0-beta.0');
        await commit(V2_SOURCE, V2_REPORT, 'v1.1.0');
    });

    afterEach(async () => {
        await fs.rm(repoDir, { recursive: true, force: true });
    });

    it('lists declarations and their members', () => {
        expect([...surface(ts, V1_REPORT)]).toEqual(['Client', 'Client.get', 'Options', 'Options.a']);
    });

    it('only lists members of declarations that already existed', () => {
        expect(newSymbols(new Set(['A', 'A.x']), new Set(['A', 'A.x', 'A.y', 'B', 'B.z']))).toEqual(['A.y', 'B']);
    });

    it('tags the symbols that are new since the previous stable release', async () => {
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.1.0' } });

        expect(core.setFailed).not.toHaveBeenCalled();
        expect(await fs.readFile(path.join(repoDir, 'src/index.ts'), 'utf8')).toBe(EXPECTED_SOURCE);
        expect(core.setOutput).toHaveBeenCalledWith('tagged', 4);
        expect(core.setOutput).toHaveBeenCalledWith('previous-ref', 'v1.0.0');
    });

    it('skips excluded paths', async () => {
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.1.0', EXCLUDE: 'src/' } });

        expect(await fs.readFile(path.join(repoDir, 'src/index.ts'), 'utf8')).toBe(V2_SOURCE);
        expect(core.setOutput).toHaveBeenCalledWith('tagged', 0);
    });

    it('fails when the previous release has no report', async () => {
        await exec('git rm -q docs/public-api/pkg.api.md && git commit --no-gpg-sign -m drop && git -c tag.gpgSign=false tag v1.2.0', { cwd: repoDir });
        const core = makeCore();

        await main({ ts, core: core as any, env: { GITHUB_WORKSPACE: repoDir, VERSION: '1.3.0', REF: 'HEAD', PREVIOUS_REF: 'v1.2.0' } });

        expect(core.setFailed).toHaveBeenCalledWith(expect.stringContaining('There is no API report at v1.2.0'));
    });
});
