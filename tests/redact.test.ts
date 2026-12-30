import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSecret, redactForDisplay } from '../src/utils/redact.js';
import { escapeHtml } from '../src/utils/html.js';
import { parseByteSize, formatBytes } from '../src/utils/bytes.js';
import { isSeverity, meetsSeverity, maxSeverity } from '../src/utils/severity.js';
import { fakeGithubToken } from './helpers.js';

test('redaction never keeps the secret body', () => {
  const token = fakeGithubToken();
  const masked = redactSecret(token);
  assert.equal(masked, 'ghp_••••••••');
  assert.equal(masked.includes(token.slice(4)), false);
});

test('redaction handles values without a known prefix', () => {
  const value = 'super-secret-value-12345';
  const masked = redactSecret(value);
  assert.equal(masked.includes('secret'), false);
  assert.ok(masked.includes('•'));
});

test('display redaction keeps only the edges', () => {
  const masked = redactForDisplay('abcdefghijklmnop', 2);
  assert.equal(masked, 'ab•••op');
  assert.equal(redactForDisplay('short'), '•••••');
});

test('HTML escaping neutralizes script and attribute injection', () => {
  const evil = '<script>alert("x")</script> & \'quoted\' \`tick\`';
  const escaped = escapeHtml(evil);
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quoted&#39; &#96;tick&#96;');
});

test('byte size parsing and formatting', () => {
  assert.equal(parseByteSize(1024), 1024);
  assert.equal(parseByteSize('10MB'), 10_000_000);
  assert.equal(parseByteSize('1.5 KB'), 1500);
  assert.throws(() => parseByteSize('12 parsecs'));
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.00 KB');
  assert.equal(formatBytes(15 * 1024 * 1024), '15.0 MB');
});

test('severity helpers order severities correctly', () => {
  assert.equal(isSeverity('high'), true);
  assert.equal(isSeverity('HIGH'), false);
  assert.equal(meetsSeverity('critical', 'high'), true);
  assert.equal(meetsSeverity('low', 'high'), false);
  assert.equal(maxSeverity([{ severity: 'low' }, { severity: 'high' }, { severity: 'info' }]), 'high');
});
