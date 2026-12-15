# `since-tags` GitHub Action

This action compares the committed [API Extractor](https://api-extractor.com/) report (as written by [`apify/api-extractor-report`](https://github.com/apify/api-extractor-report)) of a release with the one of the previous stable release and adds `@since Added in <version>` to the JSDoc of every public symbol that is new. It only edits the files in the working tree; committing them is up to the workflow.

Members of a new declaration are covered by its tag, so only the declaration is tagged. Symbols the entry point does not export, symbols that already have a `@since` tag and new `@deprecated` symbols are left alone. Every tagged and skipped symbol is listed in the job summary. Symbols are compared per declaration, so a member that moves to another declaration (e.g. a type alias rewritten as an interface) is tagged as new.

The action fails without touching any file if an edit would change anything but comments.

Run it after the release is published, on a checkout of the release branch with the full history (`fetch-depth: 0`), so both release tags are available.

## Usage

```yaml
steps:
  - name: Checkout
    uses: actions/checkout@v6
    with:
      fetch-depth: 0

  - name: Add `@since` tags
    uses: apify/actions/since-tags@<sha> # <version>
    with:
      version: ${{ needs.release_metadata.outputs.version_number }}
      exclude: src/generated/

  # The job needs `permissions: id-token: write` for this step.
  - name: Get app token
    id: app-token
    uses: apify/actions/get-github-app-token@<sha> # <version>
    with:
      app: my-release-bot
      permissions: |
        contents: write

  - name: Commit the tags
    uses: apify/actions/signed-commit@<sha> # <version>
    with:
      message: 'docs: add `@since` tags'
      github-token: ${{ steps.app-token.outputs.token }}
```

### Inputs

- `version` (required) — The released version. New symbols are tagged `@since Added in <version>`.
- `ref` (optional, default `v<version>`) — Tag of the release.
- `previous-ref` (optional, default the latest stable tag before `ref`) — Tag of the release to compare against.
- `report` (optional, default `docs/public-api/<package name>.api.md`) — Path to the committed API Extractor report.
- `entry` (optional, default `src/index.ts`) — Source entry point that the report describes.
- `exclude` (optional) — Whitespace-separated path prefixes that are never tagged, such as generated code.

### Outputs

- `tagged` — Number of tags added.
