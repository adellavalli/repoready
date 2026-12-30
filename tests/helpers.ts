import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function makeTempDir(prefix = 'repoready-test-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function writeFiles(root: string, files: Record<string, string | Buffer>): void {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

export function cleanup(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {
    // best effort on locked Windows files
  }
}

export function makeProject(files: Record<string, string | Buffer>, prefix?: string): string {
  const dir = makeTempDir(prefix);
  writeFiles(dir, files);
  return dir;
}

export function git(root: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    windowsHide: true
  });
}

export function initGitRepo(root: string): void {
  git(root, ['init', '-q', '-b', 'main']);
  git(root, ['config', 'user.name', 'RepoReady Test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'commit.gpgsign', 'false']);
}

export function fakeGithubToken(): string {
  return 'ghp_' + 'A1b2C3d4E5'.repeat(4).slice(0, 36);
}

export function fakeAwsKeyId(): string {
  return 'AKIA' + 'IOSFODNN7EXAMPLE'.slice(0, 16);
}

export function fakePrivateKeyHeader(): string {
  return '-----BEGIN ' + 'RSA PRIVATE KEY-----';
}
