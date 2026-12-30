import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { defaultConfig } from '../src/core/config.js';
import { scanProject } from '../src/core/scan.js';
import { missingGitignoreCategories } from '../src/scanners/gitignore.js';
import { cleanup, fakeGithubToken, git, initGitRepo, makeProject } from './helpers.js';

function config(overrides: Record<string, unknown> = {}) {
  return { ...defaultConfig(), ...overrides } as ReturnType<typeof defaultConfig>;
}

const README = [
  '# Demo',
  '',
  'Demo project description that explains what the tool does and who it is for.',
  '',
  '## Requirements',
  '',
  'Node.js 20 or newer.',
  '',
  '## Installation',
  '',
  'Run npm install demo.',
  '',
  '## Usage',
  '',
  'Run the command shown below.',
  '',
  'BT_BT_BT',
  'npm start',
  'BT_BT_BT',
  '',
  '## Configuration',
  '',
  'No configuration is required.',
  '',
  '## License',
  '',
  'No license has been chosen yet.',
  ''
].join('\n').replace(/BT_BT_BT/g, String.fromCharCode(96).repeat(3));

const GITIGNORE = [
  'node_modules/',
  '.env',
  '.env.*',
  '!.env.example',
  'dist/',
  'build/',
  'coverage/',
  '*.log',
  '.idea/',
  '.vscode/',
  '.DS_Store',
  'Thumbs.db',
  '*.tmp',
  '*.bak',
  '*.swp',
  '*.pem',
  '*.key'
].join('\n');

test('a clean project passes with no high or critical findings', async () => {
  const dir = makeProject({
    'README.md': README,
    '.gitignore': GITIGNORE,
    'package.json': JSON.stringify({ name: 'demo', version: '1.0.0', description: 'demo', license: 'UNLICENSED', dependencies: { thing: '^1.0.0' } }),
    'package-lock.json': '{}',
    'src/index.js': 'export const answer = 42;\n'
  });
  try {
    initGitRepo(dir);
    const result = await scanProject({ target: dir, config: config(), version: '1.0.0' });
    assert.equal(result.verdict, 'ready');
    assert.equal(result.thresholdReached, false);
    const severe = result.findings.filter((f) => f.severity === 'high' || f.severity === 'critical');
    assert.deepEqual(severe.map((f) => f.ruleId), []);
  } finally {
    cleanup(dir);
  }
});

test('tracked .env is critical, untracked .env is high, ignored .env is medium', async () => {
  const dir = makeProject({
    '.gitignore': '.env.local\n',
    '.env': 'APP_MODE=demo\n',
    '.env.local': 'APP_MODE=local\n'
  });
  try {
    initGitRepo(dir);
    const noDocs = config({ scanners: { ...defaultConfig().scanners, gitignore: false, documentation: false } });
    const first = await scanProject({ target: dir, config: noDocs, version: '1.0.0' });
    const untrackedHit = first.findings.find((f) => f.ruleId === 'sensitive-files/env-file' && f.file === '.env');
    assert.equal(untrackedHit?.severity, 'high');
    assert.equal(untrackedHit?.metadata?.gitStatus, 'untracked');

    git(dir, ['add', '.env']);
    const second = await scanProject({ target: dir, config: noDocs, version: '1.0.0' });
    const trackedNow = second.findings.find((f) => f.ruleId === 'sensitive-files/env-file' && f.file === '.env');
    assert.equal(trackedNow?.severity, 'critical');
    assert.equal(trackedNow?.metadata?.gitStatus, 'tracked');

    const ignoredNow = second.findings.find((f) => f.ruleId === 'sensitive-files/env-file' && f.file === '.env.local');
    assert.equal(ignoredNow?.severity, 'medium');
    assert.equal(ignoredNow?.metadata?.gitStatus, 'ignored');
  } finally {
    cleanup(dir);
  }
});

test('sensitive file scanner never puts file contents into findings', async () => {
  const marker = 'TOPSECRETVALUE_' + '9'.repeat(20);
  const dir = makeProject({ '.env': 'KEY=' + marker + '\n' });
  try {
    const result = await scanProject({ target: dir, config: config({ scanners: { ...defaultConfig().scanners, secrets: false, documentation: false, dependencies: false } }), version: '1.0.0' });
    assert.equal(result.findings.some((f) => JSON.stringify(f).includes(marker)), false);
    assert.ok(result.findings.some((f) => f.ruleId === 'sensitive-files/env-file'));
  } finally {
    cleanup(dir);
  }
});

test('large file scanner respects the threshold and tracked state', async () => {
  const dir = makeProject({ 'assets/big.bin': Buffer.alloc(2048, 121), 'src/small.js': 'export {};\n' });
  try {
    initGitRepo(dir);
    const result = await scanProject({
      target: dir,
      config: config({ largeFileThreshold: 1024, maxFileSize: 512, scanners: { ...defaultConfig().scanners, documentation: false, gitignore: false, dependencies: false } }),
      version: '1.0.0'
    });
    const large = result.findings.filter((f) => f.ruleId === 'large-files/oversized-file');
    assert.equal(large.length, 1);
    assert.equal(large[0]?.file, 'assets/big.bin');
    assert.equal(large[0]?.severity, 'medium');
    assert.equal(large[0]?.metadata?.bytes, 2048);
  } finally {
    cleanup(dir);
  }
});

test('gitignore scanner classifies coverage categories', () => {
  const covered = missingGitignoreCategories('.env\nnode_modules/\ndist/\ncoverage/\n*.log\n.DS_Store\nThumbs.db\n.idea/\n.vscode/\n*.tmp\n*.bak\n*.swp\n*.pem\n*.key\n');
  assert.equal(covered.length, 0);
  const partial = missingGitignoreCategories('node_modules/\n');
  assert.ok(partial.some((entry) => entry.rule.key === 'env'));
  assert.ok(partial.some((entry) => entry.rule.key === 'os'));
});

test('documentation scanner flags missing README', async () => {
  const dir = makeProject({ 'src/a.js': 'export {};\n' });
  try {
    const result = await scanProject({ target: dir, config: config({ scanners: { ...defaultConfig().scanners, git: false, gitignore: false, dependencies: false } }), version: '1.0.0' });
    assert.ok(result.findings.some((f) => f.ruleId === 'documentation/readme-missing' && f.severity === 'high'));
  } finally {
    cleanup(dir);
  }
});

test('dependencies scanner reports lockfile and unpinned versions', async () => {
  const dir = makeProject({ 'package.json': JSON.stringify({ name: 'x', version: '1.0.0', description: 'x', dependencies: { a: '*', b: '^2.0.0' } }) });
  try {
    const result = await scanProject({ target: dir, config: config({ scanners: { ...defaultConfig().scanners, git: false, gitignore: false, documentation: false } }), version: '1.0.0' });
    assert.ok(result.findings.some((f) => f.ruleId === 'dependencies/lockfile-missing'));
    assert.ok(result.findings.some((f) => f.ruleId === 'dependencies/unpinned-version' && f.message.includes('a in dependencies')));
  } finally {
    cleanup(dir);
  }
});

test('history scan finds secrets in earlier commits', async () => {
  const token = fakeGithubToken();
  const dir = makeProject({ 'app.js': 'console.log("app");\n' });
  try {
    initGitRepo(dir);
    fs.writeFileSync(path.join(dir, 'leak.js'), 'const k = "' + token + '";\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'add leak']);
    git(dir, ['rm', '-q', 'leak.js']);
    git(dir, ['commit', '-q', '-m', 'remove leak']);
    const result = await scanProject({ target: dir, config: config({ history: true, scanners: { ...defaultConfig().scanners, documentation: false, gitignore: false, dependencies: false } }), version: '1.0.0' });
    const historyHit = result.findings.find((f) => f.scanner === 'git' && f.ruleId === 'secrets/github-token');
    assert.ok(historyHit, 'expected secret in history');
    assert.equal(JSON.stringify(historyHit).includes(token.slice(4)), false);
  } finally {
    cleanup(dir);
  }
});

test('scan handles Windows-style absolute paths and reports posix relative paths', async () => {
  const dir = makeProject({ 'src/deep/nested/a.js': 'export {};\n' });
  try {
    const result = await scanProject({ target: dir, config: config({ scanners: { ...defaultConfig().scanners, documentation: false, gitignore: false, git: false, dependencies: false } }), version: '1.0.0' });
    assert.equal(result.target.path.toLowerCase(), fs.realpathSync.native(dir).toLowerCase());
    assert.ok(result.summary.filesDiscovered >= 1);
    assert.equal(result.summary.skipped.some((entry) => entry.path.includes('\\')), false);
  } finally {
    cleanup(dir);
  }
});
