# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/).

### Unreleased

- change: requires Haraka 3.5.3, which checks each target with every rcpt plugin
- change: a list alias is accepted only if every target is
- feat: aliases chain; a circuit is refused
- doc(README): without check_recipient, smtp_forward sends every recipient to the first one's host

### [2.0.0] - 2026-12-06

- change: ESM, requires Node 24; .d.ts from JSDoc
- change: the pre-1.0.2 config/aliases is not read
- fix: domains match whatever their case or IDN form
- fix: a rejected list alias leaves no recipients
- fix: don't set queue.wants=outbound #25
- fix: constructor@, toString@ are not aliases
- fix: a list target without @ is at the rcpt domain
- fix: a bad or empty target keeps the recipient
- fix: a non-string action is logged, not thrown
- doc(README): drop discards for every recipient
- doc(README): duplicate keys, examples, typos
- dep: @haraka/test-fixtures 2
- refactor: improve qlty
- test: add helpers to shrink LOC by 2/3

### [1.1.0] - 2026-05-24

- dep(address-rfc2821): replaced with @haraka/email-address
- feat: fix alias + smtp_forward w/multi-domain #22
- test: runner is now node:test #22
- test: remove unnecessary done callbacks #20

### [1.0.3] - 2025-01-30

- prettier: move config into package.json
- dep(eslint): upgrade to v9

### [1.0.2] - 2024-04-29

- fix: log when doing operations. Fixes #14
- index: make separate if blocks in cascading list
- fix: rename config/aliases to config/aliases.json
- fix: wildcard + domain matches before domain. Fixes #15
- lint: remove duplicate / stale rules from .eslintrc
- dep: eslint-plugin-haraka -> @haraka/eslint-config
- deps: bump to latest versions
- chore: populate [files] in package.json
- doc(CHANGELOG) renamed from Changes
- doc(CONTRIBUTORS): added
- doc(README): fix URL for CI tests
- ci: update to shared GHA workflows
- added the option to alias all emails with \* (#12)

### 1.0.1 - 2022-05-26

- synced from Haraka/plugins/aliases
- dep(eslint): 3 -> 8
- chore(ci): add github workflows, codeql, ci, publish
- chore(ci): delete travis and appveyor configs
- chore: ignore package-lock.json
- chore(test): replaced nodeunit with mocha
- lint: use shorthand in tests

### 1.0.0 - 2017-09-01

- imported from haraka

[1.0.1]: https://github.com/haraka/haraka-plugin-aliases/releases/tag/v1.0.1
[1.0.2]: https://github.com/haraka/haraka-plugin-aliases/releases/tag/v1.0.2
[1.0.3]: https://github.com/haraka/haraka-plugin-aliases/releases/tag/v1.0.3
[1.1.0]: https://github.com/haraka/haraka-plugin-aliases/releases/tag/v1.1.0
[2.0.0]: https://github.com/haraka/haraka-plugin-aliases/releases/tag/v2.0.0
