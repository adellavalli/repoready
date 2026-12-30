# Changelog

All notable changes to RepoReady are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-31

### Added

- `repoready scan` command with target path, `--format`, `--output`, `--fail-on`, `--min-severity`, `--max-file-size`, `--large-file-threshold`, `--ignore`, `--history`, `--config`, `--no-color`, and `--quiet`.
- `repoready init` command to generate `repoready.config.json` and, on request, a starter `.gitignore`.
- `repoready rules` and `repoready version` commands.
- Secrets scanner with built-in detectors for GitHub tokens, AWS access key IDs and secret keys, PEM private key blocks, Slack tokens and webhooks, Stripe live keys, Google API keys, OpenAI and Anthropic keys, npm and PyPI tokens, DigitalOcean tokens, JWTs, bearer tokens, database URLs, and generic secret assignments. All findings are redacted.
- Inline suppression with `repoready:ignore` and `repoready:ignore-next-line`.
- Sensitive file scanner covering env files, private keys, credential stores, database files, session stores, backups, and logs, with tracked, untracked, and ignored context.
- Git audit scanner (read-only commands) and optional history secret scan.
- Gitignore coverage scanner with suggested rules and a safe generation template.
- Large file scanner with tracked/untracked context.
- Documentation scanner for README sections and npm manifest fields.
- Dependency scanner for lockfile presence and unpinned npm/Python requirements.
- Terminal, JSON (`schemaVersion 1.0`), standalone HTML, and SARIF 2.1.0 reporters.
- Strict JSON config validation with exit code 2 on invalid input.
- Unit and integration test suite using the Node.js built-in test runner.
- GitHub Actions CI workflow across Linux, Windows, and macOS.
- Documentation: README, CLI reference, configuration guide, report format reference, troubleshooting guide, contributing guide, security policy.

### Security

- Local-first design with no network calls at scan time.
- No symlink following, path traversal protection, binary skipping, and file-size limits.
- Secret values never appear in findings, logs, or any report format.
