# `factory-review` GitHub Action

The guard of the apify-factory review pipeline ([apify/ai-developer](https://github.com/apify/ai-developer)). A repository that opts in runs it on every pull request event from a short `factory_review.yaml` stub. The stub has to live in the repository itself, because only a workflow GitHub runs there receives every push.

The action holds no secret. It sends the event to the factory with the job's GitHub OIDC token, which proves which repository, workflow and run ask. The factory answers whether apify-factory's approval still stands, and starts any review the event asks for on its own side. The action then withdraws the bot's approval when the answer says so, and also when no usable answer comes, so a stale approval never outlives a change. It never approves anything.

The repository's review rules live in `.factory/review-policy.json` on its default branch, which the factory reads; reviews need the repository's `factory_auto_approve` or `factory_auto_review` custom property set to `true`.

## Usage

```yaml
name: apify-factory review

on:
  # Taken from the default branch, never from the pull request, so a pull request cannot rewrite
  # its own guard. Pull request code is never checked out or executed.
  pull_request_target:
    types: [opened, reopened, review_requested, review_request_removed, converted_to_draft, ready_for_review, synchronize, edited]

permissions:
  pull-requests: write
  id-token: write

# A push cancels the run in progress. The events the guard passes over (a request or removal naming
# another reviewer, an edit that keeps the base) and the bot's request being removed get groups of
# their own, so that none of them takes the place of a waiting run that matters.
concurrency:
  group: >-
    factory-review-guard-${{ github.event.pull_request.number }}-${{
      (startsWith(github.event.action, 'review_request')
        && github.event.requested_reviewer.login != 'apify-factory'
        || github.event.action == 'edited' && !github.event.changes.base) && github.run_id
      || github.event.action == 'review_request_removed' && 'withdraw'
      || 'events' }}
  cancel-in-progress: ${{ github.event.action == 'synchronize' }}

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
