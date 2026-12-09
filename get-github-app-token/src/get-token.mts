import type { Core } from './core.mts';

type TokenResponse = {
    token: string;
    expires_at: string;
};

type ErrorResponse = {
    error?: string;
    message?: string;
};

export type GetTokenCore = Pick<Core, 'getInput' | 'getIDToken' | 'setSecret' | 'setOutput' | 'saveState' | 'info' | 'warning'>;

/** The token server. Its URL is also the audience the OIDC token is issued for. */
export const SERVER_URL = 'https://github-app-oidc.apify.dev';

/** The most repositories the token server issues one token for. */
const MAX_REPOSITORIES = 10;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;
/** How long one request to the token server may take. Without it, a server which stops answering holds the job for minutes. */
const REQUEST_TIMEOUT_MS = 30_000;
/** Refusals which are worth another attempt: the server asks to slow down, or gave up waiting for the request. */
const RETRIED_REFUSALS = new Set([408, 429]);

function requiredInput(core: GetTokenCore, name: string): string {
    const value = core.getInput(name);
    if (!value) throw new Error(`The "${name}" input is required`);
    return value;
}

/** Splits a list given on separate lines or separated by commas. */
function parseList(value: string): string[] {
    return value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
}

/** Parses the "repositories" input: repository names, without the owner. */
export function parseRepositories(value: string): string[] | undefined {
    const repositories = parseList(value);
    for (const name of repositories) {
        // `.` and `..` would lead elsewhere in the paths of the GitHub API, the token server refuses them.
        if (!/^[A-Za-z0-9._-]+$/.test(name) || name === '.' || name === '..') {
            throw new Error(`The "repositories" input must list repository names without the owner, got "${name}"`);
        }
    }
    if (repositories.length > MAX_REPOSITORIES) {
        throw new Error(`The "repositories" input can list at most ${MAX_REPOSITORIES} repositories, got ${repositories.length}`);
    }
    return repositories.length > 0 ? repositories : undefined;
}

/** Parses the "owner" input: an organization or user, for a token for the whole installation of the app there. */
export function parseOwner(value: string): string | undefined {
    if (!value) return undefined;
    // The same check as the token server's.
    if (!/^[A-Za-z0-9-]+$/.test(value)) {
        throw new Error(`The "owner" input must be the name of an organization or a user, got "${value}"`);
    }
    return value;
}

/** The name of the repository the workflow runs in, without the owner. */
function currentRepositoryName(repository: string | undefined): string {
    const name = repository?.split('/')[1];
    if (!name) throw new Error('Could not tell which repository the workflow runs in (GITHUB_REPOSITORY is not set), set the "repositories" input');
    return name;
}

/** Parses the "permissions" input: `<permission>: <level>` pairs, e.g. `contents: read`. */
export function parsePermissions(value: string): Record<string, string> | undefined {
    const permissions: Record<string, string> = {};
    for (const item of parseList(value)) {
        const match = /^([a-z_-]+)\s*:\s*(read|write|admin)$/.exec(item);
        if (!match) {
            throw new Error(`The "permissions" input must list "<permission>: <read|write|admin>" pairs, got "${item}"`);
        }
        // The API names permissions with underscores, workflows write them with dashes.
        permissions[match[1]!.replaceAll('-', '_')] = match[2]!;
    }
    return Object.keys(permissions).length > 0 ? permissions : undefined;
}

/** Longest piece of a non-JSON refusal body shown in the error, so an HTML error page does not flood the log. */
const MAX_ERROR_TEXT_LENGTH = 200;

/**
 * Describes a refusal of the token server. Its own refusals are JSON with a message; anything in front of it
 * (a proxy, a firewall) may answer with HTML or plain text, which is shown shortened instead.
 */
async function describeRefusal(response: Response): Promise<string> {
    const text = await response.text().catch(() => '');
    let reason: string | undefined;
    try {
        const body = JSON.parse(text) as ErrorResponse | null;
        reason = body?.message ?? body?.error;
    } catch {
        const compact = text.replace(/\s+/g, ' ').trim();
        if (compact) reason = compact.length > MAX_ERROR_TEXT_LENGTH ? `${compact.slice(0, MAX_ERROR_TEXT_LENGTH)}…` : compact;
    }
    return `The token server refused the request (HTTP ${response.status}): ${reason ?? 'unknown error'}`;
}

/** Reads a successful response of the token server, making sure it really carries a token before anything uses it. */
async function parseTokenResponse(response: Response): Promise<TokenResponse> {
    const invalid = (reason: string) => new Error(`The token server returned an invalid response (HTTP ${response.status}): ${reason}`);

    let body: unknown;
    try {
        body = await response.json();
    } catch {
        throw invalid('the body is not valid JSON');
    }
    if (typeof body !== 'object' || body === null) throw invalid('the body is not a JSON object');

    const { token, expires_at: expiresAt } = body as Record<string, unknown>;
    if (typeof token !== 'string' || token === '') throw invalid('"token" is missing');
    if (typeof expiresAt !== 'string') throw invalid('"expires_at" is missing');

    return { token, expires_at: expiresAt };
}

/** Exchanges the OIDC identity of the workflow for an installation token, and hands it to the job. */
export async function getToken(
    core: GetTokenCore,
    /** The repository the workflow runs in, as `owner/name`. */
    currentRepository = process.env.GITHUB_REPOSITORY,
): Promise<void> {
    const app = requiredInput(core, 'app');
    // The same check as the token server's: the name in the URL of the app, as in https://github.com/apps/<slug>.
    if (!/^[a-z0-9-]{1,100}$/i.test(app)) {
        throw new Error(`The "app" input must be the slug of a GitHub App, as in https://github.com/apps/<slug>, got "${app}"`);
    }
    // With an owner, the token is for the whole installation of the app there, which only the organization policy of
    // the token server allows. Otherwise it is for some repositories of the owner of the workflow.
    const owner = parseOwner(core.getInput('owner'));
    const listedRepositories = parseRepositories(core.getInput('repositories'));
    if (owner && listedRepositories) {
        throw new Error('The "owner" input asks for a token for the whole installation of the app, it cannot be used with "repositories"');
    }
    // Without either input, the token is limited to the repository the workflow runs in.
    const repositories = owner ? undefined : listedRepositories ?? [currentRepositoryName(currentRepository)];
    // Optional, without it the token gets everything the policies allow.
    const permissions = parsePermissions(core.getInput('permissions'));

    let idToken: string;
    try {
        idToken = await core.getIDToken(SERVER_URL);
    } catch (error) {
        throw new Error(
            'Could not get an OIDC token for this job. Make sure the job has the `id-token: write` permission. '
            + `(${error instanceof Error ? error.message : String(error)})`,
        );
    }

    for (let attempt = 1; ; attempt++) {
        let response: Response | undefined;
        let failure: string;
        try {
            response = await fetch(`${SERVER_URL}/token`, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${idToken}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ app, owner, repositories, permissions }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
            failure = `HTTP ${response.status}`;
        } catch (error) {
            failure = error instanceof Error ? error.message : String(error);
        }

        if (response?.ok) {
            const body = await parseTokenResponse(response);
            // Mask the token before anything else can log it.
            core.setSecret(body.token);
            core.setOutput('token', body.token);
            core.setOutput('expires-at', body.expires_at);
            // For the post step, which revokes the token when the job ends.
            core.saveState('token', body.token);

            const limits = [
                repositories ? `repositories: ${repositories.join(', ')}` : `the whole installation for ${owner}`,
                permissions && `permissions: ${Object.entries(permissions).map(([name, level]) => `${name}: ${level}`).join(', ')}`,
            ].filter(Boolean).join('; ');
            core.info(`Got a token for the app ${app} (${limits}), expires at ${body.expires_at}`);
            return;
        }

        // Refusals are final, only server and network failures are worth another attempt.
        if (response && response.status < 500 && !RETRIED_REFUSALS.has(response.status)) {
            throw new Error(await describeRefusal(response));
        }

        if (attempt >= MAX_ATTEMPTS) {
            throw new Error(`Could not reach the token server at ${SERVER_URL} after ${MAX_ATTEMPTS} attempts: ${failure}`);
        }
        core.warning(`Request to the token server failed (${failure}), retrying...`);
        // Release the connection of the failed response before trying again.
        await response?.body?.cancel().catch(() => undefined);
        await new Promise((resolve) => { setTimeout(resolve, RETRY_DELAY_MS * attempt); });
    }
}
