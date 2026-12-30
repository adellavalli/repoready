# Report formats

## Terminal

Human-readable report printed to stdout. Colors are used only when stdout is an interactive terminal and \`NO_COLOR\` is not set; use \`--no-color\` to force plain text. When \`--output\` is given, the file receives plain text without colors and the same report is also printed to stdout.

## JSON (\`schemaVersion: "1.0"\`)

The JSON report is the full \`ScanResult\` object printed by \`--format json\`. Its shape is stable within the 1.0.x line:

| Field | Type | Description |
| --- | --- | --- |
| \`schemaVersion\` | \`"1.0"\` | Report schema version. |
| \`tool\` | \`{ name, version }\` | Tool identity. \`name\` is always \`repoready\`. |
| \`target\` | \`{ path, name }\` | Absolute scanned path and its folder name. |
| \`startedAt\`, \`finishedAt\` | ISO 8601 strings | Scan timestamps. |
| \`durationMs\` | number | Total scan time. |
| \`options\` | object | Effective \`format\`, \`failOn\`, \`minSeverity\`, \`history\`, \`largeFileThreshold\`, \`maxFileSize\`. |
| \`verdict\` | \`ready\` \| \`caution\` \| \`blocked\` | \`blocked\` when any critical finding exists; \`caution\` when any high finding exists; otherwise \`ready\`. |
| \`thresholdReached\` | boolean | Whether the \`failOn\` threshold was reached (exit code 1). |
| \`summary\` | object | Totals: \`totalFindings\`, \`bySeverity\` (\`info\`..\`critical\`), \`filesDiscovered\`, \`filesAnalyzed\`, \`bytesAnalyzed\`, \`ignoredCount\`, \`skippedCount\`, \`skipped\` (up to 100 entries with \`path\` and \`reason\`). |
| \`scanners\` | array | Per scanner: \`name\`, \`status\` (\`completed\` \| \`skipped\` \| \`error\`), \`findings\`, \`durationMs\`, optional \`note\`. |
| \`findings\` | array | Sorted by severity (highest first), then file and line. |

Each finding has:

| Field | Required | Description |
| --- | --- | --- |
| \`ruleId\` | yes | Stable rule identifier such as \`secrets/github-token\`. |
| \`scanner\` | yes | Scanner name. |
| \`severity\` | yes | \`info\`, \`low\`, \`medium\`, \`high\`, or \`critical\`. |
| \`title\` | yes | Short human-readable title. |
| \`message\` | yes | Description; secret values are always redacted. |
| \`file\` | no | Project-relative path using forward slashes on every platform. |
| \`line\` | no | 1-based line number. |
| \`advice\` | no | Suggested remediation. |
| \`metadata\` | no | Flat map of strings, numbers, or booleans (never raw secrets). |

Example finding:

\`\`\`json
{
  "ruleId": "secrets/github-token",
  "scanner": "secrets",
  "severity": "critical",
  "title": "GitHub access token",
  "message": "Possible github access token found (ghp_••••••••).",
  "file": "src/config.ts",
  "line": 12,
  "advice": "Revoke the token in GitHub Settings → Developer settings and load it from an environment variable instead.",
  "metadata": { "redacted": "ghp_••••••••" }
}
\`\`\`

## HTML

A single self-contained HTML file:

- Inline CSS only, no scripts, no remote fonts, images, or links.
- Content Security Policy meta tag: \`default-src 'none'; style-src 'unsafe-inline'\`.
- Every dynamic value (target path, file names, messages, advice, notes) is HTML-escaped.
- Includes verdict, severity cards, findings table, and scanner table.

## SARIF

SARIF 2.1.0 (\`$schema: https://json.schemastore.org/sarif-2.1.0.json\`).

- \`runs[0].tool.driver\` has \`name: "RepoReady"\`, the tool version, and one rule descriptor per rule used in the run, with \`properties.severity\` and \`properties["security-severity"]\`.
- Each result has \`ruleId\`, \`level\`, \`message.text\`, and a location with \`artifactLocation.uri\` (project-relative forward-slash path) and \`region.startLine\` when a line is known.
- Severity mapping: \`critical\` and \`high\` → \`error\`; \`medium\` → \`warning\`; \`low\` and \`info\` → \`note\`.
- \`runs[0].invocations[0].executionSuccessful\` is \`true\` when the scan completed; verdict and threshold state are in \`properties\`.
