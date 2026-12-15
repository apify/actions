# `open-pull-request` GitHub Action

Open a release pull request with a changelog generated from commits, using apify/release-pr-action.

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
            contents: read
            pull_requests: write

      - uses: apify/actions/open-pull-request@main
        with:
          changelog-scopes: ...
          github-token: ${{ steps.app-token.outputs.token }}
```

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `changelog-scopes` | yes |  | Changelog scopes (i.e { "App": ["app", "application"] }) |
| `base-branch` | no | `master` | Base branch name |
| `github-token` | yes |  | GitHub token with `contents: read` and `pull_requests: write`. A pull request opened with the default GITHUB_TOKEN does not trigger workflows, so pass an app token instead, e.g. an Apify Release Bot token from `get-github-app-token`. |
| `open-ai-token` | no |  | Open AI token |
