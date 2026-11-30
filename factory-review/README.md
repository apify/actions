# `factory-review` GitHub Action

The guard of the apify-factory review pipeline ([apify/ai-developer](https://github.com/apify/ai-developer)). A repository that opts in runs it on every pull request event from a short `factory_review.yaml` stub, which has to live in the repository itself, because only a workflow GitHub runs there receives every push.

The action holds no secret. It sends the event to the factory with the job's GitHub OIDC token, which proves which repository, workflow and run ask. The factory answers whether apify-factory's approval still stands, and starts any review the event asks for on its own side. The action withdraws the bot's approval when the answer says so, and also when no usable answer comes, so a stale approval never outlives a change. It never approves anything.

The repository's review rules live in `.factory/review-policy.json` on its default branch, which the factory reads; reviews need the repository's `factory_auto_approve` or `factory_auto_review` custom property set to `true`.

## Usage

The stub is `templates/factory_review.yaml` in apify/ai-developer, whose rollout keeps every repository's copy current. Its triggers and concurrency groups matter: a push cancels the run in progress, and the events this action passes over get groups of their own, so that none of them takes the place of a waiting run that matters. The job needs:

```yaml
permissions:
  pull-requests: write # dismisses the bot's approval
  id-token: write # the OIDC token the factory verifies

jobs:
  guard:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: apify/actions/factory-review@<sha> # <version>
```

### Inputs

- `gateway-url` (optional) — the factory's review events route; defaults to the production gateway.
- `github-token` (optional, default `${{ github.token }}`) — dismisses apify-factory's approval; needs `pull-requests: write`.
