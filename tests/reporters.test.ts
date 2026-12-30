import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTerminal } from '../src/reporters/terminal.js';
import { renderJson } from '../src/reporters/json.js';
import { renderHtml } from '../src/reporters/html.js';
import { buildSarif, renderSarif } from '../src/reporters/sarif.js';
import type { ScanResult } from '../src/core/types.js';

function sampleResult(): ScanResult {
  return {
    schemaVersion: '1.0',
    tool: { name: 'repoready', version: '1.0.0' },
    target: { path: 'C:\\work\\proj', name: 'proj' },
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    durationMs: 1000,
    options: { format: 'terminal', failOn: 'high', minSeverity: 'info', history: false, largeFileThreshold: 10000000, maxFileSize: 1000000 },
    verdict: 'blocked',
    thresholdReached: true,
    summary: { totalFindings: 2, bySeverity: { info: 0, low: 0, medium: 0, high: 1, critical: 1 }, filesDiscovered: 5, filesAnalyzed: 4, bytesAnalyzed: 1000, ignoredCount: 1, skippedCount: 0, skipped: [] },
    scanners: [{ name: 'secrets', status: 'completed', findings: 1, durationMs: 10 }, { name: 'git', status: 'skipped', findings: 0, durationMs: 0, note: 'disabled in configuration' }],
    findings: [
      {
        ruleId: 'secrets/github-token',
        scanner: 'secrets',
        severity: 'critical',
        title: 'GitHub access token',
        message: 'Possible github access token found (ghp_••••••••).',
        file: '<img src=x onerror=alert(1)>.ts',
        line: 7,
        advice: 'Revoke the token.',
        metadata: { redacted: 'ghp_••••••••' }
      },
      {
        ruleId: 'sensitive-files/env-file',
        scanner: 'sensitive-files',
        severity: 'high',
        title: 'Environment file',
        message: 'Environment file is tracked by git and would be published.',
        file: '.env',
        advice: 'Remove it and rotate credentials.'
      }
    ]
  };
}

test('terminal report shows verdict, findings and summary', () => {
  const out = renderTerminal(sampleResult(), { color: false });
  assert.ok(out.includes('RepoReady v1.0.0'));
  assert.ok(out.includes('CRITICAL'));
  assert.ok(out.includes('secrets/github-token'));
  assert.ok(out.includes('BLOCKED'));
  assert.ok(out.includes('reached'));
  assert.equal(out.includes('\u001b['), false);
});

test('terminal report honors color option', () => {
  const out = renderTerminal(sampleResult(), { color: true });
  assert.ok(out.includes('\u001b['));
});

test('JSON report is stable and parseable', () => {
  const parsed = JSON.parse(renderJson(sampleResult()));
  assert.equal(parsed.schemaVersion, '1.0');
  assert.equal(parsed.tool.name, 'repoready');
  assert.equal(parsed.verdict, 'blocked');
  assert.equal(parsed.findings.length, 2);
  assert.equal(parsed.findings[0].ruleId, 'secrets/github-token');
  assert.equal(parsed.summary.bySeverity.critical, 1);
  assert.equal(parsed.thresholdReached, true);
});

test('HTML report escapes untrusted content and loads no remote assets', () => {
  const html = renderHtml(sampleResult());
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.equal(html.includes('<img src=x'), false);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;.ts'));
  assert.equal(/<script/i.test(html), false);
  assert.equal(/https?:\/\//.test(html.replace(/Content-Security-Policy[^>]*>/, '')), false);
  assert.ok(html.includes('Content-Security-Policy'));
  assert.ok(html.includes('BLOCKED'));
});

test('SARIF report matches the 2.1.0 structure', () => {
  const log = buildSarif(sampleResult());
  assert.equal(log.version, '2.1.0');
  assert.ok(log.$schema.includes('sarif'));
  assert.equal(log.runs.length, 1);
  const run = log.runs[0];
  assert.ok(run);
  assert.equal(run.tool.driver.name, 'RepoReady');
  assert.equal(run.tool.driver.version, '1.0.0');
  assert.equal(run.results.length, 2);
  assert.equal(run.results[0]?.ruleId, 'secrets/github-token');
  assert.equal(run.results[0]?.level, 'error');
  assert.equal(run.results[0]?.locations?.[0]?.physicalLocation.artifactLocation.uri, '<img src=x onerror=alert(1)>.ts');
  assert.equal(run.results[0]?.locations?.[0]?.physicalLocation.region?.startLine, 7);
  assert.ok(run.tool.driver.rules.some((rule) => rule.id === 'sensitive-files/env-file'));
  const text = renderSarif(sampleResult());
  assert.deepEqual(JSON.parse(text), log);
});
