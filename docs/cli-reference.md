# CLI reference

## Synopsis

    repoready scan [path] [options]
    repoready init [path] [options]
    repoready rules
    repoready version
    repoready --help

When no command is given, the first argument is treated as a command. \`scan\` is the default command only when the first argument is an option or omitted; an unknown first word exits with code 2.

## repoready scan

Audits a directory without modifying it.

| Option | Value | Default | Notes |
| --- | --- | --- | --- |
| \`--format\` | \`terminal\`, \`json\`, \`html\`, \`sarif\` | \`terminal\` | HTML and terminal reports support \`--output\`; JSON and SARIF are written to stdout when \`--output\` is omitted. |
| \`--output\` | file path | none | Parent directories are created. |
| \`--fail-on\` | \`info\`, \`low\`, \`medium\`, \`high\`, \`critical\`, \`never\` | \`high\` | Exit code 1 when any reported finding is at or above this level. |
| \`--min-severity\` | severity | \`info\` | Findings below this level are omitted, and the exit threshold is evaluated on the remaining findings. |
| \`--max-file-size\` | bytes or size | \`1MB\` | Content scanning skips larger files; they are still audited by metadata scanners. |
| \`--large-file-threshold\` | bytes or size | \`10MB\` | Files at or above this size produce a large-file finding. |
| \`--ignore\` | glob | none | Repeatable. Added to config \`ignore\`. |
| \`--history\` | flag | off | Scans the last 50 commits for secrets. |
| \`--config\` | file path | \`repoready.config.json\` in target | Missing explicit config exits 2. |
| \`--no-color\` | flag | auto | Colors are on only for an interactive terminal and never when \`NO_COLOR\` is set. |
| \`--quiet\` | flag | off | Hides scanner progress lines and skipped-file preview. |

Size values: a plain integer is bytes; suffixes \`B\`, \`KB\`, \`MB\`, \`GB\` (decimal, 1000-based) and \`KiB\`, \`MiB\`, \`GiB\` (1024-based) are accepted; fractional values such as \`1.5MB\` are allowed.

### Exit codes

| Code | Condition |
| --- | --- |
| 0 | Scan succeeded and no reported finding meets \`--fail-on\` (or \`--fail-on never\`). |
| 1 | At least one reported finding is at or above \`--fail-on\`. |
| 2 | Invalid CLI arguments, invalid or unreadable config, missing target, or scan failure. |

## repoready init

Creates \`repoready.config.json\` in the target directory with the recommended defaults.

| Option | Effect |
| --- | --- |
| \`--print\` | Print the starter config to stdout and write nothing. |
| \`--force\` | Overwrite an existing config (and existing \`.gitignore\` when combined with \`--write-gitignore\`). |
| \`--write-gitignore\` | Write the starter \`.gitignore\` template. Without \`--force\`, an existing \`.gitignore\` is left untouched. |

Running \`init\` when the config already exists and \`--force\` is not given exits with code 2 and changes nothing.

## repoready rules

Prints the built-in secret detector rule IDs, one per line, for use with \`disabledRules\` and inline suppressions:

- \`secrets/github-token\`
- \`secrets/aws-access-key-id\`
- \`secrets/aws-secret-access-key\`
- \`secrets/private-key-block\`
- \`secrets/slack-token\`
- \`secrets/slack-webhook\`
- \`secrets/stripe-key\`
- \`secrets/google-api-key\`
- \`secrets/openai-key\`
- \`secrets/anthropic-key\`
- \`secrets/npm-token\`
- \`secrets/npmrc-auth-token\`
- \`secrets/pypi-token\`
- \`secrets/digitalocean-token\`
- \`secrets/jwt\`
- \`secrets/bearer-token\`
- \`secrets/database-url\`
- \`secrets/generic-secret-assignment\`

Other scanner rule IDs:

- \`git/not-a-repository\`, \`git/no-commits\`, \`git/detached-head\`, \`git/uncommitted-changes\`, \`git/git-unavailable\`
- \`sensitive-files/env-file\`, \`sensitive-files/env-template\`, \`sensitive-files/private-key\`, \`sensitive-files/credentials\`, \`sensitive-files/database-backup\`, \`sensitive-files/auth-session\`, \`sensitive-files/backup\`, \`sensitive-files/log-file\`
- \`large-files/oversized-file\`
- \`gitignore/missing\`, \`gitignore/missing-env\`, \`gitignore/missing-dependencies\`, \`gitignore/missing-build\`, \`gitignore/missing-coverage\`, \`gitignore/missing-logs\`, \`gitignore/missing-os\`, \`gitignore/missing-ide\`, \`gitignore/missing-temp\`, \`gitignore/missing-keys\`
- \`documentation/readme-missing\`, \`documentation/readme-unreadable\`, \`documentation/missing-description\`, \`documentation/missing-install\`, \`documentation/missing-usage\`, \`documentation/missing-requirements\`, \`documentation/missing-configuration\`, \`documentation/missing-license\`, \`documentation/manifest-description-missing\`, \`documentation/manifest-incomplete\`, \`documentation/manifest-license-field\`, \`documentation/manifest-invalid\`
- \`dependencies/lockfile-missing\`, \`dependencies/unpinned-version\`, \`dependencies/unpinned-python\`, \`dependencies/invalid-manifest\`

## Inline suppressions

Put a comment on the line containing the match:

    const sample = "ghp_..." // repoready:ignore

Or ignore the next line:

    // repoready:ignore-next-line secrets/github-token
    const sample = "ghp_..."

To ignore only specific rules, list them comma-separated after the marker: \`repoready:ignore secrets/github-token,secrets/generic-secret-assignment\`. The marker \`*\` ignores every rule on that line.

Suppressions only affect the secrets scanner. To disable a rule globally, add its rule ID to \`disabledRules\` in the config file.
