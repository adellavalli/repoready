import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { walkProject } from '../src/core/walk.js';
import { isWithinRoot, looksBinary, toPosixPath, toRelativePosix } from '../src/utils/paths.js';
import { cleanup, makeProject } from './helpers.js';

test('walk skips dependency and build folders by default', async () => {
  const dir = makeProject({
    'src/index.ts': 'export const a = 1;\n',
    'node_modules/pkg/index.js': 'module.exports = 1;\n',
    'dist/cli.js': 'console.log(1);\n',
    '.git/config': '[core]\n',
    'coverage/lcov.info': 'x\n',
    'docs/guide.md': '# Guide\n'
  });
  try {
    const result = await walkProject(dir);
    const paths = result.files.map((f) => f.relativePath).sort();
    assert.deepEqual(paths, ['docs/guide.md', 'src/index.ts']);
  } finally {
    cleanup(dir);
  }
});

test('walk applies configured ignore patterns and counts them', async () => {
  const dir = makeProject({
    'src/app.ts': 'x\n',
    'src/app.test.ts': 'x\n',
    'generated/big.json': '{}'
  });
  try {
    const result = await walkProject(dir, { ignorePatterns: ['*.test.ts', 'generated/'] });
    assert.deepEqual(result.files.map((f) => f.relativePath), ['src/app.ts']);
    assert.equal(result.ignoredCount, 2);
  } finally {
    cleanup(dir);
  }
});

test('walk does not follow symlinks', async (t) => {
  const outside = makeProject({ 'secret.txt': 'outside\n' });
  const dir = makeProject({ 'inside.txt': 'inside\n' });
  try {
    try {
      fs.symlinkSync(outside, path.join(dir, 'link'), 'junction');
    } catch {
      t.skip('symlinks are not available on this platform');
      return;
    }
    const result = await walkProject(dir);
    assert.deepEqual(result.files.map((f) => f.relativePath), ['inside.txt']);
    assert.ok(result.skipped.some((entry) => entry.path === 'link' && entry.reason === 'symlink'));
  } finally {
    cleanup(dir);
    cleanup(outside);
  }
});

test('path helpers normalize separators and block traversal on every platform', () => {
  assert.equal(toPosixPath('src\\config\\app.ts'), 'src/config/app.ts');
  assert.equal(toPosixPath(path.join('src', 'config', 'app.ts')), 'src/config/app.ts');
  assert.equal(toRelativePosix(path.resolve('proj'), path.resolve('proj', 'src', 'a.ts')), 'src/a.ts');
  assert.equal(isWithinRoot('/tmp/proj', '/tmp/proj/src/a.ts'), true);
  assert.equal(isWithinRoot('/tmp/proj', '/tmp/proj/../other/a.ts'), false);
  assert.equal(isWithinRoot('/tmp/proj', '/tmp/proj'), true);
  if (process.platform === 'win32') {
    assert.equal(toPosixPath('src' + String.fromCharCode(92) + 'config' + String.fromCharCode(92) + 'app.ts'), 'src/config/app.ts');
    assert.equal(toRelativePosix('C:\\proj', 'C:\\proj\\src\\a.ts'), 'src/a.ts');
  }
});

test('binary detection finds null bytes', () => {
  assert.equal(looksBinary(Buffer.from([0x50, 0x4b, 0x00, 0x01])), true);
  assert.equal(looksBinary(Buffer.from('plain text', 'utf8')), false);
});
