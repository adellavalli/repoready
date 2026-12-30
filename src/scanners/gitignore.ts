import fs from 'node:fs/promises';
import path from 'node:path';
import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';
import { IgnoreMatcher } from '../utils/glob.js';

export const GITIGNORE_TEMPLATE: string[] = [
  '# dependencies',
  'node_modules/',
  '',
  '# environment',
  '.env',
  '.env.*',
  '!.env.example',
  '',
  '# build output',
  'dist/',
  'build/',
  'coverage/',
  '',
  '# logs',
  '*.log',
  '',
  '# editor and OS',
  '.idea/',
  '.vscode/',
  '.DS_Store',
  'Thumbs.db',
  '',
  '# secrets and keys',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  '',
  '# local temp and backups',
  '*.tmp',
  '*.bak',
  '*.swp'
];

interface CoverageRule {
  key: string;
  label: string;
  samples: string[];
  isDirectory?: boolean;
  severity: 'medium' | 'low';
  suggested: string[];
}

const COVERAGE: CoverageRule[] = [
  { key: 'env', label: 'environment files', samples: ['.env', '.env.local'], severity: 'medium', suggested: ['.env', '.env.*', '!.env.example'] },
  { key: 'dependencies', label: 'dependency folders', samples: ['node_modules'], isDirectory: true, severity: 'low', suggested: ['node_modules/'] },
  { key: 'build', label: 'build output', samples: ['dist', 'build'], isDirectory: true, severity: 'low', suggested: ['dist/', 'build/'] },
  { key: 'coverage', label: 'coverage output', samples: ['coverage'], isDirectory: true, severity: 'low', suggested: ['coverage/'] },
  { key: 'logs', label: 'log files', samples: ['debug.log'], severity: 'low', suggested: ['*.log'] },
  { key: 'os', label: 'OS metadata', samples: ['.DS_Store', 'Thumbs.db'], severity: 'low', suggested: ['.DS_Store', 'Thumbs.db'] },
  { key: 'ide', label: 'IDE folders', samples: ['.idea', '.vscode'], isDirectory: true, severity: 'low', suggested: ['.idea/', '.vscode/'] },
  { key: 'temp', label: 'temp and backup files', samples: ['file.tmp', 'file.bak', 'file.swp'], severity: 'low', suggested: ['*.tmp', '*.bak', '*.swp'] },
  { key: 'keys', label: 'private keys', samples: ['private.key', 'server.pem'], severity: 'low', suggested: ['*.pem', '*.key'] }
];

export function missingGitignoreCategories(content: string): { rule: CoverageRule; samplesUncovered: string[] }[] {
  const matcher = new IgnoreMatcher(content.split(/\r?\n/));
  const missing: { rule: CoverageRule; samplesUncovered: string[] }[] = [];
  for (const rule of COVERAGE) {
    const uncovered = rule.samples.filter((sample) => !matcher.matches(sample, rule.isDirectory ?? false));
    if (uncovered.length === rule.samples.length) missing.push({ rule, samplesUncovered: uncovered });
  }
  return missing;
}

export async function runGitignoreScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const findings: Finding[] = [];
  const gitignorePath = path.join(ctx.root, '.gitignore');
  let exists = false;
  let content = '';
  try {
    content = await fs.readFile(gitignorePath, 'utf8');
    exists = true;
  } catch {
    exists = false;
  }
  if (!exists) {
    findings.push({
      ruleId: 'gitignore/missing',
      scanner: 'gitignore',
      severity: 'medium',
      title: 'No .gitignore file',
      message: 'The project has no .gitignore, so local secrets, dependencies and build output can be committed by accident.',
      advice: 'Create a .gitignore. Run "repoready init --write-gitignore" to add a safe starter file, then review it.',
      metadata: { suggestedLines: GITIGNORE_TEMPLATE.length }
    });
    return { findings, note: 'no .gitignore found' };
  }
  const missing = missingGitignoreCategories(content);
  for (const { rule } of missing) {
    findings.push({
      ruleId: `gitignore/missing-${rule.key}`,
      scanner: 'gitignore',
      severity: rule.severity,
      title: `.gitignore does not cover ${rule.label}`,
      message: `No .gitignore pattern matched ${rule.label} entries.`,
      file: '.gitignore',
      advice: `Add: ${rule.suggested.join(', ')}`,
      metadata: { category: rule.key }
    });
  }
  return { findings, note: `${missing.length} category(ies) uncovered` };
}
