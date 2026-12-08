import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCore } from '../src/core.mts';

/** A core writing its commands to a list, and its outputs and state to files in a temporary directory. */
function setup(env: Record<string, string> = {}) {
    const directory = mkdtempSync(join(tmpdir(), 'app-token-action-'));
    const files = { GITHUB_OUTPUT: join(directory, 'output'), GITHUB_STATE: join(directory, 'state') };
    for (const file of Object.values(files)) writeFileSync(file, '');

    const lines: string[] = [];
    const core = createCore({ ...files, ...env }, (line) => { lines.push(line); });
    return { core, lines, files };
}

/** Parses the `name<<delimiter` blocks of a file the way the runner does. */
function parseValues(file: string): Record<string, string> {
    const values: Record<string, string> = {};
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
        const [name, delimiter] = lines[i]!.split('<<');
        if (!delimiter) continue;
        const end = lines.indexOf(delimiter, i + 1);
        values[name!] = lines.slice(i + 1, end).join('\n');
        i = end;
    }
    return values;
}

describe('core', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        process.exitCode = 0;
    });

    it('reads inputs the way the runner passes them', () => {
        const { core } = setup({ INPUT_APP: ' release-bot ', INPUT_PERMISSIONS: 'contents: read\n' });
        expect(core.getInput('app')).toBe('release-bot');
        expect(core.getInput('permissions')).toBe('contents: read');
        expect(core.getInput('repositories')).toBe('');
    });

    it('writes outputs and state, also multiline values', () => {
        const { core, files } = setup();
        core.setOutput('token', 'ghs_secret');
        core.setOutput('note', 'first\nsecond');
        core.saveState('token', 'ghs_secret');

        expect(parseValues(files.GITHUB_OUTPUT)).toEqual({ token: 'ghs_secret', note: 'first\nsecond' });
        expect(parseValues(files.GITHUB_STATE)).toEqual({ token: 'ghs_secret' });
    });

    it('reads the state the runner gives to the post step', () => {
        const { core } = setup({ STATE_token: 'ghs_secret' });
        expect(core.getState('token')).toBe('ghs_secret');
        expect(core.getState('other')).toBe('');
    });

    it('prints workflow commands on one line each', () => {
        const { core, lines } = setup();
        core.setSecret('ghs_secret');
        core.info('plain');
        core.warning('50% done\nsecond line');
        core.setFailed('broken');

        expect(lines).toEqual([
            '::add-mask::ghs_secret',
            'plain',
            '::warning::50%25 done%0Asecond line',
            '::error::broken',
        ]);
        expect(process.exitCode).toBe(1);
    });

    it('gets an OIDC token for an audience and masks it', async () => {
        const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ value: 'oidc-token' }));
        const { core, lines } = setup({
            ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.test/token?api-version=2',
            ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-token',
        });

        expect(await core.getIDToken('https://tokens.example.com')).toBe('oidc-token');

        const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('https://oidc.test/token?api-version=2&audience=https%3A%2F%2Ftokens.example.com');
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer request-token');
        expect(lines).toEqual(['::add-mask::oidc-token']);
    });

    it('fails clearly when the job may not get OIDC tokens', async () => {
        const { core } = setup();
        await expect(core.getIDToken('audience')).rejects.toThrow(/no access to OIDC tokens/);

        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('denied', { status: 403 }));
        const configured = setup({ ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.test/token?v=2', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 't' });
        await expect(configured.core.getIDToken('audience')).rejects.toThrow(/HTTP 403/);
    });
});
