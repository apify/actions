// The few workflow commands of the GitHub Actions runner this action needs, without any dependency:
// the runner executes the TypeScript files of this repository directly, so there is no build step and no node_modules.
// See https://docs.github.com/en/actions/reference/workflow-commands-for-github-actions

import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';

type Env = Record<string, string | undefined>;

/** Escapes a message for a `::command::message` line. */
function escapeData(value: string): string {
    return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

/** Appends a `name=value` pair to one of the files the runner reads values from, in its multiline-safe form. */
function appendValue(file: string | undefined, name: string, value: string): void {
    if (!file) throw new Error('This action must run in GitHub Actions');
    const delimiter = `ghadelimiter_${randomUUID()}`;
    appendFileSync(file, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

// oxlint-disable-next-line no-console
export function createCore(env: Env = process.env, write: (line: string) => void = console.log) {
    function setSecret(value: string): void {
        write(`::add-mask::${escapeData(value)}`);
    }

    return {
        /** Returns the value of an input of the action, an empty string when it is not set. */
        getInput(name: string): string {
            return (env[`INPUT_${name.replaceAll(' ', '_').toUpperCase()}`] ?? '').trim();
        },

        /** Asks GitHub for an OIDC token which identifies this workflow run to the given audience. */
        async getIDToken(audience: string): Promise<string> {
            const url = env.ACTIONS_ID_TOKEN_REQUEST_URL;
            const requestToken = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
            if (!url || !requestToken) throw new Error('The job has no access to OIDC tokens');

            const response = await fetch(`${url}&audience=${encodeURIComponent(audience)}`, {
                headers: { authorization: `Bearer ${requestToken}` },
                signal: AbortSignal.timeout(30_000),
            });
            if (!response.ok) throw new Error(`GitHub refused to issue an OIDC token (HTTP ${response.status})`);

            const { value } = (await response.json()) as { value?: unknown };
            if (typeof value !== 'string' || value === '') throw new Error('GitHub returned no OIDC token');
            setSecret(value);
            return value;
        },

        /** Makes the runner mask the value in all the logs of the job. */
        setSecret,

        setOutput(name: string, value: string): void {
            appendValue(env.GITHUB_OUTPUT, name, value);
        },

        /** Remembers a value for the post step of the action. */
        saveState(name: string, value: string): void {
            appendValue(env.GITHUB_STATE, name, value);
        },

        /** Returns a value the main step remembered, an empty string when there is none. */
        getState(name: string): string {
            return env[`STATE_${name}`] ?? '';
        },

        info(message: string): void {
            write(message);
        },

        warning(message: string): void {
            write(`::warning::${escapeData(message)}`);
        },

        /** Reports an error and makes the step fail. */
        setFailed(message: string): void {
            write(`::error::${escapeData(message)}`);
            process.exitCode = 1;
        },
    };
}

export type Core = ReturnType<typeof createCore>;
