#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, ArgError } from './cli/args.js';
import { CONFIG_FILE_NAME, ConfigError, RECOMMENDED_CONFIG, loadConfig } from './core/config.js';
import { ScanFailure, readVersion, scanProject } from './core/scan.js';
import { GITIGNORE_TEMPLATE } from './scanners/gitignore.js';
import { renderTerminal } from './reporters/terminal.js';
import { renderJson } from './reporters/json.js';
import { renderHtml } from './reporters/html.js';
import { renderSarif } from './reporters/sarif.js';
import type { OutputFormat, ScanResult } from './core/types.js';
import { parseByteSize } from './utils/bytes.js';
import { DETECTOR_RULE_IDS } from './scanners/secret-detectors.js';

export const HELP_TEXT = [
  'RepoReady — audit your project before you publish it.',
  '',
  'Usage:',
  '  repoready scan [path] [options]     Run a local pre-publication audit (default command)',
  '  repoready init [path] [options]     Create a starter repoready.config.json (and optionally .gitignore)',
  '  repoready rules                     List all built-in detection rules',
  '  repoready version                   Print the version',
  '  repoready --help                    Show this help',
  '',
  'Scan options:',
  '  --format <terminal|json|html|sarif>  Report format (default: terminal)',
  '  --output <file>                      Write the report to a file instead of stdout',
  '  --fail-on <severity|never>           Exit 1 when a finding at or above this severity exists (default: high)',
  '  --min-severity <severity>            Only report findings at or above this severity (default: info)',
  '  --max-file-size <size>               Files larger than this are not content-scanned (default: 1MB)',
  '  --large-file-threshold <size>        Size that triggers a large-file finding (default: 10MB)',
  '  --ignore <glob>                      Extra ignore pattern (repeatable)',
  '  --history                            Also scan recent git history for secrets',
  '  --config <file>                      Use a specific config file',
  '  --no-color                           Disable ANSI colors',
  '  --quiet                              Reduce progress output',
  '',
  'Init options:',
  '  --print                              Print the starter config without writing files',
  '  --force                              Overwrite an existing config file',
  '  --write-gitignore                    Create .gitignore from the safe starter template if missing',
  '',
  'Severities: info, low, medium, high, critical',
  'Sizes accept plain bytes or suffixes such as 512KB, 10MB, 2GB.',
  '',
  'Exit codes: 0 = clean at threshold, 1 = findings at or above threshold, 2 = invalid input or scan failure.',
  'RepoReady is local-first: it never uploads project files and never modifies the scanned project.'
].join('\n');

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  isTTY: boolean;
  env: NodeJS.ProcessEnv;
}

function defaultIo(): CliIo {
  return {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    isTTY: Boolean(process.stdout.isTTY),
    env: process.env
  };
}

function writeReport(result: ScanResult, format: OutputFormat): string {
  switch (format) {
    case 'json':
      return renderJson(result);
    case 'html':
      return renderHtml(result);
    case 'sarif':
      return renderSarif(result);
    default:
      return '';
  }
}

function runInit(target: string, parsed: ReturnType<typeof parseArgs>, io: CliIo): number {
  const root = path.resolve(target);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    io.stderr('Error: target directory does not exist: ' + root + '\n');
    return 2;
  }
  const configPath = path.join(root, CONFIG_FILE_NAME);
  const configText = JSON.stringify(RECOMMENDED_CONFIG, null, 2) + '\n';
  if (parsed.print) {
    io.stdout(configText);
    return 0;
  }
  if (fs.existsSync(configPath) && !parsed.force) {
    io.stderr('Error: ' + CONFIG_FILE_NAME + ' already exists in ' + root + ' (use --force to overwrite)\n');
    return 2;
  }
  if (parsed.force || !fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, configText, 'utf8');
    io.stdout('Created ' + path.join(root, CONFIG_FILE_NAME) + '\n');
  }
  if (parsed.writeGitignore) {
    const gitignorePath = path.join(root, '.gitignore');
    if (fs.existsSync(gitignorePath) && !parsed.force) {
      io.stdout('.gitignore already exists; left untouched (use --force to replace it with the starter template)\n');
    } else {
      fs.writeFileSync(gitignorePath, GITIGNORE_TEMPLATE.join('\n') + '\n', 'utf8');
      io.stdout('Wrote starter .gitignore (' + path.join(root, '.gitignore') + ')\n');
    }
  }
  return 0;
}

export async function run(argv: readonly string[], io: CliIo = defaultIo()): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    if (error instanceof ArgError) {
      io.stderr('Error: ' + error.message + '\n');
      return 2;
    }
    throw error;
  }

  if (parsed.command === 'help') {
    io.stdout(HELP_TEXT + '\n');
    return 0;
  }
  if (parsed.command === 'version') {
    io.stdout('repoready ' + readVersion() + '\n');
    return 0;
  }
  if (parsed.command === 'rules') {
    io.stdout(DETECTOR_RULE_IDS.join('\n') + '\n');
    return 0;
  }
  if (parsed.command === 'init') {
    return runInit(parsed.target, parsed, io);
  }

  const targetRoot = path.resolve(parsed.target);
  if (!fs.existsSync(targetRoot) || !fs.statSync(targetRoot).isDirectory()) {
    io.stderr('Error: target directory does not exist: ' + targetRoot + '\n');
    return 2;
  }

  let config;
  try {
    const loaded = loadConfig({ targetRoot, configPath: parsed.config });
    config = loaded.config;
  } catch (error) {
    io.stderr('Error: ' + (error instanceof ConfigError ? error.message : String(error)) + '\n');
    return 2;
  }

  if (parsed.minSeverity) config.minSeverity = parsed.minSeverity;
  if (parsed.failOn) config.failOn = parsed.failOn;
  if (parsed.history) config.history = true;
  if (parsed.ignore.length > 0) config.ignore = [...config.ignore, ...parsed.ignore];
  if (parsed.format) config.format = parsed.format;
  if (parsed.maxFileSize !== undefined) {
    try {
      config.maxFileSize = parseByteSize(parsed.maxFileSize, '--max-file-size');
    } catch (error) {
      io.stderr('Error: ' + (error as Error).message + '\n');
      return 2;
    }
  }
  if (parsed.largeFileThreshold !== undefined) {
    try {
      config.largeFileThreshold = parseByteSize(parsed.largeFileThreshold, '--large-file-threshold');
    } catch (error) {
      io.stderr('Error: ' + (error as Error).message + '\n');
      return 2;
    }
  }

  let result: ScanResult;
  try {
    if (config.format === 'terminal' && !parsed.output && !parsed.quiet && io.isTTY) {
      io.stderr('Scanning ' + targetRoot + ' ...\n');
    }
    result = await scanProject({ target: targetRoot, config });
  } catch (error) {
    if (error instanceof ScanFailure) {
      io.stderr('Error: ' + error.message + '\n');
      return 2;
    }
    io.stderr('Error: scan failed: ' + (error as Error).message + '\n');
    return 2;
  }

  const format = config.format;
  let rendered: string;
  if (format === 'terminal') {
    const envColor = io.env.NO_COLOR === undefined && io.env.FORCE_COLOR !== undefined;
    const useColor = parsed.color !== undefined ? parsed.color && io.env.NO_COLOR === undefined : (parsed.output !== undefined ? false : io.isTTY && io.env.NO_COLOR === undefined) || envColor;
    rendered = renderTerminal(result, { color: useColor, quiet: parsed.quiet ?? false });
  } else {
    rendered = writeReport(result, format);
  }

  if (parsed.output) {
    const outputPath = path.resolve(parsed.output);
    try {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, rendered, 'utf8');
    } catch (error) {
      io.stderr('Error: cannot write report to ' + outputPath + ': ' + (error as Error).message + '\n');
      return 2;
    }
    if (format === 'terminal') {
      io.stdout(rendered);
    } else {
      io.stdout('Report written to ' + outputPath + '\n');
    }
  } else {
    io.stdout(rendered);
  }

  return result.thresholdReached ? 1 : 0;
}

export async function main(argv: readonly string[]): Promise<number> {
  return run(argv);
}

const isDirectRun = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const self = fileURLToPath(import.meta.url);
    if (path.resolve(entry) === path.resolve(self)) return true;
    return fs.realpathSync(entry) === fs.realpathSync(self);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write('Error: ' + (error as Error).message + '\n');
      process.exitCode = 2;
    });
}
