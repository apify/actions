# `signed-commit` Github Action

This action creates a commit from the staged files through the GitHub GraphQL API, so the commit is automatically signed by GitHub. The author of the commit will be the identity associated with the provided token: the app's bot with an app token from [`get-github-app-token`](../get-github-app-token), or `github-actions[bot]` with `${{ secrets.GITHUB_TOKEN }}`. To commit to a protected branch, use the token of an app on the bypass list of its rules.

By default the action stages everything in the working tree (`git add .`) before committing. Pass the `add` input to scope the staging, or set it to an empty string if you want to control staging yourself before calling the action.

## Usage

```yaml
permissions:
  id-token: write # for get-github-app-token
steps:
  - name: Get app token
    id: app-token
    uses: apify/actions/get-github-app-token@main
    with:
      app: my-release-bot
      permissions: |
        contents: write

  - name: Checkout
    uses: actions/checkout@v6

  - name: Make changes
    run: |
      echo "hello" > greeting.txt

  - name: Commit through API
    uses: apify/actions/signed-commit@v1.0.0
    with:
      message: "chore: add greeting"
      add: greeting.txt
      github-token: ${{ steps.app-token.outputs.token }}
```

The examples below leave out the `Get app token` step.

### Inputs

- `github-token` (required) — Token used to authenticate the GraphQL call. Must have `contents: write` permission on the target repository.
- `message` (required) — The commit message.
- `repository` (optional, default `${{ github.repository }}`) — Target repository in `<owner>/<repo>` format.
- `branch` (optional, default `${{ github.head_ref || github.ref_name }}`) — Target branch name. On pull requests this resolves to the PR's source branch (`github.head_ref`); on other events it resolves to `github.ref_name`. Required when `create-branch` is `true`.
- `create-branch` (optional, default `false`) — When `true`, the action pushes `HEAD` to `branch` as a new remote branch before committing. `branch` must be passed explicitly in this case.
- `add` (optional, default `.`) — Paths passed to `git add` before committing. Defaults to `.` (everything). When set to an empty string, the action commits what you staged. With `pull`, it stages the paths you staged again after the pull, because `--autostash` restores them unstaged.
- `pull` (optional, default `''`) — When non-empty, run `git pull <pull>` before staging and committing (e.g. `--rebase --autostash`). The special value `true` runs a plain `git pull` with no arguments. Defaults to an empty string (no pull).
- `pull-after-push` (optional, default `true`) — Whether to pull the committed changes back into the local repo clone after pushing the commit. Defaults to `true`.
- `retries` (optional, default `0`) — How many times to retry the commit if it fails because the branch was updated by another author in the meantime. Requires `pull` to be non-empty (otherwise the action would just re-attempt against the same stale HEAD).
- `use-git-data-api` (optional, default `false`) — Create the commit through the REST Git Data API in several smaller requests instead of a single GraphQL request. Use it for large commits (tens of MB), where the GraphQL request times out with HTTP 504. GitHub only signs these commits for GitHub App tokens (`GITHUB_TOKEN` or an app installation token), so with a personal access token the action fails without updating the branch.

### Outputs

- `commit_sha` — The short (7-character) SHA of the created commit, or the current commit SHA if no new commit was created.
- `commit_long_sha` — The full 40-character SHA of the created commit, or the current commit SHA if no new commit was created.
- `committed` — `'true'` when a commit was created, `'false'` when there were no changes to commit.

### Example: commit to a new branch

```yaml
steps:
  - name: Checkout
    uses: actions/checkout@v6

  - name: Make changes
    run: echo "hello" > greeting.txt

  - name: Commit to a new branch
    uses: apify/actions/signed-commit@v1.0.0
    with:
      message: "chore: add greeting"
      add: greeting.txt
      branch: chore/add-greeting
      create-branch: 'true'
      github-token: ${{ steps.app-token.outputs.token }}
```

### Example: pull before committing

When another job may push to the same branch concurrently, use `pull` and `retries` to fetch the latest changes before committing.

```yaml
steps:
  - name: Checkout
    uses: actions/checkout@v6

  - name: Make changes
    run: echo "hello" > greeting.txt

  # Someone else would push to the same branch at this point.

  - name: Commit through API
    uses: apify/actions/signed-commit@v1.0.0
    with:
      message: "chore: add greeting"
      add: greeting.txt
      pull: --rebase --autostash
      retries: 3
      github-token: ${{ steps.app-token.outputs.token }}
```

This will retry the commit up to 3 times if it fails due to the branch being updated by another author, waiting with exponential backoff between attempts. The `pull` input is required for retries to work, as the action needs to fetch the new HEAD between attempts to avoid retrying against the same stale commit.

### Example: commit a large change

A single GraphQL request with tens of MB of file contents times out. With `use-git-data-api`, text files are sent in tree requests of at most 4 MB each and other files as blobs, and the branch is then fast-forwarded to the new commit. The token must belong to a GitHub App for the commit to be signed.

```yaml
steps:
  - name: Checkout
    uses: actions/checkout@v6

  - name: Make a large change
    run: ./scripts/regenerate-everything.sh

  - name: Create GitHub App token
    id: app-token
    uses: actions/create-github-app-token@v3
    with:
      client-id: ${{ vars.APP_CLIENT_ID }}
      private-key: ${{ secrets.APP_PRIVATE_KEY }}

  - name: Commit through API
    uses: apify/actions/signed-commit@v1.0.0
    with:
      message: "chore: regenerate everything"
      use-git-data-api: 'true'
      github-token: ${{ steps.app-token.outputs.token }}
```
