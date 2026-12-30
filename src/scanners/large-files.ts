import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';
import { formatBytes } from '../utils/bytes.js';

export async function runLargeFilesScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const findings: Finding[] = [];
  const threshold = ctx.config.largeFileThreshold;
  for (const file of ctx.walk.files) {
    if (file.size < threshold) continue;
    const tracked = ctx.trackedFiles.has(file.relativePath);
    const severity = tracked ? 'high' : 'medium';
    findings.push({
      ruleId: 'large-files/oversized-file',
      scanner: 'large-files',
      severity,
      title: 'Large file',
      message: `${file.relativePath} is ${formatBytes(file.size)} (${tracked ? 'tracked by git' : 'not tracked'}), above the ${formatBytes(threshold)} threshold.`,
      file: file.relativePath,
      advice: 'Remove large build artifacts or data files from the repository, or track them with Git LFS if they truly belong in the project.',
      metadata: { bytes: file.size, tracked, thresholdBytes: threshold }
    });
  }
  return { findings, note: `threshold ${formatBytes(threshold)}` };
}
