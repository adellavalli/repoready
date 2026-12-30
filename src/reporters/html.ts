import type { ScanResult } from '../core/types.js';
import { SEVERITIES } from '../utils/severity.js';
import { escapeHtml } from '../utils/html.js';
import { formatBytes } from '../utils/bytes.js';

const SEVERITY_ORDER = SEVERITIES.slice().reverse();

export function renderHtml(result: ScanResult): string {
  const rows = result.findings
    .map((finding) => {
      const location = finding.file ? escapeHtml(finding.file) + (finding.line ? ':' + finding.line : '') : '—';
      const metadata = finding.metadata ? Object.entries(finding.metadata).map(([k, v]) => k + '=' + String(v)).join(' · ') : '';
      return (
        '<tr class="sev-' + escapeHtml(finding.severity) + '">' +
        '<td><span class="badge badge-' + escapeHtml(finding.severity) + '">' + escapeHtml(finding.severity.toUpperCase()) + '</span></td>' +
        '<td class="rule"><code>' + escapeHtml(finding.ruleId) + '</code><div class="scanner">' + escapeHtml(finding.scanner) + '</div></td>' +
        '<td><div class="loc"><code>' + location + '</code></div><div class="msg">' + escapeHtml(finding.message) + '</div>' +
        (finding.advice ? '<div class="advice">' + escapeHtml(finding.advice) + '</div>' : '') +
        (metadata ? '<div class="meta">' + escapeHtml(metadata) + '</div>' : '') +
        '</td></tr>'
      );
    })
    .join('\n');

  const cards = SEVERITY_ORDER.map((severity) => {
    return (
      '<div class="card sev-' + severity + '"><div class="card-value">' + result.summary.bySeverity[severity] + '</div>' +
      '<div class="card-label">' + severity + '</div></div>'
    );
  }).join('\n');

  const scannerRows = result.scanners
    .map((scanner) => '<tr><td><code>' + escapeHtml(scanner.name) + '</code></td><td>' + escapeHtml(scanner.status) + '</td><td>' + scanner.findings + '</td><td>' + scanner.durationMs + 'ms</td><td>' + escapeHtml(scanner.note ?? '') + '</td></tr>')
    .join('\n');

  const skippedRows = result.summary.skipped.length > 0
    ? '<h2>Skipped entries</h2><ul>' + result.summary.skipped.map((entry) => '<li><code>' + escapeHtml(entry.path) + '</code> — ' + escapeHtml(entry.reason) + '</li>').join('') + '</ul>'
    : '';

  const verdictClass = result.verdict === 'ready' ? 'ready' : result.verdict === 'caution' ? 'caution' : 'blocked';
  const verdictLabel = result.verdict === 'ready' ? 'READY' : result.verdict === 'caution' ? 'NEEDS ATTENTION' : 'BLOCKED';

  return '<!DOCTYPE html>\n' +
    '<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>RepoReady report — ' + escapeHtml(result.target.name) + '</title>\n' +
    '<style>\n' +
    ':root{color-scheme:light dark;--bg:#ffffff;--fg:#1f2328;--muted:#59636e;--border:#d1d9e0;--panel:#f6f8fa}\n' +
    '*{box-sizing:border-box}body{margin:0;padding:32px;background:var(--bg);color:var(--fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}\n' +
    'main{max-width:1080px;margin:0 auto}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}\n' +
    '.sub{color:var(--muted);margin-bottom:20px}code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12.5px}\n' +
    '.verdict{display:inline-block;padding:6px 14px;border-radius:999px;font-weight:700;font-size:13px;letter-spacing:.03em}\n' +
    '.verdict.ready{background:#1a7f37;color:#fff}.verdict.caution{background:#9a6700;color:#fff}.verdict.blocked{background:#cf222e;color:#fff}\n' +
    '.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:18px 0}\n' +
    '.card{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:12px;text-align:center}\n' +
    '.card-value{font-size:22px;font-weight:700}.card-label{font-size:11px;text-transform:uppercase;color:var(--muted);letter-spacing:.06em}\n' +
    'table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);vertical-align:top}\n' +
    'th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}\n' +
    '.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.04em;color:#fff}\n' +
    '.badge-critical{background:#a40e26}.badge-high{background:#cf222e}.badge-medium{background:#9a6700}.badge-low{background:#0969da}.badge-info{background:#59636e}\n' +
    '.scanner{font-size:11px;color:var(--muted)}.loc{font-weight:600}.msg{margin-top:2px}.advice{margin-top:4px;color:var(--muted)}.meta{font-size:11px;color:var(--muted)}\n' +
    '.kv{display:grid;grid-template-columns:180px 1fr;gap:4px 12px;font-size:13px}.kv dt{color:var(--muted)}.kv dd{margin:0}\n' +
    'footer{margin-top:32px;color:var(--muted);font-size:12px}\n' +
    '@media(max-width:720px){body{padding:16px}.cards{grid-template-columns:repeat(2,1fr)}}\n' +
    '</style>\n</head>\n<body>\n<main>\n' +
    '<h1>RepoReady security report</h1>\n' +
    '<div class="sub">' + escapeHtml(result.target.name) + ' · generated ' + escapeHtml(result.finishedAt) + ' · RepoReady v' + escapeHtml(result.tool.version) + '</div>\n' +
    '<span class="verdict ' + verdictClass + '">' + verdictLabel + '</span>\n' +
    '<div class="cards">\n' + cards + '\n</div>\n' +
    '<dl class="kv">' +
    '<dt>Target</dt><dd><code>' + escapeHtml(result.target.path) + '</code></dd>' +
    '<dt>Fail threshold</dt><dd>' + escapeHtml(result.options.failOn) + (result.thresholdReached ? ' (reached)' : ' (not reached)') + '</dd>' +
    '<dt>Minimum severity</dt><dd>' + escapeHtml(result.options.minSeverity) + '</dd>' +
    '<dt>Files</dt><dd>' + result.summary.filesDiscovered + ' discovered, ' + result.summary.filesAnalyzed + ' analyzed (' + formatBytes(result.summary.bytesAnalyzed) + '), ' + result.summary.ignoredCount + ' ignored, ' + result.summary.skippedCount + ' skipped</dd>' +
    '<dt>Duration</dt><dd>' + result.durationMs + 'ms</dd>' +
    '</dl>\n' +
    '<h2>Findings (' + result.findings.length + ')</h2>\n' +
    (result.findings.length === 0
      ? '<p>No findings at or above the configured severity.</p>'
      : '<table><thead><tr><th>Severity</th><th>Rule</th><th>Details</th></tr></thead><tbody>\n' + rows + '\n</tbody></table>') +
    '\n<h2>Scanners</h2>\n<table><thead><tr><th>Scanner</th><th>Status</th><th>Findings</th><th>Duration</th><th>Note</th></tr></thead><tbody>\n' + scannerRows + '\n</tbody></table>\n' +
    skippedRows +
    '\n<footer>Generated locally by RepoReady. No project files were uploaded. Secret values are redacted in this report.</footer>\n' +
    '</main>\n</body>\n</html>\n';
}
