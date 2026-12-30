import fs from 'node:fs';
import path from 'node:path';
import { parseByteSize } from '../utils/bytes.js';
import { isSeverity, type Severity } from '../utils/severity.js';
import { OUTPUT_FORMATS, SCANNER_NAMES, type OutputFormat, type ScannerName } from './types.js';

export const CONFIG_FILE_NAME = 'repoready.config.json';

export interface RepoReadyConfig {
  ignore: string[];
  disabledRules: string[];
  minSeverity: Severity;
  failOn: Severity | 'never';
  maxFileSize: number;
  largeFileThreshold: number;
  history: boolean;
  format: OutputFormat;
  scanners: Record<ScannerName, boolean>;
}

export interface ConfigLoadResult {
  config: RepoReadyConfig;
  configPath: string | null;
}

export function defaultConfig(): RepoReadyConfig {
  return {
    ignore: [],
    disabledRules: [],
    minSeverity: 'info',
    failOn: 'high',
    maxFileSize: 1024 * 1024,
    largeFileThreshold: 10 * 1024 * 1024,
    history: false,
    format: 'terminal',
    scanners: {
      git: true,
      secrets: true,
      'sensitive-files': true,
      'large-files': true,
      gitignore: true,
      documentation: true,
      dependencies: true
    }
  };
}

const KNOWN_KEYS = new Set<keyof RepoReadyConfig>([
  'ignore',
  'disabledRules',
  'minSeverity',
  'failOn',
  'maxFileSize',
  'largeFileThreshold',
  'history',
  'format',
  'scanners'
]);

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function expectStringArray(value: unknown, key: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new ConfigError(`"${key}" must be an array of strings`);
  }
  return value.map((item) => item as string);
}

function expectBoolean(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') throw new ConfigError(`"${key}" must be true or false`);
  return value;
}

export function validateConfigObject(raw: unknown): RepoReadyConfig {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('config must be a JSON object');
  }
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key as keyof RepoReadyConfig)) {
      throw new ConfigError(`unknown config key "${key}"`);
    }
  }
  const config = defaultConfig();

  if ('ignore' in input) {
    config.ignore = expectStringArray(input.ignore, 'ignore');
    for (const pattern of config.ignore) {
      if (pattern.includes('..')) throw new ConfigError(`ignore pattern must not contain "..": ${pattern}`);
      if (/[\0\r\n]/.test(pattern)) throw new ConfigError('ignore pattern contains a control character');
    }
  }
  if ('disabledRules' in input) {
    config.disabledRules = expectStringArray(input.disabledRules, 'disabledRules');
  }
  if ('minSeverity' in input) {
    if (!isSeverity(input.minSeverity)) throw new ConfigError(`"minSeverity" must be one of info, low, medium, high, critical`);
    config.minSeverity = input.minSeverity;
  }
  if ('failOn' in input) {
    if (input.failOn === 'never') config.failOn = 'never';
    else if (isSeverity(input.failOn)) config.failOn = input.failOn;
    else throw new ConfigError('"failOn" must be one of info, low, medium, high, critical, never');
  }
  if ('maxFileSize' in input) {
    try {
      config.maxFileSize = parseByteSize(input.maxFileSize as string | number, 'maxFileSize');
    } catch (error) {
      throw new ConfigError((error as Error).message);
    }
  }
  if ('largeFileThreshold' in input) {
    try {
      config.largeFileThreshold = parseByteSize(input.largeFileThreshold as string | number, 'largeFileThreshold');
    } catch (error) {
      throw new ConfigError((error as Error).message);
    }
  }
  if ('history' in input) {
    config.history = expectBoolean(input.history, 'history');
  }
  if ('format' in input) {
    if (typeof input.format !== 'string' || !(OUTPUT_FORMATS as readonly string[]).includes(input.format)) {
      throw new ConfigError('"format" must be one of terminal, json, html, sarif');
    }
    config.format = input.format as OutputFormat;
  }
  if ('scanners' in input) {
    const scanners = input.scanners;
    if (scanners === null || typeof scanners !== 'object' || Array.isArray(scanners)) {
      throw new ConfigError('"scanners" must be an object of scanner name to boolean');
    }
    for (const [name, value] of Object.entries(scanners as Record<string, unknown>)) {
      if (!(SCANNER_NAMES as readonly string[]).includes(name)) {
        throw new ConfigError(`unknown scanner "${name}" (expected one of ${SCANNER_NAMES.join(', ')})`);
      }
      config.scanners[name as ScannerName] = expectBoolean(value, `scanners.${name}`);
    }
  }
  return config;
}

export function parseConfigText(text: string, sourceLabel: string): RepoReadyConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`${sourceLabel} is not valid JSON: ${(error as Error).message}`);
  }
  try {
    return validateConfigObject(parsed);
  } catch (error) {
    throw new ConfigError(`${sourceLabel}: ${(error as Error).message}`);
  }
}

export function loadConfig(options: { targetRoot: string; configPath?: string }): ConfigLoadResult {
  let resolved: string;
  if (options.configPath) {
    resolved = path.resolve(options.configPath);
    if (!fs.existsSync(resolved)) throw new ConfigError(`config file not found: ${options.configPath}`);
  } else {
    resolved = path.join(options.targetRoot, CONFIG_FILE_NAME);
    if (!fs.existsSync(resolved)) return { config: defaultConfig(), configPath: null };
  }
  let text: string;
  try {
    text = fs.readFileSync(resolved, 'utf8');
  } catch (error) {
    throw new ConfigError(`cannot read config file ${resolved}: ${(error as Error).message}`);
  }
  return { config: parseConfigText(text, path.basename(resolved)), configPath: resolved };
}

export const RECOMMENDED_CONFIG = {
  ignore: [],
  disabledRules: [],
  minSeverity: 'info',
  failOn: 'high',
  maxFileSize: '1MB',
  largeFileThreshold: '10MB',
  history: false,
  format: 'terminal',
  scanners: {
    git: true,
    secrets: true,
    'sensitive-files': true,
    'large-files': true,
    gitignore: true,
    documentation: true,
    dependencies: true
  }
} as const;
