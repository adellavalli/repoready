# RepoReady

**Audit your project. Secure your files. Publish with confidence.**

A local-first project auditing CLI that detects exposed secrets, checks repository hygiene, audits documentation, identifies risky files, and generates professional security reports before GitHub publication.

RepoReady runs entirely on your machine. It reads your project, reports what it finds with secret values redacted, and never uploads, commits, pushes, or modifies your files.

## Why RepoReady

Publishing a repository is the moment every ignored file, leftover backup, hardcoded key, and missing README becomes public. RepoReady gives you one fast, scriptable check before that happens:

- **Secrets** — GitHub tokens, AWS keys, PEM private keys, common API keys, database URLs, and password assignments, always redacted.
- **Sensitive files** — `.env` files, private keys, credential stores, database dumps, session files, backups and logs, with their git status.
- **Git audit** — repository state, branch, working-tree changes, tracked files, and an optional recent-history secret scan.
- **Gitignore audit** — coverage checks for env files, dependencies, build output, coverage, logs, IDE folders, OS metadata, temp files and keys.
- **Large files** — configurable threshold with tracked/untracked context and Git LFS advice.
- **Documentation** — README presence and required sections, plus manifest checks.
- **Dependencies** — missing lockfiles and unpinned versions for npm and Python requirements.
- **Reports** — terminal, JSON, standalone offline HTML, and SARIF 2.1.0.

## Requirements

- Node.js 20.12 or newer. (Developed on Node 26; the CI matrix covers Node 20, 22 and 24 on Linux, and Node 22 on Windows and macOS.)
- npm (bundled with Node.js).
- Optional: git on `PATH` for the git audit and history scan.

Zero runtime dependencies. RepoReady uses only the Node.js standard library at runtime.

## Installation

From a clone of this repository:

```bash
npm install
npm run build
npm link        # optional: puts the "repoready" command on your PATH
```

Without linking, run the built CLI directly:

```bash
node dist/cli.js scan .
```

## Quick start

```bash
# Audit the current folder
repoready scan .

# Write a standalone HTML report, fail only on critical findings
repoready scan . --format html --output reports/repoready.html --fail-on critical

# Produce SARIF for GitHub code scanning or other CI dashboards
repoready scan . --format sarif --output repoready.sarif

# Create a starter config (and optionally a safe .gitignore if one is missing)
repoready init --write-gitignore

# Also check recent git history for secrets
repoready scan . --history
```

### Real example output

The output below is from an actual scan of a small demo folder containing a synthetic test token, a `.env` file, and an incomplete README:

```text
RepoReady v1.0.0 — pre-publication audit
Target:  C:\Users\demo\demo-project

Scanners
  ✓ git               1 finding(s)      1ms  no .git directory found
  ✓ secrets           2 finding(s)      4ms  built-in detectors only; 0 file(s) skipped as larger than maxFileSize
  ✓ sensitive-files   1 finding(s)      1ms  1 sensitive file(s) reported
  ✓ large-files       0 finding(s)      7ms  threshold 10.0 MB
  ✓ gitignore         1 finding(s)      0ms  no .gitignore found
  ✓ dependencies      2 finding(s)      2ms  checked package.json
  ✓ documentation     5 finding(s)      2ms  readme: README.md

Findings (12)
  CRITICAL secrets/github-token  leak.ts:1
           Possible github access token found (ghp_••••••••).
           → Revoke the token in GitHub Settings → Developer settings and load it from an environment variable instead.
  HIGH     sensitive-files/env-file  .env
           Environment file present in the project folder (no git repository to check tracking).
           → Keep real values out of the repository, add the file to .gitignore, and commit only a .env.example template.
  MEDIUM   secrets/generic-secret-assignment  leak.ts:2
           Possible hardcoded secret assignment found (••••••••).
  ...

Summary
  critical: 1   high: 1   medium: 4   low: 5   info: 1
  Files discovered: 4 · analyzed: 4 · ignored: 0 · skipped: 0

Verdict: BLOCKED — critical findings must be fixed before publishing
Threshold --fail-on high: reached
```

Secret values never appear in any report format; only a redacted prefix such as `ghp_••••••••` is shown.

## CLI commands

| Command | Description |
| --- | --- |
| `repoready scan [path]` | Run a local pre-publication audit (default command). |
| `repoready init [path]` | Create a starter `repoready.config.json`; `--print` shows it without writing. `--write-gitignore` creates a safe starter `.gitignore` only if one is missing. |
| `repoready rules` | List built-in secret detection rule IDs. |
| `repoready version` | Print the version. |
| `repoready --help` | Show usage. |

### Scan options

| Option | Description | Default |
| --- | --- | --- |
| `--format <terminal\|json\|html\|sarif>` | Report format. | `terminal` |
| `--output <file>` | Write the report to a file instead of stdout. | stdout |
| `--fail-on <severity\|never>` | Exit 1 when a finding at or above this severity exists. | `high` |
| `--min-severity <severity>` | Filter reported findings. | `info` |
| `--max-file-size <size>` | Files larger than this are skipped by the content (secrets) scanner. | `1MB` |
| `--large-file-threshold <size>` | Size that triggers a large-file finding. | `10MB` |
| `--ignore <glob>` | Extra ignore pattern (repeatable). | none |
| `--history` | Scan up to the last 50 commits for secrets. | off |
| `--config <file>` | Use a specific config file. | `repoready.config.json` in the target |
| `--no-color` | Disable ANSI colors. | auto |
| `--quiet` | Reduce progress output. | off |

Sizes accept plain bytes or suffixes such as `512KB`, `10MB`, `2GB`.

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Scan completed and no finding is at or above the `--fail-on` threshold. |
| `1` | At least one finding is at or above the `--fail-on` threshold. |
| `2` | Invalid arguments, invalid config, missing target, or scan failure. |

## Configuration

Place `repoready.config.json` in the project root. All fields are optional; see [docs/configuration.md](docs/configuration.md) for the full reference.

```json
{
  "ignore": ["fixtures/**", "*.fixture.ts"],
  "disabledRules": ["secrets/generic-secret-assignment"],
  "minSeverity": "low",
  "failOn": "high",
  "maxFileSize": "1MB",
  "largeFileThreshold": "10MB",
  "history": false,
  "format": "terminal",
  "scanners": {
    "git": true,
    "secrets": true,
    "sensitive-files": true,
    "large-files": true,
    "gitignore": true,
    "documentation": true,
    "dependencies": true
  }
}
```

Config files are parsed as strict JSON and validated. Unknown keys, wrong types, invalid severities, and traversal patterns are rejected with exit code 2. Config values are never executed — they are treated as data only.

## Reporting formats

- **terminal** — human-readable summary, ideal for local runs.
- **json** — the full `ScanResult` object with `schemaVersion: "1.0"`; documented in [docs/report-formats.md](docs/report-formats.md).
- **html** — one self-contained offline file with inline CSS and a restrictive Content Security Policy; all untrusted content is HTML-escaped; no remote assets.
- **sarif** — SARIF 2.1.0 for GitHub code scanning and other CI dashboards.

## Security architecture

- **Local-first**: no network calls at scan time, ever. Nothing is uploaded.
- **Read-only**: RepoReady never writes into the scanned project (only `init` writes the config and optional starter `.gitignore`, and only on explicit request).
- **Redaction**: secret values are redacted before any finding is created; raw matches are never stored, printed, logged, or emitted.
- **No symlink following**: symlinked files and folders are skipped and reported.
- **Path safety**: every walked path is verified to stay within the target root; config ignore patterns containing `..` are rejected.
- **Bounded work**: files above `maxFileSize` are not content-scanned, binary files are skipped, dependency and build folders are skipped by default, and file reads use bounded concurrency.
- **Safe git usage**: only read-only git commands (`status`, `ls-files`, `rev-parse`, `log`) run in the target folder; no target scripts, hooks, or package scripts are executed.
- **Never executes project code**: manifests are parsed as JSON text only.
- **Suggested gitignore changes are never applied automatically**: `init --write-gitignore` is the only path and it will not overwrite an existing `.gitignore` without `--force`.

## CI usage

The included workflow runs on Ubuntu, Windows, and macOS, performs a typecheck, lint, build, the full test suite, and a RepoReady self-scan. A minimal self-scan step of your own:

```yaml
- run: npx repoready scan . --fail-on high --format sarif --output repoready.sarif
```

## Limitations

- Built-in secret detection is pattern-based and covers well-known formats. It is **not** a comprehensive secret detection guarantee: it can miss custom or obfuscated secrets and can produce occasional false positives. Review findings; use inline comments or config to suppress verified false positives.
- Entropy analysis is not performed in v1.0.0.
- The optional Gitleaks external engine mentioned in the original product brief is **not** integrated in v1.0.0. RepoReady reports its own built-in engine only and never downloads or executes external scanners.
- The history scan covers up to the last 50 commits and is disabled by default.
- Documentation section checks are heuristic (heading and keyword matching), not a prose review.
- Secret pattern scanning skips individual lines longer than 4,096 characters (for example minified bundles).
- Language support for dependency checks is limited to npm manifests and `requirements.txt`.

## Roadmap

- Optional external engine integration with explicit consent.
- Entropy-based secret detection.
- More manifest formats (pyproject.toml, Cargo.toml, go.mod).
- Configurable HTML report themes.
- Additional inline suppression forms.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and focused pull requests are welcome.

## Security

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities in RepoReady itself.

## License status

No LICENSE file is included and no license has been granted. All rights are reserved by the author. The `package.json` `license` field is set to `UNLICENSED` to reflect that. If a license is chosen later, it will be added explicitly.
