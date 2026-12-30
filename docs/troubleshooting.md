# Troubleshooting

## The scan exits with code 2

Exit code 2 means RepoReady could not run the scan. The error message on stderr names the cause:

- **Unknown option or invalid value** \u2014 check \`repoready --help\`; severities are \`info\`, \`low\`, \`medium\`, \`high\`, \`critical\`, and formats are \`terminal\`, \`json\`, \`html\`, \`sarif\`.
- **Target directory does not exist** \u2014 verify the path; on Windows paths with spaces should be quoted.
- **Config file not found or invalid** \u2014 run \`repoready init --print\` to see a valid starter config. Common causes are trailing commas, comments (not allowed in JSON), unknown keys, or an ignore pattern containing \`..\`.
- **Config already exists on \`init\`** \u2014 pass \`--force\` to overwrite.

## I get false positives from the secrets scanner

1. Confirm the matched value is not a real credential.
2. Add an inline comment on that line: \`repoready:ignore\` (optionally after the rule ID, for example \`repoready:ignore secrets/generic-secret-assignment\`), or \`repoready:ignore-next-line\` on the previous line.
3. For a pattern used across many files, disable the rule in \`repoready.config.json\`: \`"disabledRules": ["secrets/generic-secret-assignment"]\`.
4. For generated folders, add a pattern to \`ignore\` or pass \`--ignore\`.

## The git audit reports "Not a git repository"

The target folder has no \`.git\` entry. RepoReady still scans files, but cannot know which files are tracked, untracked, or ignored. Run \`git init\` if this is the project you plan to publish.

## The git audit reports "git executable not available"

A \`.git\` directory exists but \`git\` could not be executed. Install git and make sure it is on \`PATH\`.

## Git status shows different file counts than expected

RepoReady runs \`git status --porcelain\` and \`git ls-files\` inside the target folder with the same index and ignore rules as your git client. Files inside skipped directories (\`node_modules\`, build output, and similar) are not discovered by the walker even if git tracks them.

## A large file was not scanned for secrets

Files larger than \`maxFileSize\` (default 1MB) are skipped by the content scanner to keep scans fast and bounded. They are still reported by the large-file scanner. Raise \`--max-file-size\` if you need content scanning for a specific file.

## Symlinked files or folders are missing from the scan

RepoReady does not follow symlinks. Symlinks are listed in \`summary.skipped\` with reason \`symlink\`. This is intentional path-safety behavior.

## History scanning found an old secret that is already removed

The secret remains in git history and would be published with the repository. Rotate the credential, then remove it from history with a tool such as \`git filter-repo\` before publishing.

## Windows path notes

- Paths in reports always use forward slashes, for example \`src/config/app.ts:12\`.
- Targets may be passed with backslashes or forward slashes; quote paths containing spaces.
- \`repoready scan .\` works in PowerShell, Command Prompt, and Git Bash.

## Colors appear when piping output

Colors are disabled automatically when stdout is not a terminal, when \`NO_COLOR\` is set, or with \`--no-color\`. Set \`NO_COLOR=1\` in CI environments.
