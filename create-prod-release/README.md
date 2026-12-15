# `create-prod-release` GitHub Action

Create a new release branch, the first step for deployment to staging and production.

Composite-action version of the reusable workflow of the same purpose from `apify/workflows`. Secrets are passed as inputs, and job-level settings (`runs-on`, `environment`, `permissions`, `concurrency`, `timeout-minutes`, matrices) belong to the calling job.

## Notes

```
Validates the current branch (`develop` for a standard release, `master` for a hotfix), checks there is no pending
release PR, checks `develop` is in sync with the base branch, and creates the release branch with a GitHub App
installation token (the default GITHUB_TOKEN cannot trigger workflows on the new branch). The token is either passed
in as `github-token`, e.g. from `get-github-app-token`, or created from `github-app-id` and `github-app-private-key`.
```

## Usage

Get the token with [`get-github-app-token`](../get-github-app-token), so that no private key is stored in GitHub secrets.
The repository's `.github/app-token-policy.yaml` has to let the workflow get it, see that action's README.

```yaml
jobs:
  job:
    runs-on: ubuntu-latest
    permissions:
      id-token: write # for get-github-app-token
    steps:
      - name: Get app token
        id: app-token
        uses: apify/actions/get-github-app-token@main
        with:
          app: apify-release-bot
          permissions: |
            contents: write
            pull_requests: read

      - uses: apify/actions/create-prod-release@main
        with:
          github-token: ${{ steps.app-token.outputs.token }}
```

Or let the action create the token from the app's ID and private key. This needs the private key in a GitHub secret:

```yaml
jobs:
  job:
    runs-on: ubuntu-latest
    steps:
      - uses: apify/actions/create-prod-release@main
        with:
          github-app-id: ${{ vars.MY_APP_ID }}
          github-app-private-key: ${{ secrets.MY_APP_PRIVATE_KEY }}
```

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `release-branch-prefix` | no | `release` | Prefix used for release branch names |
| `base-branch` | no | `master` | Branch treated as production base (patch releases cut from here) |
| `github-token` | no | `${{ github.token }}` | Token used to list pull requests, releases and compare branches. Without `github-app-id` and `github-app-private-key`, also used to create the release branch: then it must not be the default `GITHUB_TOKEN`, and needs `contents: write`. |
| `github-app-id` | no |  | ID or client ID of the GitHub App used to create the release branch. Required with `github-app-private-key`, unless `github-token` is given. |
| `github-app-private-key` | no |  | Private key of the GitHub App used to create the release branch. Required with `github-app-id`, unless `github-token` is given. |
