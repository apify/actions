# `get-github-app-token` GitHub Action

Gets a short-lived GitHub App installation token for a workflow, without storing the app's private key in GitHub secrets.

The action proves the workflow's identity with a GitHub OIDC token and exchanges it at a
[github-app-oidc-server](https://github.com/apify/github-app-oidc-server),
which issues the token only if the policies of the repositories the token is for allow it.
The token is revoked automatically when the job ends.

The token server is running at `https://github-app-oidc.apify.dev`. The URL is fixed
in [get-token.mts](src/get-token.mts), there is no input for it.

## Usage

```yaml
jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      id-token: write # required to get the OIDC token
      contents: read
    steps:
      - name: Get app token
        id: app-token
        uses: apify/actions/get-github-app-token@main
        with:
          app: my-release-bot

      - uses: actions/checkout@v6
        with:
          token: ${{ steps.app-token.outputs.token }}
```

By default the token works only on the repository the workflow runs in, with everything the policies let the workflow have there.
To use it on other repositories, list them all in the `repositories` input (include the current one if the job needs it too), and ask only for the permissions the job needs with the `permissions` input:

```yaml
      - uses: apify/actions/get-github-app-token@main
        with:
          app: my-release-bot
          repositories: example-repo
          permissions: |
            contents: read
            pull-requests: write
```

The app must be one of the apps of the token server, listed by their slugs in its
[`apps.yaml`](https://github.com/apify/github-app-oidc-server/blob/main/apps.yaml). Each repository the token is for must:

- have the app installed, and also the token server's "verifier" app, which reads the policies;
- allow the workflow, either in its own `.github/app-token-policy.yaml` on its default branch, or through the
  organization policy of the token server, which covers every repository and takes precedence.
  See the [server's README](https://github.com/apify/github-app-oidc-server#policy-file) for the policy format.

The policy which counts is the one of each repository the token is for, not of the one the workflow runs in.
A token can be for at most 10 repositories, all of the same owner as the calling one.

For example, this `.github/app-token-policy.yaml` in `example-org/example-repo` lets its own release workflow get a
token of `my-release-bot` for it, and lets the deploy workflow of `example-org/deployer` get one which may only read
its code and write to its pull requests, as the second step above asks for:

```yaml
version: 1
apps:
  my-release-bot:
    # The release workflow of this repository, on main and on version tags.
    - workflow: .github/workflows/release.yml
      refs:
        - refs/heads/main
        - refs/tags/v*

    # The deploy workflow of another repository of the same owner, on its main branch.
    - repository: example-org/deployer
      workflow: .github/workflows/deploy.yml
      refs:
        - refs/heads/main
      permissions:
        contents: read
        pull_requests: write
```

Policies name the permissions the way GitHub does, with underscores (`pull_requests`), while the `permissions` input
of this action takes dashes as well. A rule without `refs` or `environments` matches the workflow on any branch, so
anyone who can push a branch could get the token: see the [server's README](https://github.com/apify/github-app-oidc-server#policy-file)
for all the keys of a rule and what to watch out for.

> [!WARNING]
> Limiting a token to repositories only limits its repository permissions. Organization or account permissions of the
> app (members, organization secrets and the like) work across the whole owner, and a policy rule without `permissions`
> lets the token carry all of them. For an app with such permissions, give every rule an explicit `permissions` list,
> and ask only for what the job needs with the `permissions` input.

### Tokens for a whole installation

With `owner` in place of `repositories`, the token is for every repository the app is installed on for that
organization or user, which can be another one than the owner of the workflow. It is meant for what many repositories
need from one place, such as reading the packages of an organization which only holds packages:

```yaml
      - uses: apify/actions/get-github-app-token@main
        with:
          app: my-packages-installer
          owner: my-packages-org
          permissions: |
            packages: read
```

No policy of a repository can allow such a token, only a rule with `owner` and `installation` in the
[organization policy](https://github.com/apify/github-app-oidc-server#tokens-for-a-whole-installation) of the token
server. That rule always limits the permissions of the token, and lets every workflow of the owner it names get one,
unless it is narrowed with `refs`, `environments` or `events`.

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `app` | yes | | Slug of the GitHub App to get a token for, as the token server's `apps.yaml` lists it: the name in its URL, as in `https://github.com/apps/<slug>`. |
| `repositories` | no | the repository the workflow runs in | Names of the repositories to limit the token to, at most 10, without the owner, separated by commas or newlines. |
| `owner` | no | | An organization or user to get a token for the whole installation of the app for, in place of `repositories`. See [tokens for a whole installation](#tokens-for-a-whole-installation). |
| `permissions` | no | everything the policies of the repositories allow | Permissions to limit the token to, as `<permission>: <read\|write\|admin>` pairs separated by commas or newlines. |

## Outputs

| Output | Description |
|---|---|
| `token` | The installation token. It is masked in logs. |
| `expires-at` | When the token expires (ISO 8601), unless it is revoked earlier. |

## How it is built

The action is a JavaScript action with a `main` and a `post` step, written in TypeScript without a build step:
the runner's Node.js 24 runs [main.mts](src/main.mts) and [post.mts](src/post.mts) directly and strips the types itself.

- [get-token.mts](src/get-token.mts) gets the token from the token server and remembers it for the post step.
- [revoke-token.mts](src/revoke-token.mts) revokes it when the job ends, also when the job failed or was cancelled.
- [core.mts](src/core.mts) holds the few runner commands the action needs (inputs, outputs, masking, OIDC token),
  so there are no dependencies to install or bundle.

Everything is in this one repository at one ref, so pinning the action to a commit pins all of it.

## Development

The action has no `package.json` of its own; the tooling is in the repository root. Run from there:

```bash
pnpm install
pnpm type-check
pnpm lint
pnpm test
```
