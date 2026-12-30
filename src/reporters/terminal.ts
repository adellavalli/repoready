import type { Finding, ScanResult } from '../core/types.js';
import { SEVERITIES, type Severity } from '../utils/severity.js';

export interface TerminalOptions {
  color?: boolean;
  quiet?: boolean;
}

const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  magenta: '\u001b[35m',
  cyan: '\u001b[36m',
  gray: '\u001b[90m'
};

const SEVERITY_COLOR: Record<Severity, string> = {
  critical: ANSI.red + ANSI.bold,
  high: ANSI.red,
  medium: ANSI.yellow,
  low: ANSI.cyan,
  info: ANSI.gray
};

function paint(enabled: boolean, color: string, text: string): string {
  return enabled ? color + text + ANSI.reset : text;
}

export function formatFindingLine(finding: Finding): string {
  const location = finding.file ? (finding.line ? finding.file + ':' + finding.line : finding.file) : '';
  return location;
}

export function renderTerminal(result: ScanResult, options: TerminalOptions = {}): string {
  const useColor = options.color ?? false;
  const lines: string[] = [];
  const title = 'RepoReady v' + result.tool.version + ' — pre-publication audit';
  lines.push(paint(useColor, ANSI.bold + ANSI.blue, title));
  lines.push('Target:  ' + result.target.path);
  lines.push('Local-only scan · no files uploaded or modified');
  lines.push('');

  if (!options.quiet) {
    lines.push(paint(useColor, ANSI.bold, 'Scanners'));
    for (const scanner of result.scanners) {
      const mark = scanner.status === 'completed' ? paint(useColor, ANSI.green, '✓') : scanner.status === 'skipped' ? '-' : paint(useColor, ANSI.red, '✗');
      const note = scanner.note ? paint(useColor, ANSI.dim, '  ' + scanner.note) : '';
      lines.push('  ' + mark + ' ' + scanner.name.padEnd(16) + String(scanner.findings).padStart(3) + ' finding(s)  ' + String(scanner.durationMs).padStart(5) + 'ms' + note);
    }
    lines.push('');
  }

  if (result.findings.length === 0) {
    lines.push(paint(useColor, ANSI.green, 'No findings at or above the configured severity.'));
    lines.push('');
  } else {
    lines.push(paint(useColor, ANSI.bold, 'Findings (' + result.findings.length + ')'));
    for (const finding of result.findings) {
      const badge = paint(useColor, SEVERITY_COLOR[finding.severity], finding.severity.toUpperCase().padEnd(8));
      const location = formatFindingLine(finding);
      lines.push('  ' + badge + ' ' + paint(useColor, ANSI.bold, finding.ruleId) + (location ? '  ' + location : ''));
      lines.push('           ' + finding.message);
      if (finding.advice) lines.push('           ' + paint(useColor, ANSI.dim, '→ ' + finding.advice));
    }
    lines.push('');
  }

  const counts = SEVERITIES.slice()
    .reverse()
    .filter((severity) => result.summary.bySeverity[severity] > 0)
    .map((severity) => paint(useColor, SEVERITY_COLOR[severity], severity + ': ' + result.summary.bySeverity[severity]));
  lines.push(paint(useColor, ANSI.bold, 'Summary'));
  lines.push('  ' + (counts.length > 0 ? counts.join('   ') : 'none'));
  lines.push('  Files discovered: ' + result.summary.filesDiscovered + ' · analyzed: ' + result.summary.filesAnalyzed + ' · ignored: ' + result.summary.ignoredCount + ' · skipped: ' + result.summary.skippedCount);
  if (result.summary.skipped.length > 0 && !options.quiet) {
    const preview = result.summary.skipped.slice(0, 5).map((entry) => entry.path + ' (' + entry.reason + ')').join(', ');
    lines.push('  Skipped: ' + preview + (result.summary.skipped.length > 5 ? ', …' : ''));
  }
  lines.push('');

  const verdictText =
    result.verdict === 'ready' ? 'READY — no high or critical findings' :
    result.verdict === 'caution' ? 'CAUTION — high-severity findings need attention' :
    'BLOCKED — critical findings must be fixed before publishing';
  const verdictColor = result.verdict === 'ready' ? ANSI.green : result.verdict === 'caution' ? ANSI.yellow : ANSI.red;
  lines.push(paint(useColor, ANSI.bold, 'Verdict: ') + paint(useColor, verdictColor + ANSI.bold, verdictText));
  lines.push('Threshold --fail-on ' + result.options.failOn + ': ' + (result.thresholdReached ? paint(useColor, ANSI.red, 'reached') : paint(useColor, ANSI.green, 'not reached')));
  lines.push(paint(useColor, ANSI.dim, 'Completed in ' + result.durationMs + 'ms. Local-only scan: no files were uploaded or modified.'));
  return lines.join('\n') + '\n';
}
