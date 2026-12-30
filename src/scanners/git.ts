import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';
import { detectSecretsInLine } from './secret-detectors.js';

export interface GitSnapshot {
  isRepository: boolean;
  gitAvailable?: boolean;
  branch?: string;
  headCommit?: string;
  commitCount?: number;
  trackedCount?: number;
  untrackedCount?: number;
  modifiedCount?: number;
  ignoredCount?: number;
  recentCommits?: { sha: string; date: string; subject: string }[];
  error?: string;
}

export interface GitScanOutput extends ScannerOutput {
  git: GitSnapshot;
  trackedFiles: Set<string>;
  ignoredFiles: Set<string>;
}

interface GitRunResult {
  ok: boolean;
  stdout: Buffer;
  stderr: string;
  message?: string;
}

const GIT_TIMEOUT_MS = 10000;
const GIT_MAX_BUFFER = 32 * 1024 * 1024;

function runGit(args: string[], cwd: string, allowFailure = true): Promise<GitRunResult> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', '-c', 'color.ui=false', ...args],
      {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: GIT_MAX_BUFFER,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_PAGER: 'cat' }
      },
      (error, stdout, stderr) => {
        if (error) {
          if (allowFailure) {
            resolve({ ok: false, stdout: Buffer.from(stdout ?? ''), stderr: String(stderr ?? ''), message: error.message });
          } else {
            resolve({ ok: false, stdout: Buffer.from(stdout ?? ''), stderr: String(stderr ?? ''), message: error.message });
          }
          return;
        }
        resolve({ ok: true, stdout: Buffer.from(stdout ?? ''), stderr: String(stderr ?? '') });
      }
    );
  });
}

export function parsePorcelainZ(output: string): { tracked: string[]; untracked: string[]; modified: number; untrackedCount: number } {
  const tokens = output.split('\0').filter((token) => token.length > 0);
  let modified = 0;
  let untrackedCount = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] as string;
    const status = token.slice(0, 2);
    const file = token.slice(3);
    if (status === '??') {
      untrackedCount += 1;
    } else {
      modified += 1;
      if (status.includes('R') || status.includes('C')) i += 1;
    }
    void file;
  }
  return { tracked: [], untracked: [], modified, untrackedCount };
}

export function parseLsFilesZ(output: string): string[] {
  return output.split('\0').filter((entry) => entry.length > 0);
}

const HISTORY_MAX_COMMITS = 50;
const HISTORY_MAX_BYTES = 8 * 1024 * 1024;

async function scanHistory(root: string, trackedHint: Set<string>): Promise<Finding[]> {
  const result = await runGit(
    ['log', '--all', '--no-merges', '-p', '--unified=0', `-n`, String(HISTORY_MAX_COMMITS), '--format=commit:%H %cI'],
    root
  );
  if (!result.ok) return [];
  const text = result.stdout.toString('utf8');
  const capped = text.length > HISTORY_MAX_BYTES ? text.slice(0, HISTORY_MAX_BYTES) : text;
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const lines = capped.split(/\r?\n/);
  let commit = '';
  let currentFile = '';
  for (const line of lines) {
    if (line.startsWith('commit:')) {
      commit = line.slice('commit:'.length).split(' ')[0] ?? '';
      continue;
    }
    if (line.startsWith('+++ ')) {
      const raw = line.slice(4);
      if (raw.startsWith('b/')) currentFile = raw.slice(2);
      else if (raw.startsWith('/dev/null')) currentFile = '';
      else currentFile = raw.startsWith('a/') ? raw.slice(2) : raw;
      continue;
    }
    if (line.startsWith('--- ') || line.startsWith('diff ') || line.startsWith('@@') || line.startsWith('index ')) continue;
    if (!line.startsWith('+')) continue;
    const contentLine = line.slice(1);
    if (contentLine.length > 4096 || contentLine.trim() === '') continue;
    for (const match of detectSecretsInLine(contentLine)) {
      const key = `${commit}:${currentFile}:${match.ruleId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        ruleId: match.ruleId,
        scanner: 'git',
        severity: match.severity,
        title: `${match.title} in git history`,
        message: `Possible ${match.title.toLowerCase()} found in commit ${commit.slice(0, 7) || 'unknown'} (${match.redacted}).`,
        file: currentFile || undefined,
        advice: 'Rotate the credential, then remove it from history with a history rewrite such as git filter-repo before publishing.',
        metadata: { commit, history: true, redacted: match.redacted }
      });
    }
  }
  void trackedHint;
  return findings;
}

export async function runGitScanner(ctx: ScanContext): Promise<GitScanOutput> {
  const findings: Finding[] = [];
  const trackedFiles = new Set<string>();
  const ignoredFiles = new Set<string>();
  const snapshot: GitSnapshot = { isRepository: false };
  let note = '';

  let hasGitEntry = false;
  try {
    await fs.access(path.join(ctx.root, '.git'));
    hasGitEntry = true;
  } catch {
    hasGitEntry = false;
  }

  if (!hasGitEntry) {
    findings.push({
      ruleId: 'git/not-a-repository',
      scanner: 'git',
      severity: 'low',
      title: 'Not a git repository',
      message: 'The target folder is not a git repository, so tracked/ignored status could not be checked.',
      advice: 'Run git init before publishing, and re-run RepoReady.'
    });
    return { findings, git: snapshot, trackedFiles, ignoredFiles, note: 'no .git directory found' };
  }

  snapshot.isRepository = true;
  const version = await runGit(['--version'], ctx.root);
  snapshot.gitAvailable = version.ok;
  if (!version.ok) {
    findings.push({
      ruleId: 'git/git-unavailable',
      scanner: 'git',
      severity: 'low',
      title: 'git executable not available',
      message: 'A .git directory exists but the git command could not be executed.',
      advice: 'Install git or add it to PATH and re-run the scan.'
    });
    return { findings, git: snapshot, trackedFiles, ignoredFiles, note: 'git command unavailable' };
  }

  const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], ctx.root);
  if (branch.ok) snapshot.branch = branch.stdout.toString('utf8').trim();
  const head = await runGit(['rev-parse', '--short', 'HEAD'], ctx.root);
  if (head.ok) snapshot.headCommit = head.stdout.toString('utf8').trim();
  else snapshot.headCommit = undefined;

  const count = await runGit(['rev-list', '--count', 'HEAD'], ctx.root);
  if (count.ok) snapshot.commitCount = Number.parseInt(count.stdout.toString('utf8').trim(), 10) || 0;

  const status = await runGit(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all'], ctx.root);
  if (status.ok) {
    const parsed = parsePorcelainZ(status.stdout.toString('utf8'));
    snapshot.modifiedCount = parsed.modified;
    snapshot.untrackedCount = parsed.untrackedCount;
  }

  const lsFiles = await runGit(['ls-files', '-z'], ctx.root);
  if (lsFiles.ok) {
    for (const entry of parseLsFilesZ(lsFiles.stdout.toString('utf8'))) trackedFiles.add(entry);
    snapshot.trackedCount = trackedFiles.size;
  }

  const ignored = await runGit(['ls-files', '-z', '--others', '--ignored', '--exclude-standard'], ctx.root);
  if (ignored.ok) {
    for (const entry of parseLsFilesZ(ignored.stdout.toString('utf8'))) ignoredFiles.add(entry);
    snapshot.ignoredCount = ignoredFiles.size;
  }

  const log = await runGit(['log', '-n', '5', '--format=%h%x09%cI%x09%s'], ctx.root);
  if (log.ok) {
    snapshot.recentCommits = log.stdout
      .toString('utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => {
        const [sha = '', date = '', ...rest] = line.split('\t');
        return { sha, date, subject: rest.join('\t') };
      });
  }

  if (snapshot.commitCount === 0) {
    findings.push({
      ruleId: 'git/no-commits',
      scanner: 'git',
      severity: 'info',
      title: 'Repository has no commits yet',
      message: 'The repository was initialized but has no commits, so history checks were skipped.',
      advice: 'Make an initial commit after reviewing staged files.'
    });
  }
  if (snapshot.branch === 'HEAD') {
    findings.push({
      ruleId: 'git/detached-head',
      scanner: 'git',
      severity: 'low',
      title: 'Detached HEAD state',
      message: 'The repository is in detached HEAD state; no branch points at the current commit.',
      advice: 'Check out a branch (for example git switch main) before publishing.'
    });
  }
  const uncommitted = (snapshot.modifiedCount ?? 0) + (snapshot.untrackedCount ?? 0);
  if (uncommitted > 0) {
    findings.push({
      ruleId: 'git/uncommitted-changes',
      scanner: 'git',
      severity: 'info',
      title: 'Working tree has uncommitted changes',
      message: `${snapshot.modifiedCount ?? 0} modified and ${snapshot.untrackedCount ?? 0} untracked file(s) are not committed.`,
      advice: 'Review what will be committed; RepoReady still scanned untracked files for secrets.'
    });
  }

  if (ctx.config.history && snapshot.commitCount !== 0) {
    const historyFindings = await scanHistory(ctx.root, trackedFiles);
    findings.push(...historyFindings);
    note = `history scanned (up to ${HISTORY_MAX_COMMITS} commits)`;
  }

  return { findings, git: snapshot, trackedFiles, ignoredFiles, note };
}
