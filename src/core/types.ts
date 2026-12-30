import type { Severity } from '../utils/severity.js';

export type ScannerName = 'git' | 'secrets' | 'sensitive-files' | 'large-files' | 'gitignore' | 'documentation' | 'dependencies';

export const SCANNER_NAMES: readonly ScannerName[] = [
  'git',
  'secrets',
  'sensitive-files',
  'large-files',
  'gitignore',
  'documentation',
  'dependencies'
];

export type OutputFormat = 'terminal' | 'json' | 'html' | 'sarif';

export const OUTPUT_FORMATS: readonly OutputFormat[] = ['terminal', 'json', 'html', 'sarif'];

export interface Finding {
  ruleId: string;
  scanner: ScannerName;
  severity: Severity;
  title: string;
  message: string;
  file?: string;
  line?: number;
  advice?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface ScannerStatus {
  name: ScannerName;
  status: 'completed' | 'skipped' | 'error';
  findings: number;
  durationMs: number;
  note?: string;
}

export interface SkippedEntry {
  path: string;
  reason: 'symlink' | 'ignored' | 'binary' | 'too-large' | 'unreadable' | 'unstable';
}

export interface ScanSummary {
  totalFindings: number;
  bySeverity: Record<Severity, number>;
  filesDiscovered: number;
  filesAnalyzed: number;
  bytesAnalyzed: number;
  ignoredCount: number;
  skippedCount: number;
  skipped: SkippedEntry[];
}

export interface ScanResult {
  schemaVersion: '1.0';
  tool: { name: 'repoready'; version: string };
  target: { path: string; name: string };
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  options: {
    format: OutputFormat;
    failOn: Severity | 'never';
    minSeverity: Severity;
    history: boolean;
    largeFileThreshold: number;
    maxFileSize: number;
  };
  verdict: 'ready' | 'caution' | 'blocked';
  thresholdReached: boolean;
  summary: ScanSummary;
  scanners: ScannerStatus[];
  findings: Finding[];
}
