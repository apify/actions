import { afterEach, describe, expect, it, vi } from 'vitest';

import { getToken, parseOwner, parsePermissions, parseRepositories, SERVER_URL, type GetTokenCore } from '../src/get-token.mts';

const INPUTS: Record<string, string> = {
    app: 'release-bot',
};

function setup(responses: (Response | Error)[], inputs: Record<string, string> = INPUTS) {
    const core = {
        getInput: (name: string) => inputs[name] ?? '',
        getIDToken: vi.fn<GetTokenCore['getIDToken']>(async () => 'oidc-token'),
        setSecret: vi.fn<GetTokenCore['setSecret']>(),
        setOutput: vi.fn<GetTokenCore['setOutput']>(),
        saveState: vi.fn<GetTokenCore['saveState']>(),
        info: vi.fn<GetTokenCore['info']>(),
        warning: vi.fn<GetTokenCore['warning']>(),
    };

    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        const next = responses.shift();
        if (!next) throw new Error('unexpected request');
        if (next instanceof Error) throw next;
        return next;
    });
    vi.stubEnv('GITHUB_REPOSITORY', 'acme/current-repo');
    // The waiting between retries runs on fake time, see `finish()`.
    vi.useFakeTimers({ toFake: ['setTimeout'] });

    return { core, fetched };
}

/** Waits for the action to finish, fast-forwarding through the waiting between retries. */
async function finish(promise: Promise<void>): Promise<void> {
    let done = false;
    const tracked = promise.finally(() => { done = true; });
    tracked.catch(() => undefined);
    while (!done) await vi.advanceTimersByTimeAsync(10_000);
    return tracked;
}

const success = () => Response.json({
    token: 'ghs_secret',
    expires_at: '2030-01-01T00:00:00Z',
});

describe('get-github-app-token action', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    it('exchanges an OIDC token issued for the server for an installation token', async () => {
        const { core, fetched } = setup([success()]);
        await finish(getToken(core));

        // The OIDC token is issued for the token server, and for nobody else.
        expect(core.getIDToken.mock.calls).toEqual([[SERVER_URL]]);
        const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe(`${SERVER_URL}/token`);
        expect(init.method).toBe('POST');
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer oidc-token');
        expect(JSON.parse(init.body as string)).toEqual({ app: 'release-bot', repositories: ['current-repo'] });
        expect(init.signal, 'the request must have a timeout').toBeInstanceOf(AbortSignal);

        expect(core.setSecret.mock.calls).toEqual([['ghs_secret']]);
        expect(core.setOutput.mock.calls).toEqual([['token', 'ghs_secret'], ['expires-at', '2030-01-01T00:00:00Z']]);
        // Remembered for the post step, which revokes it.
        expect(core.saveState.mock.calls).toEqual([['token', 'ghs_secret']]);
        expect(JSON.stringify(core.info.mock.calls)).not.toContain('ghs_secret');
    });

    it('requires the app input', async () => {
        const { core } = setup([], { ...INPUTS, app: '' });
        await expect(finish(getToken(core))).rejects.toThrow(/"app" input is required/);
    });

    it('requires the slug of the app, not its name or URL', async () => {
        for (const value of ['Release Bot', 'https://github.com/apps/release-bot']) {
            const { core } = setup([], { ...INPUTS, app: value });
            await expect(finish(getToken(core))).rejects.toThrow(/must be the slug of a GitHub App/);
            expect(core.getIDToken.mock.calls).toEqual([]);
            vi.restoreAllMocks();
        }
    });

    it('explains a refusal and does not retry it', async () => {
        const refusal = Response.json(
            { error: 'no_matching_rule', message: 'No rule lets the workflow get a token' },
            { status: 403 },
        );
        const { core, fetched } = setup([refusal]);
        await expect(finish(getToken(core))).rejects.toThrow(/HTTP 403\): No rule lets the workflow get a token$/);
        expect(fetched).toHaveBeenCalledTimes(1);
        expect(core.setOutput.mock.calls).toEqual([]);
    });

    it('shows the text of a refusal which is not JSON, shortened', async () => {
        const page = `<html>\n  <body>Request blocked by firewall ${'x'.repeat(300)}</body>\n</html>`;
        const { core } = setup([new Response(page, { status: 403, headers: { 'content-type': 'text/html' } })]);
        // 200 characters of the compacted page: the tags, the text and 159 of the 300 "x".
        await expect(finish(getToken(core))).rejects.toThrow(
            /^The token server refused the request \(HTTP 403\): <html> <body>Request blocked by firewall x{159}…$/,
        );
    });

    it('says the reason is unknown when a refusal has no body', async () => {
        const { core } = setup([new Response(null, { status: 401 })]);
        await expect(finish(getToken(core))).rejects.toThrow(/HTTP 401\): unknown error$/);
    });

    it('asks for a token limited to the given repositories and permissions', async () => {
        const { core, fetched } = setup([success()], {
            ...INPUTS,
            repositories: 'example-repo, other.repo',
            permissions: 'contents: read\npull-requests: write',
        });
        await finish(getToken(core));

        const [, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
        expect(JSON.parse(init.body as string)).toEqual({
            app: 'release-bot',
            repositories: ['example-repo', 'other.repo'],
            permissions: { contents: 'read', pull_requests: 'write' },
        });
        expect(String(core.info.mock.calls[0]![0])).toMatch(/repositories: example-repo, other\.repo; permissions: contents: read, pull_requests: write/);
    });

    it('limits the token to the repository the workflow runs in when no repositories are given', async () => {
        const { core } = setup([success()]);
        await finish(getToken(core));
        expect(String(core.info.mock.calls[0]![0])).toMatch(/\(repositories: current-repo\)/);
    });

    it('fails rather than asking for every repository when it cannot tell the current one', async () => {
        const { core, fetched } = setup([success()]);
        vi.stubEnv('GITHUB_REPOSITORY', undefined);
        await expect(finish(getToken(core))).rejects.toThrow(/GITHUB_REPOSITORY is not set/);
        expect(fetched).not.toHaveBeenCalled();
    });

    it('asks for a token for the whole installation of the app for an owner', async () => {
        const { core, fetched } = setup([success()], { ...INPUTS, owner: 'packages-org', permissions: 'packages: read' });
        vi.stubEnv('GITHUB_REPOSITORY', undefined);
        await finish(getToken(core));

        const [, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
        // Without repositories: the token is for every repository of the installation.
        expect(JSON.parse(init.body as string)).toEqual({
            app: 'release-bot',
            owner: 'packages-org',
            permissions: { packages: 'read' },
        });
        expect(String(core.info.mock.calls[0]![0])).toMatch(/\(the whole installation for packages-org; permissions: packages: read\)/);
    });

    it('refuses an owner together with repositories before asking for an OIDC token', async () => {
        const { core } = setup([], { ...INPUTS, owner: 'packages-org', repositories: 'example-repo' });
        await expect(finish(getToken(core))).rejects.toThrow(/cannot be used with "repositories"/);
        expect(core.getIDToken.mock.calls).toEqual([]);
    });

    it('parses the owner input', () => {
        expect(parseOwner('')).toBeUndefined();
        expect(parseOwner('packages-org')).toBe('packages-org');
        expect(() => parseOwner('acme/repo')).toThrow(/name of an organization or a user/);
    });

    it('parses the repositories input', () => {
        expect(parseRepositories('')).toBeUndefined();
        expect(parseRepositories(' \n ')).toBeUndefined();
        expect(parseRepositories('a\nb , c,\n')).toEqual(['a', 'b', 'c']);
        expect(() => parseRepositories('acme/repo')).toThrow(/without the owner/);
        expect(() => parseRepositories('..')).toThrow(/without the owner/);
        expect(parseRepositories(Array.from({ length: 10 }, (_, i) => `repo-${i}`).join(','))).toHaveLength(10);
        expect(() => parseRepositories(Array.from({ length: 11 }, (_, i) => `repo-${i}`).join(','))).toThrow(/at most 10 repositories, got 11/);
    });

    it('parses the permissions input', () => {
        expect(parsePermissions('')).toBeUndefined();
        expect(parsePermissions('contents: read, issues:write')).toEqual({ contents: 'read', issues: 'write' });
        expect(parsePermissions('pull-requests: write\nsecret_scanning_alerts: read')).toEqual({
            pull_requests: 'write',
            secret_scanning_alerts: 'read',
        });
        for (const invalid of ['contents', 'contents: everything', 'contents=read', 'Contents: read']) {
            expect(() => parsePermissions(invalid), invalid).toThrow(/"permissions" input must list/);
        }
    });

    it('rejects malformed limits before asking for an OIDC token', async () => {
        const { core } = setup([], { ...INPUTS, permissions: 'contents' });
        await expect(finish(getToken(core))).rejects.toThrow(/"permissions" input must list/);
        expect(core.getIDToken.mock.calls).toEqual([]);
    });

    it('retries when the server asks to slow down or times out', async () => {
        const { core, fetched } = setup([new Response('slow down', { status: 429 }), new Response('timeout', { status: 408 }), success()]);
        await finish(getToken(core));
        expect(fetched).toHaveBeenCalledTimes(3);
        expect(core.setSecret.mock.calls).toEqual([['ghs_secret']]);
    });

    it('waits longer before each retry', async () => {
        const { core, fetched } = setup([new Response('oops', { status: 502 }), new Error('socket hang up'), success()]);
        const promise = getToken(core);

        await vi.advanceTimersByTimeAsync(0);
        expect(fetched).toHaveBeenCalledTimes(1);

        // The first retry comes after 2 seconds.
        await vi.advanceTimersByTimeAsync(1999);
        expect(fetched).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(fetched).toHaveBeenCalledTimes(2);

        // The second one after 4 more seconds.
        await vi.advanceTimersByTimeAsync(3999);
        expect(fetched).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(fetched).toHaveBeenCalledTimes(3);

        await promise;
        expect(core.warning).toHaveBeenCalledTimes(2);
    });

    it('rejects a malformed success response before setting any output', async () => {
        const malformed: Record<string, Response> = {
            'not valid JSON': new Response('<html>ok</html>', { status: 200 }),
            'not a JSON object': Response.json('token'),
            '"token" is missing': Response.json({ expires_at: 'x' }),
            '"expires_at" is missing': Response.json({ token: 'ghs_secret' }),
        };

        for (const [reason, response] of Object.entries(malformed)) {
            const { core, fetched } = setup([response]);
            await expect(finish(getToken(core)), reason).rejects.toThrow(new RegExp(`invalid response \\(HTTP 200\\): .*${reason}`));
            expect(fetched, reason).toHaveBeenCalledTimes(1);
            expect(core.setSecret.mock.calls).toEqual([]);
            expect(core.setOutput.mock.calls).toEqual([]);
            vi.useRealTimers();
            vi.restoreAllMocks();
        }
    });

    it('gives up after three failed attempts', async () => {
        const { core } = setup([1, 2, 3].map(() => new Response('oops', { status: 503 })));
        await expect(finish(getToken(core))).rejects.toThrow(/after 3 attempts: HTTP 503/);
    });
});
