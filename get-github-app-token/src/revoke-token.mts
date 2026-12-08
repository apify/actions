import type { Core } from './core.mts';

/** The job should not hang on the cleanup, the token expires on its own anyway. */
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Revokes the installation token the main step got. `DELETE /installation/token` is authenticated by the token itself,
 * so this works without the token server. A failure here never fails the job.
 */
export async function revokeToken(
    core: Pick<Core, 'getState' | 'info' | 'warning'>,
    apiUrl = process.env.GITHUB_API_URL || 'https://api.github.com',
): Promise<void> {
    const token = core.getState('token');
    if (!token) {
        core.info('No token to revoke.');
        return;
    }

    try {
        const response = await fetch(`${apiUrl}/installation/token`, {
            method: 'DELETE',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: {
                accept: 'application/vnd.github+json',
                authorization: `Bearer ${token}`,
                'user-agent': 'get-github-app-token-action',
                'x-github-api-version': '2022-11-28',
            },
        });

        if (response.status === 204) {
            core.info('Token revoked.');
        } else if (response.status === 401) {
            core.info('The token was already expired or revoked.');
        } else {
            core.warning(`Could not revoke the token (HTTP ${response.status}). It stays valid until it expires.`);
        }
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        core.warning(`Could not revoke the token: ${reason}. It stays valid until it expires.`);
    }
}
