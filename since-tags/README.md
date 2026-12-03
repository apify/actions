# `since-tags` GitHub Action

This action compares the committed [API Extractor](https://api-extractor.com/) report (as written by [`apify/api-extractor-report`](https://github.com/apify/api-extractor-report)) of a release with the one of the previous stable release, adds `@since Added in <version>` to the JSDoc of every public symbol that is new, and opens a pull request with the change.

Members of a new declaration are covered by its tag, so only the declaration is tagged. Symbols the entry point does not export, symbols that already have a `@since` tag and new `@deprecated` symbols are left alone. Every tagged and skipped symbol is listed in the job summary. Symbols are compared per declaration, so a member that moves to another declaration (e.g. a type alias rewritten as an interface) is tagged as new.

Run it after the release is published, on a checkout of the release branch with the full history (`fetch-depth: 0`), so both release tags are available.

## Usage

```yaml
steps:
  - name: Checkout
    uses: actions/checkout@v6
    with:
      fetch-depth: 0
      token: ${{ secrets.YOUR_GITHUB_TOKEN_WITH_WRITE_PERMISSION }}

  - name: Open a pull request with the `@since` tags
    uses: apify/actions/since-tags@<sha> # <version>
    with:
      version: ${{ needs.release_metadata.outputs.version_number }}
      exclude: src/generated/
      github-token: ${{ secrets.YOUR_GITHUB_TOKEN_WITH_WRITE_PERMISSION }}
```

### Inputs

- `version` (required) — The released version. New symbols are tagged `@since Added in <version>`.
- `github-token` (required) — Token used to push the branch and open the pull request. Pass a token that triggers workflows (not `GITHUB_TOKEN`), so checks run on the pull request.
- `ref` (optional, default `v<version>`) — Tag of the release.
- `previous-ref` (optional, default the latest stable tag before `ref`) — Tag of the release to compare against.
- `report` (optional, default `docs/public-api/<package name>.api.md`) — Path to the committed API Extractor report.
- `entry` (optional, default `src/index.ts`) — Source entry point that the report describes.
- `exclude` (optional) — Whitespace-separated path prefixes that are never tagged, such as generated code.
- `before-commit` (optional) — Shell command to run after the tags are added and before they are committed, e.g. to refresh a docs snapshot.
- `base-branch` (optional, default the checked-out branch) — Branch the pull request targets.

### Outputs

- `tagged` — Number of tags added.
- `pull-request-url` — URL of the pull request with the tags, empty when there was nothing to tag.
