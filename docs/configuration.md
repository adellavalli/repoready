# Configuration reference

RepoReady reads an optional \`repoready.config.json\` file from the scanned project root, or the file passed to \`--config\`. The file is parsed as strict JSON and validated before scanning.

All keys are optional. Unknown keys, wrong value types, unknown scanner names, invalid severities, unknown size units, and ignore patterns containing \`..\` cause exit code 2 with a message naming the problem.

## Keys

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| \`ignore\` | string[] | \`[]\` | Additional glob patterns to skip while walking the project. Same syntax as \`.gitignore\`: \`*\`, \`?\`, \`**\`, trailing \`/\` for directories, leading \`/\` to anchor to the project root, and \`!\` negation. |
| \`disabledRules\` | string[] | \`[]\` | Rule IDs to suppress entirely. |
| \`minSeverity\` | severity | \`"info"\` | Minimum severity reported. |
| \`failOn\` | severity or \`"never"\` | \`"high"\` | Exit code 1 when a reported finding is at or above this severity. |
| \`maxFileSize\` | bytes or size string | \`"1MB"\` | Files larger than this are not scanned for secrets (they are still checked by the file-metadata scanners). |
| \`largeFileThreshold\` | bytes or size string | \`"10MB"\` | Files at or above this size produce a large-file finding. |
| \`history\` | boolean | \`false\` | Scan up to the last 50 commits for secrets. |
| \`format\` | \`terminal\`, \`json\`, \`html\`, \`sarif\` | \`"terminal"\` | Default report format. \`--format\` overrides it. |
| \`scanners\` | object | all \`true\` | Enable or disable individual scanners. Allowed keys: \`git\`, \`secrets\`, \`sensitive-files\`, \`large-files\`, \`gitignore\`, \`documentation\`, \`dependencies\`. |

## Example

See [examples/repoready.config.json](../examples/repoready.config.json):

\`\`\`json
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
\`\`\`

## Precedence

Command-line flags override config values:

- \`--min-severity\` overrides \`minSeverity\`.
- \`--fail-on\` overrides \`failOn\`.
- \`--format\` overrides \`format\`.
- \`--max-file-size\` overrides \`maxFileSize\`.
- \`--large-file-threshold\` overrides \`largeFileThreshold\`.
- \`--history\` enables history scanning.
- \`--ignore\` patterns are appended to \`ignore\`.

## Safety

Config files are never evaluated as JavaScript. Values such as \`ignore\` patterns are used only as strings. Ignore patterns are converted to regular expressions for matching and patterns containing \`..\` are rejected to prevent matching outside the project.
