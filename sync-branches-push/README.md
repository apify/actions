# `sync-branches-push` GitHub Action

Merge the current branch into a base branch (e.g. master into develop) via the GitHub API, with a Slack notification on failure.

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

      - uses: apify/actions/sync-branches-push@main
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
| `git-config-username` | no |  | Git configuration - username (unused, kept for compatibility with the original workflow) |
| `git-config-email` | no |  | Git configuration - email (unused, kept for compatibility with the original workflow) |
| `base-branch` | no | `develop` | Branch that will be synchronized with current branch |
| `actor-override` | no |  | Override the author of event |
| `slack-token` | yes |  | Slack API token |
| `github-token` | yes |  | GitHub token used to merge, with `contents: write`. This cannot be GITHUB_TOKEN if the branch is protected: then it must be the token of an app on the bypass list of the branch's rules, e.g. an Apify Release Bot token from `get-github-app-token`. |
