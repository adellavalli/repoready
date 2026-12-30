import fs from 'node:fs/promises';
import path from 'node:path';
import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';

const LOCKFILES = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb'];

function findLineNumber(text: string, needle: string): number | undefined {
  const index = text.indexOf(needle);
  if (index === -1) return undefined;
  return text.slice(0, index).split(/\r?\n/).length;
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export async function runDependenciesScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const findings: Finding[] = [];
  const packagePath = path.join(ctx.root, 'package.json');
  let packageText: string | null = null;
  try {
    packageText = await fs.readFile(packagePath, 'utf8');
  } catch {
    packageText = null;
  }

  if (packageText !== null) {
    let manifest: Record<string, unknown> | null = null;
    try {
      manifest = JSON.parse(packageText) as Record<string, unknown>;
    } catch {
      manifest = null;
    }
    if (manifest === null) {
      findings.push({
        ruleId: 'dependencies/invalid-manifest',
        scanner: 'dependencies',
        severity: 'medium',
        title: 'package.json is not valid JSON',
        message: 'Dependency analysis was skipped because package.json could not be parsed.',
        file: 'package.json',
        advice: 'Fix the JSON syntax and re-run RepoReady.'
      });
    } else {
      const sections = ['dependencies', 'devDependencies', 'optionalDependencies'];
      const declared: { name: string; version: string; section: string }[] = [];
      for (const section of sections) {
        const value = manifest[section];
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          for (const [name, version] of Object.entries(value as Record<string, unknown>)) {
            if (typeof version === 'string') declared.push({ name, version, section });
          }
        }
      }
      if (declared.length > 0) {
        let hasLockfile = false;
        for (const lockfile of LOCKFILES) {
          if (await exists(path.join(ctx.root, lockfile))) {
            hasLockfile = true;
            break;
          }
        }
        if (!hasLockfile) {
          findings.push({
            ruleId: 'dependencies/lockfile-missing',
            scanner: 'dependencies',
            severity: 'medium',
            title: 'No dependency lockfile',
            message: 'package.json declares ' + declared.length + ' dependencies but no lockfile (' + LOCKFILES.join(', ') + ') was found.',
            file: 'package.json',
            advice: 'Commit the lockfile produced by your package manager so installs are reproducible.'
          });
        }
        for (const dep of declared) {
          if (dep.version === '*' || dep.version === 'latest' || dep.version.trim() === '' || /^>=\s*0/.test(dep.version)) {
            findings.push({
              ruleId: 'dependencies/unpinned-version',
              scanner: 'dependencies',
              severity: 'low',
              title: 'Unpinned dependency version',
              message: dep.name + ' in ' + dep.section + ' is pinned to "' + dep.version + '", which accepts any version.',
              file: 'package.json',
              line: findLineNumber(packageText, '"' + dep.name + '"'),
              advice: 'Pin a concrete version range (for example ^1.2.3) and keep the lockfile committed.'
            });
          }
        }
      }
    }
  }

  const requirementsPath = path.join(ctx.root, 'requirements.txt');
  let requirementsText: string | null = null;
  try {
    requirementsText = await fs.readFile(requirementsPath, 'utf8');
  } catch {
    requirementsText = null;
  }
  if (requirementsText !== null) {
    const lines = requirementsText.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = (lines[index] ?? '').trim();
      if (line === '' || line.startsWith('#') || line.startsWith('-')) continue;
      if (/[=<>!~]=/.test(line)) continue;
      findings.push({
        ruleId: 'dependencies/unpinned-python',
        scanner: 'dependencies',
        severity: 'low',
        title: 'Unpinned Python requirement',
        message: 'Requirement "' + line + '" does not specify a version.',
        file: 'requirements.txt',
        line: index + 1,
        advice: 'Pin the requirement (package==version) or use a lockfile such as pip-tools or uv.'
      });
    }
  }

  return { findings, note: packageText !== null ? 'checked package.json' : 'no package.json found' };
}
