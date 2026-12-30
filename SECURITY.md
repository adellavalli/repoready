# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | Yes |

## Reporting a vulnerability

If you find a security issue in RepoReady itself — for example a way to make it leak secret values into reports, follow symlinks outside the target, execute project code, or write into the scanned project — please report it privately to the repository owner through GitHub's private vulnerability reporting ("Security" tab → "Report a vulnerability"). Do not open a public issue for security problems.

Please include:

- RepoReady version and Node.js version.
- Operating system.
- Minimal reproduction steps and the observed behavior.
- Any suggested fix.

## Scope

RepoReady is a local-first auditing tool. It has no server component and makes no network requests at scan time. Vulnerabilities of interest include:

- Disclosure of secret values in findings, terminal output, reports, or errors.
- Path traversal or symlink following outside the scan root.
- Execution of code or scripts from a scanned project.
- Modification of files in the scanned project (other than `repoready init` on explicit request).
- Denial of service caused by crafted repository contents that bypass file-size limits.

Detection limitations (false negatives in the secret patterns) are tracked as regular issues, not security vulnerabilities, unless they involve a leak of secret material by RepoReady itself.
