import fs from 'node:fs/promises';
import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';
import { looksBinary } from '../utils/paths.js';
import { detectSecretsInLine, isIgnored, parseInlineIgnore, type InlineIgnore } from './secret-detectors.js';

const CONCURRENCY = 8;

interface FileScanOutcome {
  findings: Finding[];
  analyzed: boolean;
  bytes: number;
  skipReason?: 'binary' | 'too-large' | 'unreadable';
}

export function scanContentForSecrets(relativePath: string, content: string): { findings: Finding[]; lines: number; bytes: number } {
  const findings: Finding[] = [];
  const lines = content.split(/\r?\n/);
  let pendingNextLine: InlineIgnore | null | undefined;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const lineNumber = index + 1;
    let ignore: InlineIgnore | null = null;
    if (pendingNextLine !== undefined) {
      ignore = pendingNextLine;
      pendingNextLine = undefined;
    }
    const inline = parseInlineIgnore(line);
    if (inline) ignore = ignore ? mergeIgnore(ignore, inline) : inline;
    if (line.includes('repoready:ignore-next-line')) {
      const marker = /repoready:ignore-next-line(?:\s+([A-Za-z0-9/*_-]+(?:,[A-Za-z0-9/*_-]+)*))?/.exec(line);
      pendingNextLine = marker && marker[1]
        ? { all: false, ruleIds: new Set(marker[1].split(',').map((id) => id.trim())) }
        : { all: true, ruleIds: new Set() };
    }
    if (line.length > 4096 || line.trim() === '') continue;
    const matches = detectSecretsInLine(line);
    for (const match of matches) {
      if (isIgnored(ignore, match.ruleId)) continue;
      if (findings.some((f) => f.ruleId === match.ruleId && f.line === lineNumber)) continue;
      findings.push({
        ruleId: match.ruleId,
        scanner: 'secrets',
        severity: match.severity,
        title: match.title,
        message: `Possible ${match.title.toLowerCase()} found (${match.redacted}).`,
        file: relativePath,
        line: lineNumber,
        advice: match.advice,
        metadata: { redacted: match.redacted }
      });
    }
  }
  return { findings, lines: lines.length, bytes: Buffer.byteLength(content, 'utf8') };
}

function mergeIgnore(a: InlineIgnore, b: InlineIgnore): InlineIgnore {
  if (a.all || b.all) return { all: true, ruleIds: new Set() };
  return { all: false, ruleIds: new Set([...a.ruleIds, ...b.ruleIds]) };
}

function shouldScanFile(relativePath: string): boolean {
  return !/\.(?:png|jpe?g|gif|webp|ico|bmp|tiff|mp3|mp4|mov|avi|mkv|wav|ogg|woff2?|ttf|eot|otf|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|war|class|so|dll|dylib|exe|bin|dat|wasm|node|o|a|lib|db|sqlite3?|p12|pfx|jks|keystore|parquet|arrow)$/i.test(relativePath);
}

async function scanFile(absolutePath: string, relativePath: string, maxFileSize: number, size: number): Promise<FileScanOutcome> {
  if (size > maxFileSize) return { findings: [], analyzed: false, bytes: 0, skipReason: 'too-large' };
  if (!shouldScanFile(relativePath)) return { findings: [], analyzed: false, bytes: 0, skipReason: 'binary' };
  let buffer: Buffer;
  try {
    buffer = await fs.readFile(absolutePath);
  } catch {
    return { findings: [], analyzed: false, bytes: 0, skipReason: 'unreadable' };
  }
  if (looksBinary(buffer)) return { findings: [], analyzed: false, bytes: 0, skipReason: 'binary' };
  const content = buffer.toString('utf8');
  const result = scanContentForSecrets(relativePath, content);
  return { findings: result.findings, analyzed: true, bytes: buffer.length };
}

export async function runSecretsScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const files = ctx.walk.files;
  const findings: Finding[] = [];
  const skipped: { path: string; reason: 'binary' | 'too-large' | 'unreadable' }[] = [];
  let filesAnalyzed = 0;
  let bytesAnalyzed = 0;
  let cursor = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= files.length) return;
      const file = files[index];
      if (!file) continue;
      const outcome = await scanFile(file.absolutePath, file.relativePath, ctx.config.maxFileSize, file.size);
      if (outcome.analyzed) {
        filesAnalyzed += 1;
        bytesAnalyzed += outcome.bytes;
        findings.push(...outcome.findings);
      } else if (outcome.skipReason) {
        if (outcome.skipReason !== 'binary') skipped.push({ path: file.relativePath, reason: outcome.skipReason });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, files.length)) }, () => worker()));

  const note = `built-in detectors only; ${skipped.filter((s) => s.reason === 'too-large').length} file(s) skipped as larger than maxFileSize`;
  return { findings, skipped, filesAnalyzed, bytesAnalyzed, note };
}
