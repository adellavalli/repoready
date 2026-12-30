import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEVERITIES, emptySeverityCounts, meetsSeverity, severityRank, type Severity } from '../utils/severity.js';
import type { RepoReadyConfig } from './config.js';
import type { Finding, ScanResult, ScannerName, ScannerStatus } from './types.js';
import { walkProject, type WalkResult } from './walk.js';
import { runGitScanner } from '../scanners/git.js';
import { runSecretsScanner } from '../scanners/secrets.js';
import { runSensitiveFilesScanner } from '../scanners/sensitive-files.js';
import { runLargeFilesScanner } from '../scanners/large-files.js';
import { runGitignoreScanner } from '../scanners/gitignore.js';
import { runDocumentationScanner } from '../scanners/documentation.js';
import { runDependenciesScanner } from '../scanners/dependencies.js';
import type { GitSnapshot } from '../scanners/git.js';

export const TOOL_NAME = 'repoready' as const;

let cachedVersion: string | null = null;

export function readVersion(): string {
  if (cachedVersion !== null) return cachedVersion;
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(here, '..', '..', 'package.json'),
      path.resolve(here, '..', '..', '..', 'package.json')
    ];
    for (const candidate of candidates) {
      if (!existsSync(candidate)) continue;
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as { name?: string; version?: string };
      if (parsed.name === 'repoready' && typeof parsed.version === 'string') {
        cachedVersion = parsed.version;
        return cachedVersion;
      }
    }
  } catch {
    // fall through
  }
  return '0.0.0';
}

export interface ScanContext {
  root: string;
  targetName: string;
  config: RepoReadyConfig;
  walk: WalkResult;
  trackedFiles: Set<string>;
  ignoredFiles: Set<string>;
  git: GitSnapshot;
  version: string;
  skipped: { path: string; reason: string }[];
}

export interface ScannerOutput {
  findings: Finding[];
  note?: string;
  skipped?: { path: string; reason: 'binary' | 'too-large' | 'unreadable' }[];
  filesAnalyzed?: number;
  bytesAnalyzed?: number;
}

type ScannerFn = (ctx: ScanContext) => Promise<ScannerOutput>;

const REGISTRY: { name: ScannerName; run: ScannerFn }[] = [
  { name: 'secrets', run: runSecretsScanner },
  { name: 'sensitive-files', run: runSensitiveFilesScanner },
  { name: 'large-files', run: runLargeFilesScanner },
  { name: 'gitignore', run: runGitignoreScanner },
  { name: 'dependencies', run: runDependenciesScanner },
  { name: 'documentation', run: runDocumentationScanner }
];

export interface ScanOptions {
  target: string;
  config: RepoReadyConfig;
  version?: string;
  onProgress?: (status: ScannerStatus) => void;
}

export class ScanFailure extends Error {}

export async function scanProject(options: ScanOptions): Promise<ScanResult> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const targetPath = path.resolve(options.target);
  let stat;
  try {
    stat = await fs.stat(targetPath);
  } catch {
    throw new ScanFailure(`target does not exist: ${options.target}`);
  }
  if (!stat.isDirectory()) throw new ScanFailure(`target is not a directory: ${options.target}`);

  const root = await fs.realpath(targetPath);
  const version = options.version ?? readVersion();
  const walk = await walkProject(root, { ignorePatterns: options.config.ignore });
  const skipped = [...walk.skipped];
  for (const entry of skipped) void entry;

  const scanners: ScannerStatus[] = [];
  const findings: Finding[] = [];
  let filesAnalyzed = 0;
  let bytesAnalyzed = 0;

  const baseCtx: Omit<ScanContext, 'trackedFiles' | 'ignoredFiles' | 'git'> = {
    root,
    targetName: path.basename(root),
    config: options.config,
    walk,
    version,
    skipped
  };

  let gitSnapshot: GitSnapshot = { isRepository: false };
  let trackedFiles = new Set<string>();
  let ignoredFiles = new Set<string>();
  if (options.config.scanners.git) {
    const started = Date.now();
    try {
      const output = await runGitScanner({ ...baseCtx, trackedFiles, ignoredFiles, git: gitSnapshot });
      gitSnapshot = output.git;
      trackedFiles = output.trackedFiles;
      ignoredFiles = output.ignoredFiles;
      findings.push(...output.findings);
      scanners.push({ name: 'git', status: 'completed', findings: output.findings.length, durationMs: Date.now() - started, note: output.note });
    } catch (error) {
      scanners.push({ name: 'git', status: 'error', findings: 0, durationMs: Date.now() - started, note: (error as Error).message });
      findings.push({
        ruleId: 'git/scanner-error',
        scanner: 'git',
        severity: 'low',
        title: 'Git audit could not complete',
        message: `The git audit failed: ${(error as Error).message}`,
        advice: 'Ensure git is installed and the target is readable, then re-run the scan.'
      });
    }
  } else {
    scanners.push({ name: 'git', status: 'skipped', findings: 0, durationMs: 0, note: 'disabled in configuration' });
  }
  const gitStatus = scanners[scanners.length - 1];
  if (gitStatus) options.onProgress?.(gitStatus);

  const ctx: ScanContext = { ...baseCtx, trackedFiles, ignoredFiles, git: gitSnapshot };

  for (const scanner of REGISTRY) {
    if (!options.config.scanners[scanner.name]) {
      const status: ScannerStatus = { name: scanner.name, status: 'skipped', findings: 0, durationMs: 0, note: 'disabled in configuration' };
      scanners.push(status);
      options.onProgress?.(status);
      continue;
    }
    const started = Date.now();
    try {
      const output = await scanner.run(ctx);
      findings.push(...output.findings);
      filesAnalyzed += output.filesAnalyzed ?? 0;
      bytesAnalyzed += output.bytesAnalyzed ?? 0;
      for (const entry of output.skipped ?? []) {
        if (skipped.length < 100) skipped.push(entry);
      }
      const status: ScannerStatus = {
        name: scanner.name,
        status: 'completed',
        findings: output.findings.length,
        durationMs: Date.now() - started,
        note: output.note
      };
      scanners.push(status);
      options.onProgress?.(status);
    } catch (error) {
      const status: ScannerStatus = {
        name: scanner.name,
        status: 'error',
        findings: 0,
        durationMs: Date.now() - started,
        note: (error as Error).message
      };
      scanners.push(status);
      options.onProgress?.(status);
      findings.push({
        ruleId: `${scanner.name}/scanner-error`,
        scanner: scanner.name,
        severity: 'low',
        title: `${scanner.name} scanner failed`,
        message: `The ${scanner.name} scanner could not complete: ${(error as Error).message}`,
        advice: 'Check file permissions and re-run the scan.'
      });
    }
  }

  const disabled = new Set(options.config.disabledRules);
  const filtered = findings
    .filter((finding) => !disabled.has(finding.ruleId))
    .filter((finding) => meetsSeverity(finding.severity, options.config.minSeverity))
    .sort((a, b) => {
      const bySeverity = severityRank(b.severity) - severityRank(a.severity);
      if (bySeverity !== 0) return bySeverity;
      const byFile = (a.file ?? '').localeCompare(b.file ?? '');
      if (byFile !== 0) return byFile;
      return (a.line ?? 0) - (b.line ?? 0);
    });

  const bySeverity = emptySeverityCounts();
  for (const finding of filtered) bySeverity[finding.severity as Severity] += 1;

  let verdict: ScanResult['verdict'] = 'ready';
  if (bySeverity.critical > 0) verdict = 'blocked';
  else if (bySeverity.high > 0) verdict = 'caution';

  const thresholdReached =
    options.config.failOn !== 'never' &&
    filtered.some((finding) => meetsSeverity(finding.severity, options.config.failOn as Severity));

  const finishedMs = Date.now();
  return {
    schemaVersion: '1.0',
    tool: { name: TOOL_NAME, version },
    target: { path: root, name: path.basename(root) },
    startedAt,
    finishedAt: new Date(finishedMs).toISOString(),
    durationMs: finishedMs - startedMs,
    options: {
      format: options.config.format,
      failOn: options.config.failOn,
      minSeverity: options.config.minSeverity,
      history: options.config.history,
      largeFileThreshold: options.config.largeFileThreshold,
      maxFileSize: options.config.maxFileSize
    },
    verdict,
    thresholdReached,
    summary: {
      totalFindings: filtered.length,
      bySeverity,
      filesDiscovered: walk.files.length,
      filesAnalyzed,
      bytesAnalyzed,
      ignoredCount: walk.ignoredCount,
      skippedCount: skipped.length,
      skipped
    },
    scanners,
    findings: filtered
  };
}

export { SEVERITIES };
