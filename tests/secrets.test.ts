import test from 'node:test';
import assert from 'node:assert/strict';
import { scanContentForSecrets } from '../src/scanners/secrets.js';
import { detectSecretsInLine } from '../src/scanners/secret-detectors.js';
import { fakeAwsKeyId, fakeGithubToken, fakePrivateKeyHeader } from './helpers.js';

test('detects a GitHub token and redacts the value', () => {
  const token = fakeGithubToken();
  const content = 'const token = "' + token + '";\n';
  const { findings } = scanContentForSecrets('src/config.ts', content);
  const hit = findings.find((f) => f.ruleId === 'secrets/github-token');
  assert.ok(hit, 'expected github token finding');
  assert.equal(hit.severity, 'critical');
  assert.equal(hit.file, 'src/config.ts');
  assert.equal(hit.line, 1);
  assert.equal(hit.message.includes(token), false);
  assert.equal(JSON.stringify(hit).includes(token.slice(4)), false);
});

test('detects AWS access key IDs', () => {
  const key = fakeAwsKeyId();
  const { findings } = scanContentForSecrets('deploy.sh', 'export AWS_ACCESS_KEY_ID=' + key + '\n');
  assert.ok(findings.some((f) => f.ruleId === 'secrets/aws-access-key-id'));
});

test('detects private key blocks', () => {
  const header = fakePrivateKeyHeader();
  const { findings } = scanContentForSecrets('key.txt', header + '\nMIIBOgIBAAJBAK...\n');
  const hit = findings.find((f) => f.ruleId === 'secrets/private-key-block');
  assert.ok(hit);
  assert.equal(JSON.stringify(hit).includes('PRIVATE KEY'), false);
});

test('detects database URLs with credentials', () => {
  const url = 'postgres://' + 'admin:hunter2pass@db.example.com:5432/app';
  const { findings } = scanContentForSecrets('settings.py', 'DATABASE_URL = "' + url + '"\n');
  const hit = findings.find((f) => f.ruleId === 'secrets/database-url');
  assert.ok(hit);
  assert.equal(JSON.stringify(hit).includes('hunter2pass'), false);
});

test('detects generic password assignments but not placeholders or variable lookups', () => {
  const real = scanContentForSecrets('app.env', 'DB_PASSWORD=' + 'Str0ng!Passw0rd' + '\n').findings;
  assert.ok(real.some((f) => f.ruleId === 'secrets/generic-secret-assignment'));

  const placeholders = [
    'password = process.env.DB_PASSWORD',
    'password: "your_password_here"',
    'password: "$' + '{DB_PASSWORD}"',
    'secret_key = "<redacted>"',
    'api_key: req.body.apiKey',
    'password = changeme',
    'token = authentication'
  ];
  for (const line of placeholders) {
    const hits = detectSecretsInLine(line);
    assert.equal(hits.some((h) => h.ruleId === 'secrets/generic-secret-assignment'), false, 'unexpected hit for: ' + line);
  }
});

test('inline ignore comments suppress findings', () => {
  const token = fakeGithubToken();
  const ignored = scanContentForSecrets('a.ts', 'const t = "' + token + '"; // repoready:ignore\n').findings;
  assert.equal(ignored.some((f) => f.ruleId === 'secrets/github-token'), false);

  const nextLine = scanContentForSecrets('a.ts', '// repoready:ignore-next-line secrets/github-token\nconst t = "' + token + '";\n').findings;
  assert.equal(nextLine.some((f) => f.ruleId === 'secrets/github-token'), false);

  const specific = scanContentForSecrets('a.ts', 'const t = "' + token + '"; // repoready:ignore secrets/aws-access-key-id\n').findings;
  assert.equal(specific.some((f) => f.ruleId === 'secrets/github-token'), true);
});

test('detects additional providers', () => {
  const stripe = 'sk_live_' + 'x'.repeat(24);
  assert.ok(detectSecretsInLine('key = "' + stripe + '"').some((m) => m.ruleId === 'secrets/stripe-key'));
  const slack = 'xoxb-' + '123456789012-abcdefghijklmnop';
  assert.ok(detectSecretsInLine('SLACK=' + slack).some((m) => m.ruleId === 'secrets/slack-token'));
  const google = 'AIza' + 'SyA'.repeat(10) + '12345';
  assert.ok(detectSecretsInLine(google).some((m) => m.ruleId === 'secrets/google-api-key'));
  const npmrc = '//registry.npmjs.org/:_authToken=npm_' + 'a1b2c3d4e5'.repeat(4).slice(0, 36);
  assert.ok(detectSecretsInLine(npmrc).some((m) => m.ruleId === 'secrets/npmrc-auth-token'));
});

test('CRLF line endings keep accurate line numbers', () => {
  const token = fakeGithubToken();
  const content = 'line one\r\nline two\r\nconst t = "' + token + '"\r\n';
  const { findings } = scanContentForSecrets('win.ts', content);
  assert.equal(findings.find((f) => f.ruleId === 'secrets/github-token')?.line, 3);
});
