import fs from 'node:fs/promises';
import path from 'node:path';
import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';

const MAX_README_BYTES = 512 * 1024;

interface SectionCheck {
  key: string;
  label: string;
  severity: 'medium' | 'low' | 'info';
  advice: string;
  test: (text: string) => boolean;
}

const SECTION_CHECKS: SectionCheck[] = [
  {
    key: 'description',
    label: 'project description',
    severity: 'medium',
    advice: 'Add a short paragraph near the top explaining what the project does and who it is for.',
    test: (text) => {
      const stripped = text
        .split(/\r?\n/)
        .filter((line) => !/^\s*#/.test(line))
        .filter((line) => !/^\s*\[!\[/.test(line))
        .filter((line) => !/^\s*!\[/.test(line))
        .filter((line) => !/^\s*</.test(line))
        .join('\n');
      const paragraphs = stripped.split(/\n\s*\n/).map((p) => p.trim());
      return paragraphs.some((p) => p.length >= 40 && !p.startsWith('\u0060\u0060\u0060'));
    }
  },
  {
    key: 'install',
    label: 'installation instructions',
    severity: 'medium',
    advice: 'Add an Installation section with the exact commands needed to install the project.',
    test: (text) => /^#{1,6}\s*.*(?:install|getting started|setup)/im.test(text) || /\b(?:npm (?:i|install)|yarn add|pnpm add|pip install|cargo install|go install)\b/.test(text)
  },
  {
    key: 'usage',
    label: 'usage instructions',
    severity: 'medium',
    advice: 'Add a Usage section with at least one concrete example command or code snippet.',
    test: (text) => /^#{1,6}\s*.*(?:usage|quick ?start|example|getting started)/im.test(text) || text.includes('\u0060\u0060\u0060')
  },
  {
    key: 'requirements',
    label: 'requirements or prerequisites',
    severity: 'low',
    advice: 'State the runtime version and prerequisites (for example Node.js 20 or newer).',
    test: (text) => /(?:prerequisites|requirements|requires|node(?:\.js)?\s*(?:>=|\d)|python\s*\d|minimum node)/i.test(text)
  },
  {
    key: 'configuration',
    label: 'configuration section',
    severity: 'low',
    advice: 'Document configuration options or state that none are required.',
    test: (text) => /^#{1,6}\s*.*(?:config|options|settings|environment)/im.test(text) || /(?:configuration|environment variables)/i.test(text)
  },
  {
    key: 'license',
    label: 'license status',
    severity: 'low',
    advice: 'State the license status explicitly (for example "No license has been chosen yet; all rights reserved") so users know what is permitted.',
    test: (text) => /licen[cs]e/i.test(text)
  }
];

export function analyzeReadme(text: string): { missing: SectionCheck[] } {
  const missing: SectionCheck[] = [];
  for (const check of SECTION_CHECKS) {
    if (!check.test(text)) missing.push(check);
  }
  return { missing };
}

export async function runDocumentationScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const findings: Finding[] = [];
  const rootFiles = ctx.walk.files.filter((file) => !file.relativePath.includes('/'));
  const readme = rootFiles.find((file) => /^readme(?:\.[a-z0-9]+)?$/i.test(file.relativePath));
  if (!readme) {
    findings.push({
      ruleId: 'documentation/readme-missing',
      scanner: 'documentation',
      severity: 'high',
      title: 'README file missing',
      message: 'No README file was found at the project root.',
      advice: 'Add a README.md covering description, installation, usage, requirements, configuration and license status.',
      metadata: { exists: false }
    });
  } else {
    let text: string | null = null;
    try {
      const handle = await fs.open(readme.absolutePath, 'r');
      try {
        const buffer = Buffer.alloc(Math.min(readme.size, MAX_README_BYTES));
        await handle.read(buffer, 0, buffer.length, 0);
        text = buffer.toString('utf8');
      } finally {
        await handle.close();
      }
    } catch {
      text = null;
    }
    if (text === null) {
      findings.push({
        ruleId: 'documentation/readme-unreadable',
        scanner: 'documentation',
        severity: 'low',
        title: 'README could not be read',
        message: 'A README file exists but could not be read for analysis.',
        file: readme.relativePath,
        advice: 'Check file permissions and re-run the scan.'
      });
    } else {
      const { missing } = analyzeReadme(text);
      for (const check of missing) {
        findings.push({
          ruleId: 'documentation/missing-' + check.key,
          scanner: 'documentation',
          severity: check.severity,
          title: 'README is missing a ' + check.label,
          message: readme.relativePath + ' does not include a recognizable ' + check.label + '.',
          file: readme.relativePath,
          advice: check.advice,
          metadata: { section: check.key }
        });
      }
    }
  }

  const packageJsonPath = path.join(ctx.root, 'package.json');
  let packageText: string | null = null;
  try {
    packageText = await fs.readFile(packageJsonPath, 'utf8');
  } catch {
    packageText = null;
  }
  if (packageText !== null) {
    try {
      const manifest = JSON.parse(packageText) as Record<string, unknown>;
      if (typeof manifest.description !== 'string' || manifest.description.trim() === '') {
        findings.push({
          ruleId: 'documentation/manifest-description-missing',
          scanner: 'documentation',
          severity: 'medium',
          title: 'package.json has no description',
          message: 'The package manifest does not describe the project.',
          file: 'package.json',
          advice: 'Add a concise, accurate "description" field to package.json.'
        });
      }
      if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string') {
        findings.push({
          ruleId: 'documentation/manifest-incomplete',
          scanner: 'documentation',
          severity: 'low',
          title: 'package.json is missing name or version',
          message: 'A publishable package should declare both "name" and "version".',
          file: 'package.json',
          advice: 'Add "name" and "version" fields to package.json.'
        });
      }
      if (typeof manifest.license !== 'string' || manifest.license.trim() === '') {
        findings.push({
          ruleId: 'documentation/manifest-license-field',
          scanner: 'documentation',
          severity: 'info',
          title: 'package.json has no license field',
          message: 'No "license" field is set in package.json. Choose a license deliberately, or state that none is granted.',
          file: 'package.json',
          advice: 'Set "license" to your chosen SPDX identifier (or "UNLICENSED" if you do not grant rights).'
        });
      }
    } catch {
      findings.push({
        ruleId: 'documentation/manifest-invalid',
        scanner: 'documentation',
        severity: 'medium',
        title: 'package.json is not valid JSON',
        message: 'The package manifest could not be parsed.',
        file: 'package.json',
        advice: 'Fix the JSON syntax so tools and users can read the manifest.'
      });
    }
  }

  return { findings, note: readme ? 'readme: ' + readme.relativePath : 'readme: none' };
}
