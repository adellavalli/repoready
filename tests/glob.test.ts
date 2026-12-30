import test from 'node:test';
import assert from 'node:assert/strict';
import { IgnoreMatcher, compileIgnoreRule } from '../src/utils/glob.js';

test('ignore matcher handles basename patterns at any depth', () => {
  const matcher = new IgnoreMatcher(['*.log', '.env']);
  assert.equal(matcher.matches('debug.log'), true);
  assert.equal(matcher.matches('logs/deep/debug.log'), true);
  assert.equal(matcher.matches('.env'), true);
  assert.equal(matcher.matches('config/.env'), true);
  assert.equal(matcher.matches('src/index.ts'), false);
});

test('directory patterns match the directory and its contents', () => {
  const matcher = new IgnoreMatcher(['dist/', 'node_modules/']);
  assert.equal(matcher.matches('dist', true), true);
  assert.equal(matcher.matches('dist/cli.js', false), true);
  assert.equal(matcher.matches('packages/app/dist/index.js', false), true);
  assert.equal(matcher.matches('node_modules/pkg/readme.md', false), true);
  assert.equal(matcher.matches('src/dist.ts', false), false);
});

test('anchored patterns only match from the root', () => {
  const matcher = new IgnoreMatcher(['/build']);
  assert.equal(matcher.matches('build', true), true);
  assert.equal(matcher.matches('build/output.js', false), true);
  assert.equal(matcher.matches('packages/build/output.js', false), false);
});

test('double star patterns match across directories', () => {
  const matcher = new IgnoreMatcher(['docs/**/*.tmp']);
  assert.equal(matcher.matches('docs/a.tmp'), true);
  assert.equal(matcher.matches('docs/a/b/c.tmp'), true);
  assert.equal(matcher.matches('other/a.tmp'), false);
});

test('negation rules re-include previously ignored files', () => {
  const matcher = new IgnoreMatcher(['.env.*', '!.env.example']);
  assert.equal(matcher.matches('.env.local'), true);
  assert.equal(matcher.matches('.env.example'), false);
});

test('comments and blank lines are ignored', () => {
  assert.equal(compileIgnoreRule('# comment'), null);
  assert.equal(compileIgnoreRule('   '), null);
});

test('parent traversal patterns are rejected', () => {
  assert.throws(() => compileIgnoreRule('../secret'), /must not contain/);
  assert.throws(() => compileIgnoreRule('a/../b'), /must not contain/);
});
