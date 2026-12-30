import { OUTPUT_FORMATS, type OutputFormat } from '../core/types.js';
import { isSeverity, type Severity } from '../utils/severity.js';

export type Command = 'scan' | 'init' | 'version' | 'help' | 'rules';

export interface ParsedArgs {
  command: Command;
  target: string;
  format?: OutputFormat;
  output?: string;
  failOn?: Severity | 'never';
  minSeverity?: Severity;
  maxFileSize?: string;
  largeFileThreshold?: string;
  ignore: string[];
  history?: boolean;
  config?: string;
  color?: boolean;
  quiet?: boolean;
  force: boolean;
  print: boolean;
  writeGitignore: boolean;
}

export class ArgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArgError';
  }
}

const COMMANDS: readonly string[] = ['scan', 'init', 'version', 'help', 'rules'];

const VALUE_FLAGS = new Set([
  '--format',
  '--output',
  '--fail-on',
  '--min-severity',
  '--max-file-size',
  '--large-file-threshold',
  '--ignore',
  '--config'
]);

const BOOLEAN_FLAGS = new Set([
  '--history',
  '--color',
  '--no-color',
  '--quiet',
  '--force',
  '--print',
  '--write-gitignore',
  '--help',
  '-h',
  '--version',
  '-v',
  '--list-rules'
]);

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const result: ParsedArgs = {
    command: 'scan',
    target: '.',
    ignore: [],
    force: false,
    print: false,
    writeGitignore: false
  };
  let commandSet = false;
  let targetSet = false;
  let explicitHelp = false;
  let explicitVersion = false;
  let explicitRules = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] as string;
    if (token === '--') {
      for (let j = i + 1; j < argv.length; j += 1) {
        const positional = argv[j] as string;
        if (!targetSet) {
          result.target = positional;
          targetSet = true;
        } else {
          throw new ArgError('unexpected extra argument: ' + positional);
        }
      }
      break;
    }
    if (token.startsWith('-') && token !== '-') {
      let flag = token;
      let inlineValue: string | undefined;
      const eqIndex = token.indexOf('=');
      if (eqIndex > 0) {
        flag = token.slice(0, eqIndex);
        inlineValue = token.slice(eqIndex + 1);
      }
      if (flag === '--help' || flag === '-h') {
        explicitHelp = true;
        continue;
      }
      if (flag === '--version' || flag === '-v') {
        explicitVersion = true;
        continue;
      }
      if (flag === '--list-rules') {
        explicitRules = true;
        continue;
      }
      if (BOOLEAN_FLAGS.has(flag)) {
        if (inlineValue !== undefined) throw new ArgError(flag + ' does not take a value');
        if (flag === '--history') result.history = true;
        else if (flag === '--color') result.color = true;
        else if (flag === '--no-color') result.color = false;
        else if (flag === '--quiet') result.quiet = true;
        else if (flag === '--force') result.force = true;
        else if (flag === '--print') result.print = true;
        else if (flag === '--write-gitignore') result.writeGitignore = true;
        continue;
      }
      if (!VALUE_FLAGS.has(flag)) throw new ArgError('unknown option: ' + token);
      let value = inlineValue;
      if (value === undefined) {
        i += 1;
        const next = argv[i];
        if (next === undefined) throw new ArgError(flag + ' requires a value');
        value = next;
      }
      switch (flag) {
        case '--format':
          if (!(OUTPUT_FORMATS as readonly string[]).includes(value)) {
            throw new ArgError('--format must be one of ' + OUTPUT_FORMATS.join(', '));
          }
          result.format = value as OutputFormat;
          break;
        case '--output':
          if (value.trim() === '') throw new ArgError('--output requires a non-empty path');
          result.output = value;
          break;
        case '--fail-on':
          if (value !== 'never' && !isSeverity(value)) {
            throw new ArgError('--fail-on must be one of info, low, medium, high, critical, never');
          }
          result.failOn = value as Severity | 'never';
          break;
        case '--min-severity':
          if (!isSeverity(value)) {
            throw new ArgError('--min-severity must be one of info, low, medium, high, critical');
          }
          result.minSeverity = value;
          break;
        case '--max-file-size':
          result.maxFileSize = value;
          break;
        case '--large-file-threshold':
          result.largeFileThreshold = value;
          break;
        case '--ignore':
          if (value.trim() === '') throw new ArgError('--ignore requires a non-empty pattern');
          result.ignore.push(value);
          break;
        case '--config':
          result.config = value;
          break;
        default:
          throw new ArgError('unhandled option: ' + flag);
      }
      continue;
    }
    if (!commandSet && !targetSet && COMMANDS.includes(token) && (i === 0 || argv[0] === token)) {
      result.command = token as Command;
      commandSet = true;
      continue;
    }
    if (!targetSet) {
      if (i === 0 && !COMMANDS.includes(token)) {
        throw new ArgError('unknown command "' + token + '". Run repoready --help for usage.');
      }
      result.target = token;
      targetSet = true;
      continue;
    }
    throw new ArgError('unexpected extra argument: ' + token);
  }

  if (explicitHelp) result.command = 'help';
  else if (explicitVersion) result.command = 'version';
  else if (explicitRules) result.command = 'rules';
  return result;
}
