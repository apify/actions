# Changelog

## [1.18.0](https://github.com/apify/actions/compare/v1.17.0...v1.18.0) (2026-12-18)


### Features

* **prepare-pypi-distribution:** Set the stable release version ([#76](https://github.com/apify/actions/issues/76)) ([d25afe0](https://github.com/apify/actions/commit/d25afe0f7aa9f42617d7f73087691944651e03d5))

## [1.17.0](https://github.com/apify/actions/compare/v1.16.0...v1.17.0) (2026-12-14)


### Features

* **get-github-app-token:** Allow a token for all repositories ([#79](https://github.com/apify/actions/issues/79)) ([ff761e9](https://github.com/apify/actions/commit/ff761e928e1420c432f176c97c8479e23c646e4b))


### Bug Fixes

* **mongodb-query-index-check:** match calls with a type argument ([#70](https://github.com/apify/actions/issues/70)) ([dadc05f](https://github.com/apify/actions/commit/dadc05f0a68190bf246ae237f515f2dce07fb30a))

## [1.16.0](https://github.com/apify/actions/compare/v1.15.0...v1.16.0) (2026-12-12)


### Features

* **get-github-app-token:** Allow tokens for up to 30 repositories ([#75](https://github.com/apify/actions/issues/75)) ([be6be33](https://github.com/apify/actions/commit/be6be33552f17bbeb1287f36010d06ba52999648))

## [1.15.0](https://github.com/apify/actions/compare/v1.14.0...v1.15.0) (2026-12-10)


### Features

* **get-github-app-token:** Allow tokens for up to 20 repositories ([#73](https://github.com/apify/actions/issues/73)) ([0145d67](https://github.com/apify/actions/commit/0145d670946fec70353902ace24ab96dde2a38d1))

## [1.14.0](https://github.com/apify/actions/compare/v1.13.0...v1.14.0) (2026-12-09)


### Features

* **get-github-app-token:** Remove support for cross-org token requests ([24d73b0](https://github.com/apify/actions/commit/24d73b02e5be496a58bd6422f40b4a6c29cf9880))

## [1.13.0](https://github.com/apify/actions/compare/v1.12.0...v1.13.0) (2026-12-09)


### Features

* Add `get-github-app-token` action ([031f19e](https://github.com/apify/actions/commit/031f19e0a6854fcf41ae1a963c0f7b8f1b9a960d))
* **create-prod-release:** Allow passing GitHub token directly instead of generating it through app ([0f65e5d](https://github.com/apify/actions/commit/0f65e5d29e6fd0033c92653064b8885a7f387267))
* **get-github-app-token:** Add option to get tokens across organizations ([69897d8](https://github.com/apify/actions/commit/69897d8234669b4c9731c46d82d24b677836a992))
* **get-github-app-token:** Identify apps by slug, not ID ([8f06c9b](https://github.com/apify/actions/commit/8f06c9b2ebbb19cadb7bdb33248debdfc0ba3956))
* **get-github-app-token:** Update to latest policy file format ([90c4642](https://github.com/apify/actions/commit/90c4642c08c4bb4498a0b6759ee308dbc12dc3fc))


### Bug Fixes

* fix tests, lint ([3ea17fd](https://github.com/apify/actions/commit/3ea17fd9a374f1a84842b56daa334f8dfb6db0c7))

## [1.12.0](https://github.com/apify/actions/compare/v1.11.0...v1.12.0) (2026-12-08)


### Features

* **sync-branches:** Add instructions to use merge commits when merging branch syncing PR ([c11b27e](https://github.com/apify/actions/commit/c11b27ee40c30a3803f309cce268f148a863e4ee))


### Bug Fixes

* **signed-commit:** fail when the autostash pull conflicts ([#65](https://github.com/apify/actions/issues/65)) ([64682e8](https://github.com/apify/actions/commit/64682e8e713f1b7168ae5f7583c09707d54a4c48))

## [1.11.0](https://github.com/apify/actions/compare/v1.10.0...v1.11.0) (2026-12-03)


### Features

* add `since-tags` action ([#67](https://github.com/apify/actions/issues/67)) ([2679f9d](https://github.com/apify/actions/commit/2679f9ddc43d8d0e74c77134ec42443683ab7330))

## [1.10.0](https://github.com/apify/actions/compare/v1.9.0...v1.10.0) (2026-12-01)


### Features

* **factory-review:** guard the approval through the gateway, no secrets ([#63](https://github.com/apify/actions/issues/63)) ([8f1c9f9](https://github.com/apify/actions/commit/8f1c9f99c62c255f8fcebea97dbbeca46de6739d))


### Bug Fixes

* **execute-workflow:** keep polling when fetching the run status fails transiently ([#60](https://github.com/apify/actions/issues/60)) ([940751d](https://github.com/apify/actions/commit/940751d472b96c7321f1d170a2b6bc2f09f7b702))

## [1.9.0](https://github.com/apify/actions/compare/v1.8.0...v1.9.0) (2026-11-19)


### Features

* Update third-party actions ([#58](https://github.com/apify/actions/issues/58)) ([4e8d18c](https://github.com/apify/actions/commit/4e8d18c45a359860c6209f22e9e033ac6f3b51ab))

## [1.8.0](https://github.com/apify/actions/compare/v1.7.0...v1.8.0) (2026-11-19)


### Features

* Rewrite reusable workflows from `apify/workflows` to composite actions ([#55](https://github.com/apify/actions/issues/55)) ([a174efd](https://github.com/apify/actions/commit/a174efdf5d29153cd45b914b45856c5c474fd481))

## [1.7.0](https://github.com/apify/actions/compare/v1.6.2...v1.7.0) (2026-11-18)


### Features

* **mongodb-query-index-check:** tune review prompt from four months of PR feedback ([#42](https://github.com/apify/actions/issues/42)) ([4cf7c8f](https://github.com/apify/actions/commit/4cf7c8fb16e74f90489808f49aef6fc9cb1d741d))


### Bug Fixes

* **git-cliff-release:** fix unreleased markers and escaping in the changelog ([#38](https://github.com/apify/actions/issues/38)) ([05c858a](https://github.com/apify/actions/commit/05c858accd63d50e7db8007cf28d101ec8af3c2d))
* **mongodb-query-index-check:** stop mentioning [@mtrunkat](https://github.com/mtrunkat) in the review summary ([#49](https://github.com/apify/actions/issues/49)) ([46acfdf](https://github.com/apify/actions/commit/46acfdf4ba7fdce5feac31506461e3232ce5ae61))
* pin third-party actions to commit SHAs ([#52](https://github.com/apify/actions/issues/52)) ([5ea2ae6](https://github.com/apify/actions/commit/5ea2ae6c79ce1578e8df744e2d23ad2264451ddf))
* validate the version number in the release actions ([#54](https://github.com/apify/actions/issues/54)) ([d295fdb](https://github.com/apify/actions/commit/d295fdb0053774c8e37c72feb0a85c678f810802))
* **wait-for-checks:** read all pages of check runs ([#53](https://github.com/apify/actions/issues/53)) ([a7f4861](https://github.com/apify/actions/commit/a7f4861e568da64eebb9e492a8380f86a82819b1))

## [1.6.2](https://github.com/apify/actions/compare/v1.6.1...v1.6.2) (2026-09-30)


### Bug Fixes

* **pnpm-install:** bump pnpm/action-setup to v6.1.0 for pnpm 12 support ([#48](https://github.com/apify/actions/issues/48)) ([427f4ea](https://github.com/apify/actions/commit/427f4eac28c7ae64e35334075e57801cf6f9a623))


### Performance Improvements

* **pnpm-install:** use the runner's local disk for temp files on Windows ([#41](https://github.com/apify/actions/issues/41)) ([9fdb96b](https://github.com/apify/actions/commit/9fdb96bf549c6ee555d204cd58896d077a9d762d))

## [1.6.1](https://github.com/apify/actions/compare/v1.6.0...v1.6.1) (2026-09-21)


### Bug Fixes

* **pr-title-check:** Pinned crate-ci/typos to commit SHA of v1.50.2 ([#45](https://github.com/apify/actions/issues/45)) ([6490140](https://github.com/apify/actions/commit/64901403099768a72f36e218f835ff8a4d798264))

## [1.6.0](https://github.com/apify/actions/compare/v1.5.0...v1.6.0) (2026-09-18)


### Features

* **git-cliff-release:** Add support for pre-major releases ([#43](https://github.com/apify/actions/issues/43)) ([2aa3be8](https://github.com/apify/actions/commit/2aa3be8826a9b8b53beec46fbc1cd2fbd30143a5))

## [1.5.0](https://github.com/apify/actions/compare/v1.4.1...v1.5.0) (2026-09-01)


### Features

* **git-cliff-release:** Determine pre-release numbers ([#39](https://github.com/apify/actions/issues/39)) ([b1c5894](https://github.com/apify/actions/commit/b1c5894af176623a05181ffbcf5eb7190e0b122f))

## [1.4.1](https://github.com/apify/actions/compare/v1.4.0...v1.4.1) (2026-08-17)


### Bug Fixes

* **git-cliff-release:** upload the generated changelog as an artifact ([#36](https://github.com/apify/actions/issues/36)) ([8a3e3b2](https://github.com/apify/actions/commit/8a3e3b29cbf75fada944de8d93dc0bfa72a25a5c))

## [1.4.0](https://github.com/apify/actions/compare/v1.3.2...v1.4.0) (2026-07-03)


### Features

* Add `pull-after-push` option to `signed-commit` action ([#33](https://github.com/apify/actions/issues/33)) ([ffde975](https://github.com/apify/actions/commit/ffde975f6775cf3e51cbf81effa3493ef54f4fb6))

## [1.3.2](https://github.com/apify/actions/compare/v1.3.1...v1.3.2) (2026-07-01)


### Bug Fixes

* increase child process output buffer size in `signed-commit` to handle large diffs ([#31](https://github.com/apify/actions/issues/31)) ([49ee1be](https://github.com/apify/actions/commit/49ee1be7944c664917334d34760b863452a9bc6e))

## [1.3.1](https://github.com/apify/actions/compare/v1.3.0...v1.3.1) (2026-07-01)


### Bug Fixes

* **pnpm-install:** bump actions/cache to v6.1.0 to drop deprecated Node.js 20 runtime ([#29](https://github.com/apify/actions/issues/29)) ([7927d91](https://github.com/apify/actions/commit/7927d914a01bea7f52e771cdf9cf0a1630dfb8b4))

## [1.3.0](https://github.com/apify/actions/compare/v1.2.0...v1.3.0) (2026-06-05)


### Features

* enhance MongoDB index checker with detailed sharding guidelines and common patterns ([#25](https://github.com/apify/actions/issues/25)) ([ebbf103](https://github.com/apify/actions/commit/ebbf10368eb33412fd89dbc7094c25ba8dfb1789))
* extend MongoDB index-check prompt with six more review patterns ([#21](https://github.com/apify/actions/issues/21)) ([8bab229](https://github.com/apify/actions/commit/8bab22948562bab4bb1a4a962e5571709676550f))
* PR title check action ([#24](https://github.com/apify/actions/issues/24)) ([28507c2](https://github.com/apify/actions/commit/28507c283529cfd5de11f7046443d25a39cb73e4))
* Update model version from claude-opus-4-7 to claude-opus-4-8 ([#26](https://github.com/apify/actions/issues/26)) ([f4bd7c9](https://github.com/apify/actions/commit/f4bd7c9aeaf8c43aaac13b17e41025a32dcec039))


### Bug Fixes

* **git-cliff-release:** Improve behavior with no existing version tag ([#27](https://github.com/apify/actions/issues/27)) ([9d7631e](https://github.com/apify/actions/commit/9d7631e09fd7cc1246532c903cb22633ea3eafa4))

## [1.2.0](https://github.com/apify/actions/compare/v1.1.2...v1.2.0) (2026-05-19)


### Features

* Update of MongoDB index checker, prompt, deduplication, etc. ([#17](https://github.com/apify/actions/issues/17)) ([86b91e4](https://github.com/apify/actions/commit/86b91e4edff0c8303012e4592345c0b75f91c790))


### Bug Fixes

* Update `signed-commit` action to fix issues with unstaged or conflicted files ([#22](https://github.com/apify/actions/issues/22)) ([5e8686c](https://github.com/apify/actions/commit/5e8686c8ee6814be65af30c049855cc220409150))

## [1.1.2](https://github.com/apify/actions/compare/v1.1.1...v1.1.2) (2026-05-18)


### Bug Fixes

* Correctly pass inputs to `github-script` actions ([#15](https://github.com/apify/actions/issues/15)) ([345a1cd](https://github.com/apify/actions/commit/345a1cd7be9530977aaf169323f7a612eddee1df))

## [1.1.1](https://github.com/apify/actions/compare/v1.1.0...v1.1.1) (2026-05-18)


### Bug Fixes

* Fix type imports in actions using `github-script` ([#13](https://github.com/apify/actions/issues/13)) ([7000329](https://github.com/apify/actions/commit/7000329e667503c515621568ab031b2c21c28ff1))

## [1.1.0](https://github.com/apify/actions/compare/v1.0.0...v1.1.0) (2026-05-18)


### Features

* add mongodb-query-index-check action ([#3](https://github.com/apify/actions/issues/3)) ([e288951](https://github.com/apify/actions/commit/e288951cc60592067bc9962ffa2eff88042f27e2))
* add python-package-check composite action ([#11](https://github.com/apify/actions/issues/11)) ([cafe9c0](https://github.com/apify/actions/commit/cafe9c01037ad8d0db8335d80807c26c03435186))
* bump max-turns default to 100 and stream full Claude output ([#7](https://github.com/apify/actions/issues/7)) ([812c5cb](https://github.com/apify/actions/commit/812c5cbef2ac17071ecbafefdf14d993435d2d45))
* expand allowed-tools list for mongodb-query-index-check ([#6](https://github.com/apify/actions/issues/6)) ([42e0fe2](https://github.com/apify/actions/commit/42e0fe2e29c013cc85d19c05706c1ca919cf7a91))
* make the review prompt directive instead of descriptive ([#8](https://github.com/apify/actions/issues/8)) ([910af2a](https://github.com/apify/actions/commit/910af2ae269e3057a9fb68e733f8ae8ee8f39b13))
* mention [@mtrunkat](https://github.com/mtrunkat) in the review summary on findings ([#12](https://github.com/apify/actions/issues/12)) ([2f0becd](https://github.com/apify/actions/commit/2f0becd0c89a7e8772b1172f75d17cb746501448))


### Bug Fixes

* move state files into workspace and address bash sandbox denials ([#9](https://github.com/apify/actions/issues/9)) ([6e2aa05](https://github.com/apify/actions/commit/6e2aa054ff3ba8e47be4ccddf6c1958434d3618c))
* Stop using `@octokit/rest` in scripts ([#10](https://github.com/apify/actions/issues/10)) ([232b613](https://github.com/apify/actions/commit/232b61378362e7a3e4ae78a4eda18b42c990bfe4))

## 1.0.0 (2026-05-15)


### Features

* Add custom GitHub Actions to a separate repository ([#1](https://github.com/apify/actions/issues/1)) ([09aeef7](https://github.com/apify/actions/commit/09aeef75a109aeb29cf7d5374d0e4531e7d84e5b))
