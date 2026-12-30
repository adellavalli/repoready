# Contributing to RepoReady

Thanks for your interest in improving RepoReady.

## Getting started

```bash
npm install
npm run build
npm test
npm run lint
npm run typecheck
```

Node.js 20.12 or newer is required. The project uses TypeScript (strict) and the Node.js built-in test runner; there is no runtime dependency.

## Project layout

- `src/cli.ts` — CLI entry point and command handling.
- `src/cli/` — argument parsing.
- `src/core/` — types, config validation, filesystem walker, scan orchestration.
- `src/scanners/` — one module per scanner.
- `src/reporters/` — terminal, JSON, HTML, SARIF output.
- `src/utils/` — glob matching, redaction, path helpers, byte formatting.
- `tests/` — unit and integration tests.
- `docs/` — reference documentation.

## Guidelines

- Keep runtime dependencies at zero unless discussed in an issue first.
- Never log or store raw secret values in code, tests, fixtures, logs, or reports.
- Use synthetic credentials in tests; build them at runtime rather than pasting realistic keys.
- Add or update tests for every behavior change.
- Run `npm run check` (typecheck, lint, tests, self-scan) before opening a pull request.
- Keep path handling cross-platform: use `node:path` and report paths with forward slashes.
- Update `docs/` and `CHANGELOG.md` for user-visible changes.

## Reporting issues

Please include the RepoReady version, Node.js version, operating system, the command you ran, and the output (after confirming it contains no secrets). Report security issues privately as described in [SECURITY.md](SECURITY.md).
