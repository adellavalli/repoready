import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, makeProject } from './helpers.js';

const cliPath = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));

function runCli(args: string[], cwd?: string) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
}

const README = [
  '# Sample',
  '',
  'Sample project used by the CLI integration tests to verify behavior.',
  '',
  '## Requirements',
  '',
  'Node.js 20 or newer.',
  '',
  '## Installation',
  '',
  'Run npm install sample.',
  '',
  '## Usage',
  '',
  'Run the tool.',
  '',
  '\u0060\u0060\u0060',
  'sample run',
  '\u0060\u0060\u0060',
  '',
  '## Configuration',
  '',
  'None.',
  '',
  '## License',
  '',
  'No license chosen.',
  ''
].join('\n');

const GITIGNORE = 'node_modules/\n.env\n.env.*\n!.env.example\ndist/\nbuild/\ncoverage/\n*.log\n.idea/\n.vscode/\n.DS_Store\nThumbs.db\n*.tmp\n*.bak\n*.swp\n*.pem\n*.key\n';

test('version and help commands exit 0', () => {
  const version = runCli(['version']);
  assert.equal(version.status, 0);
  assert.match(version.stdout, /^repoready \d+\.\d+\.\d+/);
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.ok(help.stdout.includes('Usage:'));
  const rules = runCli(['rules']);
  assert.equal(rules.status, 0);
  assert.ok(rules.stdout.includes('secrets/github-token'));
});

test('scan of a clean project exits 0', () => {
  const dir = makeProject({
    'README.md': README,
    '.gitignore': GITIGNORE,
    'package.json': JSON.stringify({ name: 'sample', version: '1.0.0', description: 'sample', license: 'UNLICENSED', dependencies: { x: '^1.0.0' } }),
    'package-lock.json': '{}',
    'src/app.js': 'export const value = 1;\n'
  });
  try {
    const result = runCli(['scan', dir, '--fail-on', 'high', '--no-color']);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.ok(result.stdout.includes('Verdict:'));
  } finally {
    cleanup(dir);
  }
});

test('scan exits 1 when the fail threshold is reached and 0 with fail-on never', () => {
  const dir = makeProject({ 'README.md': README, '.gitignore': GITIGNORE, '.env': 'PLAIN=value\n' });
  try {
    const failing = runCli(['scan', dir, '--no-color']);
    assert.equal(failing.status, 1);
    const passing = runCli(['scan', dir, '--fail-on', 'never', '--no-color']);
    assert.equal(passing.status, 0);
    const filtered = runCli(['scan', dir, '--min-severity', 'critical', '--no-color']);
    assert.equal(filtered.status, 0);
  } finally {
    cleanup(dir);
  }
});

test('invalid arguments, missing targets and bad config exit 2', () => {
  const badFlag = runCli(['scan', '.', '--nope']);
  assert.equal(badFlag.status, 2);
  assert.ok(badFlag.stderr.includes('unknown option'));
  const badFormat = runCli(['scan', '.', '--format', 'pdf']);
  assert.equal(badFormat.status, 2);
  const missing = runCli(['scan', path.join(process.cwd(), 'definitely-not-here-xyz')]);
  assert.equal(missing.status, 2);
  const dir = makeProject({ 'repoready.config.json': '{"failOn":"sometimes"}' });
  try {
    const badConfig = runCli(['scan', dir]);
    assert.equal(badConfig.status, 2);
    assert.ok(badConfig.stderr.toLowerCase().includes('config') || badConfig.stderr.includes('failOn'));
  } finally {
    cleanup(dir);
  }
});

test('writes reports for json, sarif and html formats', () => {
  const dir = makeProject({ 'README.md': README, '.gitignore': GITIGNORE, 'src/app.js': 'export {};\n' });
  try {
    const jsonOut = path.join(dir, 'out', 'report.json');
    const jsonRun = runCli(['scan', dir, '--format', 'json', '--output', jsonOut, '--fail-on', 'never']);
    assert.equal(jsonRun.status, 0, jsonRun.stderr);
    const report = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
    assert.equal(report.schemaVersion, '1.0');
    assert.equal(report.tool.name, 'repoready');

    const sarifOut = path.join(dir, 'out', 'report.sarif');
    const sarifRun = runCli(['scan', dir, '--format', 'sarif', '--output', sarifOut, '--fail-on', 'never']);
    assert.equal(sarifRun.status, 0, sarifRun.stderr);
    const sarif = JSON.parse(fs.readFileSync(sarifOut, 'utf8'));
    assert.equal(sarif.version, '2.1.0');

    const htmlOut = path.join(dir, 'out', 'report.html');
    const htmlRun = runCli(['scan', dir, '--format', 'html', '--output', htmlOut, '--fail-on', 'never']);
    assert.equal(htmlRun.status, 0, htmlRun.stderr);
    assert.ok(fs.readFileSync(htmlOut, 'utf8').includes('<!DOCTYPE html>'));
  } finally {
    cleanup(dir);
  }
});

test('init creates a config, refuses to overwrite without force, and can write a starter .gitignore', () => {
  const dir = makeProject({ 'src/a.js': 'export {};\n' });
  try {
    const printed = runCli(['init', dir, '--print']);
    assert.equal(printed.status, 0);
    assert.equal(JSON.parse(printed.stdout).failOn, 'high');
    const created = runCli(['init', dir, '--write-gitignore']);
    assert.equal(created.status, 0, created.stderr);
    assert.ok(fs.existsSync(path.join(dir, 'repoready.config.json')));
    assert.ok(fs.existsSync(path.join(dir, '.gitignore')));
    const again = runCli(['init', dir]);
    assert.equal(again.status, 2);
    const forced = runCli(['init', dir, '--force']);
    assert.equal(forced.status, 0);
  } finally {
    cleanup(dir);
  }
});
