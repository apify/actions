import { afterEach, describe, expect, it, vi } from 'vitest';

import { revokeToken } from '../src/revoke-token.mts';

function setup(token: string, respond: () => Promise<Response>) {
    const messages: string[] = [];
    const core = {
        getState: (name: string) => (name === 'token' ? token : ''),
        info: (message: string) => { messages.push(`info: ${message}`); },
        warning: (message: string) => { messages.push(`warning: ${message}`); },
    };
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(respond);
    return { core, messages, fetched };
}

describe('revokeToken', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('revokes the token the main step got', async () => {
        const { core, messages, fetched } = setup('ghs_secret', async () => new Response(null, { status: 204 }));
        await revokeToken(core, 'https://api.github.test');

        const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('https://api.github.test/installation/token');
        expect(init.method).toBe('DELETE');
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer ghs_secret');
        expect(init.signal, 'the request must have a timeout').toBeInstanceOf(AbortSignal);
        expect(messages).toEqual(['info: Token revoked.']);
    });

    it('does nothing when the main step got no token', async () => {
        const { core, messages, fetched } = setup('', async () => new Response(null, { status: 204 }));
        await revokeToken(core);

        expect(fetched).not.toHaveBeenCalled();
        expect(messages).toEqual(['info: No token to revoke.']);
    });

    it('accepts that the token is already gone', async () => {
        const { core, messages } = setup('ghs_secret', async () => new Response('bad credentials', { status: 401 }));
        await revokeToken(core);
        expect(messages).toEqual(['info: The token was already expired or revoked.']);
    });

    it('only warns when the revocation fails, and never mentions the token', async () => {
        const failures = [
            async () => new Response('boom', { status: 500 }),
            async (): Promise<Response> => { throw new Error('socket hang up'); },
        ];
        for (const failure of failures) {
            const { core, messages } = setup('ghs_secret', failure);
            await revokeToken(core);

            expect(messages).toHaveLength(1);
            expect(messages[0]).toMatch(/^warning: Could not revoke the token/);
            expect(messages[0]).not.toContain('ghs_secret');
        }
    });
});
