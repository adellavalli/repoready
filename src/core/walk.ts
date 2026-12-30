import fs from 'node:fs/promises';
import path from 'node:path';
import { IgnoreMatcher } from '../utils/glob.js';
import { isWithinRoot, toRelativePosix } from '../utils/paths.js';
import type { SkippedEntry } from './types.js';

export const DEFAULT_SKIPPED_DIRS: ReadonlySet<string> = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '.turbo',
  '.parcel-cache',
  '.svelte-kit',
  '__pycache__',
  '.venv',
  'venv',
  '.tox',
  '.mypy_cache',
  '.pytest_cache'
]);

export interface WalkedFile {
  relativePath: string;
  absolutePath: string;
  size: number;
}

export interface WalkResult {
  root: string;
  files: WalkedFile[];
  skipped: SkippedEntry[];
  ignoredCount: number;
  truncated: boolean;
}

export interface WalkOptions {
  ignorePatterns?: readonly string[];
  maxFiles?: number;
  maxSkippedReported?: number;
}

export async function walkProject(rootInput: string, options: WalkOptions = {}): Promise<WalkResult> {
  const root = path.resolve(rootInput);
  const matcher = new IgnoreMatcher(options.ignorePatterns ?? []);
  const maxFiles = options.maxFiles ?? 100000;
  const maxSkippedReported = options.maxSkippedReported ?? 100;
  const files: WalkedFile[] = [];
  const skipped: SkippedEntry[] = [];
  let ignoredCount = 0;
  let truncated = false;

  const reportSkip = (relativePath: string, reason: SkippedEntry['reason']): void => {
    if (skipped.length < maxSkippedReported) skipped.push({ path: relativePath, reason });
  };

  const stack: string[] = [root];
  while (stack.length > 0) {
    const currentDir = stack.pop() as string;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      reportSkip(toRelativePosix(root, currentDir) || '.', 'unreadable');
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) {
        truncated = true;
        break;
      }
      const absolutePath = path.join(currentDir, entry.name);
      if (!isWithinRoot(root, absolutePath)) {
        reportSkip(toRelativePosix(root, absolutePath), 'unstable');
        continue;
      }
      const relativePath = toRelativePosix(root, absolutePath);
      if (entry.isSymbolicLink()) {
        reportSkip(relativePath, 'symlink');
        continue;
      }
      if (entry.isDirectory()) {
        if (DEFAULT_SKIPPED_DIRS.has(entry.name) || matcher.matches(relativePath, true)) {
          ignoredCount += 1;
          continue;
        }
        stack.push(absolutePath);
        continue;
      }
      if (!entry.isFile()) {
        let stat;
        try {
          stat = await fs.lstat(absolutePath);
        } catch {
          reportSkip(relativePath, 'unreadable');
          continue;
        }
        if (stat.isSymbolicLink()) {
          reportSkip(relativePath, 'symlink');
          continue;
        }
        if (!stat.isFile()) continue;
        if (matcher.matches(relativePath, false)) {
          ignoredCount += 1;
          continue;
        }
        files.push({ relativePath, absolutePath, size: stat.size });
        continue;
      }
      if (matcher.matches(relativePath, false)) {
        ignoredCount += 1;
        continue;
      }
      let stat;
      try {
        stat = await fs.lstat(absolutePath);
      } catch {
        reportSkip(relativePath, 'unreadable');
        continue;
      }
      if (stat.isSymbolicLink()) {
        reportSkip(relativePath, 'symlink');
        continue;
      }
      files.push({ relativePath, absolutePath, size: stat.size });
    }
    if (files.length >= maxFiles) {
      truncated = true;
      break;
    }
  }
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { root, files, skipped, ignoredCount, truncated };
}
