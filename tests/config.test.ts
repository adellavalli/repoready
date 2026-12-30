import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ConfigError, loadConfig, parseConfigText, validateConfigObject } from '../src/core/config.js';
import { cleanup, makeTempDir } from './helpers.js';

test('default config is valid and complete', () => {
  const config = validateConfigObject({});
  assert.equal(config.failOn, 'high');
  assert.equal(config.minSeverity, 'info');
  assert.equal(config.largeFileThreshold, 10 * 1024 * 1024);
  assert.equal(config.scanners.secrets, true);
});

test('sizes accept string suffixes', () => {
  const config = validateConfigObject({ maxFileSize: '512KB', largeFileThreshold: '25MB' });
  assert.equal(config.maxFileSize, 512 * 1000);
  assert.equal(config.largeFileThreshold, 25 * 1000 * 1000);
});

test('unknown keys are rejected', () => {
  assert.throws(() => validateConfigObject({ scanrers: {} }), ConfigError);
});

test('invalid types and values are rejected with clear messages', () => {
  assert.throws(() => validateConfigObject({ failOn: 'severe' }), /failOn/);
  assert.throws(() => validateConfigObject({ minSeverity: 3 }), /minSeverity/);
  assert.throws(() => validateConfigObject({ ignore: 'dist' }), /ignore/);
  assert.throws(() => validateConfigObject({ scanners: { secrets: 'yes' } }), /scanners.secrets/);
  assert.throws(() => validateConfigObject({ scanners: { magic: true } }), /unknown scanner/);
  assert.throws(() => validateConfigObject({ format: 'pdf' }), /format/);
  assert.throws(() => validateConfigObject({ history: 'yes' }), /history/);
  assert.throws(() => validateConfigObject({ ignore: ['../outside'] }), /\.\./);
});

test('config text that is not JSON fails cleanly', () => {
  assert.throws(() => parseConfigText('{nope', 'repoready.config.json'), /not valid JSON/);
});

test('config values are data only and never executed', () => {
  const payload = JSON.stringify({ ignore: ['process.exit(1)', 'console.log(1)'] });
  const config = parseConfigText(payload, 'test');
  assert.deepEqual(config.ignore, ['process.exit(1)', 'console.log(1)']);
});

test('loadConfig discovers the file next to the target and supports explicit paths', () => {
  const dir = makeTempDir();
  try {
    fs.writeFileSync(path.join(dir, 'repoready.config.json'), JSON.stringify({ failOn: 'critical' }));
    const found = loadConfig({ targetRoot: dir });
    assert.equal(found.config.failOn, 'critical');
    assert.ok(found.configPath && found.configPath.endsWith('repoready.config.json'));
    const explicit = loadConfig({ targetRoot: dir, configPath: path.join(dir, 'repoready.config.json') });
    assert.equal(explicit.config.failOn, 'critical');
    assert.throws(() => loadConfig({ targetRoot: dir, configPath: path.join(dir, 'missing.json') }), /not found/);
  } finally {
    cleanup(dir);
  }
});
