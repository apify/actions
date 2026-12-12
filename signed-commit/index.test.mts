import * as util from 'node:util';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import * as childProcess from 'node:child_process';

import { describe, afterEach, beforeEach, it, expect, vi } from 'vitest';

import { status, FILE_STATUS, checkSupportedFileModes, main, MAX_TREE_REQUEST_BYTES } from './index.mts';

const exec = util.promisify(childProcess.exec);

describe('signed commit action', () => {
    let repoDir!: string;
    function doExec(command: string, options: childProcess.ExecOptionsWithStringEncoding = {}) {
        return exec(command, { cwd: repoDir, ...options });
    }

    beforeEach(async () => {
        repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-actions-test-'));

        await doExec(`\
            git init
            git config user.name "test"
            git config user.email "test@apify.com"

            git commit --no-gpg-sign --allow-empty -m "initial message"
        `);
    });

    afterEach(async () => {
        await fs.rm(repoDir, { recursive: true, force: true });
    });

    it('correctly diffs files', async () => {
        // create some files, so we can modify them in the next step
        await doExec(`\
            echo 'node_modules' > .gitignore
            echo '{}' > package-lock.json

            git add .
            git commit --no-gpg-sign -m "commit with some files"
        `);

        await doExec(`\
            echo "some test content" > new_file     # A
            echo "/*.some_pattern" >> .gitignore    # M
            cp .gitignore .gitignore.bak            # A (copy)
            rm package-lock.json                    # D

            git add .
        `);

        const fileStatuses = await status({ cwd: repoDir });

        const newFileStat = fileStatuses.find(({ filePath }) => filePath === 'new_file');
        expect(newFileStat).toBeTruthy();
        expect(newFileStat!.fileStatus).toEqual(FILE_STATUS.ADDED);
        expect(newFileStat!.modeBefore).toEqual(0);
        expect(newFileStat!.modeAfter).toEqual(0o100644);

        const modifiedFileStat = fileStatuses.find(({ filePath }) => filePath === '.gitignore');
        expect(modifiedFileStat).toBeTruthy();
        expect(modifiedFileStat!.fileStatus).toEqual(FILE_STATUS.MODIFIED);
        expect(modifiedFileStat!.modeBefore).toEqual(modifiedFileStat!.modeAfter);

        const copiedFileStat = fileStatuses.find(({ filePath }) => filePath === '.gitignore.bak');
        expect(copiedFileStat).toBeTruthy();
        expect(copiedFileStat!.fileStatus).toEqual(FILE_STATUS.ADDED);
        expect(copiedFileStat!.modeBefore).toEqual(0);
        expect(copiedFileStat!.modeAfter).toEqual(0o100644);

        const deletedFileStat = fileStatuses.find(({ filePath }) => filePath === 'package-lock.json');
        expect(deletedFileStat).toBeTruthy();
        expect(deletedFileStat!.fileStatus).toEqual(FILE_STATUS.DELETED);
        expect(deletedFileStat!.modeBefore).toEqual(0o100644);
        expect(deletedFileStat!.modeAfter).toEqual(0);
    });

    it('handles paths with whitespace', async () => {
        const fileName = 'file with spaces.txt';

        await doExec(`echo "some content" > '${fileName}'`);
        await doExec(`git add '${fileName}'`);

        const fileStatuses = await status({ cwd: repoDir });
        const theFile = fileStatuses.at(0);
        expect(theFile).toBeTruthy();
        expect(theFile!.fileStatus).toEqual(FILE_STATUS.ADDED);
        expect(theFile!.filePath).toEqual(fileName);
    });

    it('throws when executable files are staged', async () => {
        const executableFile = 'exe-test';

        await fs.writeFile(path.join(repoDir, executableFile), '', { flag: 'w', mode: 0o755 });
        await doExec(`git add ${executableFile}`);

        const statuses = await status({ cwd: repoDir });

        expect(() => statuses.forEach(checkSupportedFileModes)).toThrow();
    });

    it('throws when file is made executable', async () => {
        const theFile = 'test-file';
        const filePath = path.join(repoDir, theFile);

        await fs.writeFile(filePath, '', { flag: 'w', mode: 0o644 });
        await doExec(`\
            git add ${theFile}
            git commit --no-gpg-sign -m "add file as rw"
        `);

        await fs.chmod(filePath, 0o755);
        await doExec(`git add ${theFile}`);

        const statuses = await status({ cwd: repoDir });

        expect(() => statuses.forEach(checkSupportedFileModes)).toThrow();
    });

    it('skips the commit and sets committed=false when nothing is staged', async () => {
        const outputs: Record<string, string> = {};
        const fakeCore = {
            info: () => {},
            setOutput: (name: string, value: string) => { outputs[name] = value; },
        };
        const graphql = vi.fn();
        const fakeGithub = { graphql };

        const headSha = (await doExec('git rev-parse HEAD')).stdout.trim();

        const originalCwd = process.cwd();
        try {
            process.chdir(repoDir);
            await main({
                github: fakeGithub as any,
                core: fakeCore as any,
                env: {
                    COMMIT_MESSAGE: 'chore: nothing',
                    REPO: 'apify/actions',
                    BRANCH: 'main',
                },
            });
        } finally {
            process.chdir(originalCwd);
        }

        expect(graphql).not.toHaveBeenCalled();
        expect(outputs.committed).toEqual('false');
        expect(outputs['commit_sha']).toEqual(headSha.slice(0, 7));
        expect(outputs['commit_long_sha']).toEqual(headSha);
    });

    it('throws when retries > 0 but pull is empty', async () => {
        const fakeCore = { info: () => {}, warning: () => {}, setOutput: () => {} };
        const fakeGithub = { graphql: vi.fn() };

        const originalCwd = process.cwd();
        try {
            process.chdir(repoDir);
            await expect(main({
                github: fakeGithub as any,
                core: fakeCore as any,
                env: {
                    COMMIT_MESSAGE: 'chore: x',
                    REPO: 'apify/actions',
                    BRANCH: 'main',
                    RETRIES: '2',
                    PULL: '',
                },
            })).rejects.toThrow(/retries.*pull/i);
        } finally {
            process.chdir(originalCwd);
        }
    });

    describe('pull before commit', () => {
        let remoteDir!: string;
        let otherCloneDir!: string;

        async function setUpRemote() {
            // Bare "remote" repo + an "other clone" used to push divergent
            // commits, so `git pull` inside `repoDir` has something to fetch.
            remoteDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-actions-remote-'));
            otherCloneDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-actions-otherclone-'));

            await exec(`\
                git init --bare
                git symbolic-ref HEAD refs/heads/main
            `, { cwd: remoteDir, shell: '/bin/bash' });

            await doExec(`\
                git remote add origin "${remoteDir}"
                git branch -M main
                git push -u origin main
            `);

            await exec(`\
                git clone "${remoteDir}" .
                git config user.name "other"
                git config user.email "other@apify.com"
            `, { cwd: otherCloneDir, shell: '/bin/bash' });
        }

        async function pushRemoteCommit(filePath: string, contents: string, message: string) {
            await fs.writeFile(path.join(otherCloneDir, filePath), contents);
            await exec(`\
                git add '${filePath}'
                git commit --no-gpg-sign -m '${message}'
                git push origin main
            `, { cwd: otherCloneDir, shell: '/bin/bash' });
        }

        afterEach(async () => {
            if (remoteDir) await fs.rm(remoteDir, { recursive: true, force: true });
            if (otherCloneDir) await fs.rm(otherCloneDir, { recursive: true, force: true });
        });

        it('commits staged changes after a successful --rebase --autostash pull', async () => {
            await setUpRemote();

            // Another author pushes an unrelated file to the remote — this
            // makes the local branch behind, so `git pull --rebase` actually
            // has work to do.
            await pushRemoteCommit('remote_file.txt', 'from remote\n', 'remote: add file');

            // Local change that the action would commit. Staged before the
            // pull, as on a retry attempt.
            await fs.writeFile(path.join(repoDir, 'local_file.txt'), 'from local\n');
            await doExec(`git add local_file.txt`);

            const captured: any[] = [];
            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: () => {},
            };
            const fakeGithub = {
                graphql: vi.fn(async (_query: string, vars: any) => {
                    captured.push(vars);
                    return { createCommitOnBranch: { commit: { oid: 'a'.repeat(40) } } };
                }),
            };

            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: add local file',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        ADD: 'local_file.txt',
                        PULL: '--rebase --autostash',
                    },
                });
            } finally {
                process.chdir(originalCwd);
            }

            expect(fakeGithub.graphql).toHaveBeenCalledOnce();
            const { input: { fileChanges: { additions } } } = captured[0];
            const local = additions.find((a: any) => a.path === 'local_file.txt');
            expect(local, 'autostash-popped change must be re-staged and included in the commit').toBeTruthy();
            expect(Buffer.from(local.contents, 'base64').toString()).toEqual('from local\n');
        });

        it('commits unstaged changes after a successful --rebase --autostash pull', async () => {
            // The composite action calls `main()` with the changes still
            // unstaged, so `main()` stages them after the pull.
            await setUpRemote();
            await pushRemoteCommit('remote_file.txt', 'from remote\n', 'remote: add file');

            await fs.writeFile(path.join(repoDir, 'local_file.txt'), 'from local\n');

            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: () => {},
            };
            const fakeGithub = {
                graphql: vi.fn(async () => ({ createCommitOnBranch: { commit: { oid: 'a'.repeat(40) } } })),
            };

            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: add local file',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        ADD: '.',
                        PULL: '--rebase --autostash',
                    },
                });
            } finally {
                process.chdir(originalCwd);
            }

            expect(fakeGithub.graphql).toHaveBeenCalledOnce();
            const { input: { fileChanges: { additions } } } = (fakeGithub.graphql.mock.calls[0] as any)[1];
            expect(additions.map((a: any) => a.path)).toEqual(['local_file.txt']);
            expect(Buffer.from(additions[0].contents, 'base64').toString()).toEqual('from local\n');
        });

        it('commits changes staged by the caller after an autostash pull when add is empty', async () => {
            // `git pull --autostash` restores the caller's staged changes
            // unstaged, so `main()` has to stage the same paths again.
            await setUpRemote();
            await pushRemoteCommit('to_delete.txt', 'to delete\n', 'remote: add file to delete');
            await doExec(`git pull --ff-only`);
            await pushRemoteCommit('remote_file.txt', 'from remote\n', 'remote: add file');

            await fs.writeFile(path.join(repoDir, 'local file.txt'), 'from local\n');
            await fs.writeFile(path.join(repoDir, 'not_staged.txt'), 'not staged\n');
            await doExec(`\
                git add 'local file.txt'
                git rm -q to_delete.txt
            `);

            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: () => {},
            };
            const fakeGithub = {
                graphql: vi.fn(async () => ({ createCommitOnBranch: { commit: { oid: 'a'.repeat(40) } } })),
            };

            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: caller staged',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        ADD: '',
                        PULL: '--rebase --autostash',
                    },
                });
            } finally {
                process.chdir(originalCwd);
            }

            expect(fakeGithub.graphql).toHaveBeenCalledOnce();
            const { input: { fileChanges } } = (fakeGithub.graphql.mock.calls[0] as any)[1];
            expect(fileChanges.additions.map((a: any) => a.path)).toEqual(['local file.txt']);
            expect(fileChanges.deletions).toEqual([{ path: 'to_delete.txt' }]);
        });

        it('throws when --rebase --autostash leaves conflicts after pop', async () => {
            // Reproduces the realistic failure mode that motivated the fix:
            // `git pull --rebase --autostash` fast-forwards (or rebases)
            // successfully, but `git stash pop` for the autostashed local
            // changes produces a conflict against the new HEAD. Crucially,
            // git pull EXITS 0 in this case — the index is left with
            // unmerged paths and conflict markers, which would otherwise be
            // committed as-is.
            await setUpRemote();

            // Seed a shared file via the remote.
            await pushRemoteCommit('shared.txt', 'base\n', 'remote: add shared');
            await doExec(`git pull --ff-only`);

            // Remote modifies `shared.txt`.
            await pushRemoteCommit('shared.txt', 'remote version\n', 'remote: modify shared');

            // Locally, a conflicting modification to the same file is
            // staged, as on a retry attempt.
            await fs.writeFile(path.join(repoDir, 'shared.txt'), 'local version\n');
            await doExec(`git add shared.txt`);

            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: () => {},
            };
            const fakeGithub = { graphql: vi.fn() };

            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await expect(main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: stuff',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        ADD: 'shared.txt',
                        PULL: '--rebase --autostash',
                    },
                })).rejects.toThrow(/merge conflicts|unmerged/i);
            } finally {
                process.chdir(originalCwd);
            }

            expect(fakeGithub.graphql).not.toHaveBeenCalled();
        });

        it('throws when an unstaged change conflicts with the autostash pop', async () => {
            // The composite action calls `main()` with the changes still
            // unstaged, so `main()` pulls before anything is staged. This
            // covers the conflict check in `main()`; the test below covers
            // the order of the steps in `action.yml`.
            await setUpRemote();

            await pushRemoteCommit('shared.txt', 'base\n', 'remote: add shared');
            await doExec(`git pull --ff-only`);
            await pushRemoteCommit('shared.txt', 'remote version\n', 'remote: modify shared');

            await fs.writeFile(path.join(repoDir, 'shared.txt'), 'local version\n');

            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: () => {},
            };
            const fakeGithub = { graphql: vi.fn() };

            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await expect(main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: stuff',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        ADD: '.',
                        PULL: '--rebase --autostash',
                    },
                })).rejects.toThrow(/merge conflicts|unmerged/i);
            } finally {
                process.chdir(originalCwd);
            }

            expect(fakeGithub.graphql).not.toHaveBeenCalled();
        });
    });

    it('does not pull or stage in action.yml before main() runs', async () => {
        // A `git add` before `main()` resolves the unmerged paths, so the
        // conflict check in `main()` would pass with conflict markers staged.
        const actionYml = await fs.readFile(path.join(import.meta.dirname, 'action.yml'), 'utf8');
        const runsIndex = actionYml.indexOf('\nruns:');
        const mainStepIndex = actionYml.indexOf('- name: Commit through API');
        expect(runsIndex).toBeGreaterThan(0);
        expect(mainStepIndex).toBeGreaterThan(runsIndex);

        const stepsBeforeMain = actionYml
            .slice(runsIndex, mainStepIndex)
            .split('\n')
            .filter((line) => !line.trimStart().startsWith('#'))
            .join('\n');

        expect(stepsBeforeMain).not.toMatch(/\bgit\b[^\n]*\b(pull|add|stage)\b/);
    });

    describe('git data api', () => {
        function createFakeGithub({ isVerified }: { isVerified: boolean }) {
            let treeCount = 0;
            return {
                graphql: vi.fn(),
                rest: {
                    git: {
                        getCommit: vi.fn(async () => ({ data: { tree: { sha: 'base-tree' } } })),
                        createBlob: vi.fn(async () => ({ data: { sha: 'binary-blob' } })),
                        createTree: vi.fn(async () => ({ data: { sha: `tree-${++treeCount}` } })),
                        createCommit: vi.fn(async () => ({
                            data: { sha: 'c'.repeat(40), verification: { verified: isVerified, reason: isVerified ? 'valid' : 'unsigned' } },
                        })),
                        updateRef: vi.fn(async () => ({ data: {} })),
                    },
                },
            };
        }

        async function runMain(fakeGithub: ReturnType<typeof createFakeGithub>, outputs: Record<string, string> = {}) {
            const fakeCore = {
                info: () => {}, warning: () => {}, debug: () => {},
                setOutput: (name: string, value: string) => { outputs[name] = value; },
            };
            const originalCwd = process.cwd();
            try {
                process.chdir(repoDir);
                await main({
                    github: fakeGithub as any,
                    core: fakeCore as any,
                    env: {
                        COMMIT_MESSAGE: 'chore: release\n\nbody line',
                        REPO: 'apify/actions',
                        BRANCH: 'main',
                        USE_GIT_DATA_API: 'true',
                    },
                });
            } finally {
                process.chdir(originalCwd);
            }
        }

        async function stageChanges() {
            await doExec(`\
                echo 'to be deleted' > deleted.txt
                git add .
                git commit --no-gpg-sign -m "add file to delete"
            `);
            const halfLimit = 'a'.repeat(MAX_TREE_REQUEST_BYTES / 2 + 1);
            await fs.writeFile(path.join(repoDir, 'first.txt'), halfLimit);
            await fs.writeFile(path.join(repoDir, 'second.txt'), halfLimit);
            await fs.writeFile(path.join(repoDir, 'binary.bin'), Buffer.from([0xff, 0xfe, 0x00, 0x01]));
            await doExec('git rm -q deleted.txt && git add .');
            return (await doExec('git rev-parse HEAD')).stdout.trim();
        }

        it('creates the commit in chained tree requests and fast-forwards the branch', async () => {
            const headSha = await stageChanges();
            const fakeGithub = createFakeGithub({ isVerified: true });
            const outputs: Record<string, string> = {};

            await runMain(fakeGithub, outputs);

            const { git } = fakeGithub.rest;
            expect(fakeGithub.graphql).not.toHaveBeenCalled();
            expect(git.getCommit).toHaveBeenCalledWith({ owner: 'apify', repo: 'actions', commit_sha: headSha });
            expect(git.createBlob).toHaveBeenCalledOnce();

            // The two text files don't fit into one request, so the second tree builds on the first one.
            const treeCalls = git.createTree.mock.calls.map(([params]: any) => params);
            expect(treeCalls).toHaveLength(2);
            expect(treeCalls[0].base_tree).toEqual('base-tree');
            expect(treeCalls[1].base_tree).toEqual('tree-1');
            const entries = treeCalls.flatMap((params: any) => params.tree);
            expect(entries.find((entry: any) => entry.path === 'binary.bin')).toMatchObject({ sha: 'binary-blob', mode: '100644' });
            expect(entries.find((entry: any) => entry.path === 'first.txt')).toMatchObject({ mode: '100644', content: expect.any(String) });
            expect(entries.find((entry: any) => entry.path === 'deleted.txt')).toMatchObject({ sha: null });

            expect(git.createCommit).toHaveBeenCalledWith({
                owner: 'apify', repo: 'actions', message: 'chore: release\n\nbody line', tree: 'tree-2', parents: [headSha],
            });
            expect(git.updateRef).toHaveBeenCalledWith({ owner: 'apify', repo: 'actions', ref: 'heads/main', sha: 'c'.repeat(40), force: false });
            expect(outputs.committed).toEqual('true');
            expect(outputs.commit_long_sha).toEqual('c'.repeat(40));
        });

        it('does not update the branch when the commit is not signed', async () => {
            await stageChanges();
            const fakeGithub = createFakeGithub({ isVerified: false });

            await expect(runMain(fakeGithub)).rejects.toThrow(/not signed/);
            expect(fakeGithub.rest.git.updateRef).not.toHaveBeenCalled();
        });
    });

    it('checks file modes and does not throw when correct', async () => {
        const validModes = [
            0o666,
            0o644,
            0o640,
            0o604,
            0o600,
        ];

        await Promise.all(validModes.map((mode) => {
            return fs.writeFile(
                path.join(repoDir, `test-file-with-mode-${mode.toString(8)}`),
                '',
                { flag: 'w', mode },
            );
        }));

        await doExec('git add .');
        const statuses = await status({ cwd: repoDir });

        expect(() => statuses.map(checkSupportedFileModes)).not.toThrow();
    });
});
