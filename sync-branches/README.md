# `sync-branches` GitHub Action

Open and merge a pull request from the current branch to a base branch (e.g. master to develop), with a Slack notification on failure.

Composite-action version of the reusable workflow of the same purpose from `apify/workflows`. Secrets are passed as inputs, and job-level settings (`runs-on`, `environment`, `permissions`, `concurrency`, `timeout-minutes`, matrices) belong to the calling job.

## Usage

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
            pull_requests: write

      - uses: apify/actions/sync-branches@main
        with:
          slack-channel-id: ...
          revision: ...
          slack-token: ...
          github-token: ${{ steps.app-token.outputs.token }}
```

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `slack-channel-id` | yes |  | Slack Channel ID |
| `revision` | yes |  | Tag given to container image |
| `base-branch` | no | `develop` | Branch that will be synchronized with current branch |
| `actor-override` | no |  | Override the author of event |
| `slack-token` | yes |  | Slack API token |
| `github-token` | yes |  | GitHub token to open and merge the PR, with `contents: write` and `pull_requests: write`. It merges without a review, so it must be the token of an app on the bypass list of the base branch's rules, e.g. an Apify Release Bot token from `get-github-app-token`. |
