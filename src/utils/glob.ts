function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function globBodyToRegExpSource(pattern: string): string {
  let source = '';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i] as string;
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        i += 2;
        if (pattern[i] === '/') {
          source += '(?:[^/]+/)*';
          i += 1;
        } else {
          source += '.*';
        }
        continue;
      }
      source += '[^/]*';
      i += 1;
      continue;
    }
    if (ch === '?') {
      source += '[^/]';
      i += 1;
      continue;
    }
    source += escapeRegExp(ch);
    i += 1;
  }
  return source;
}

export interface IgnoreRule {
  negated: boolean;
  directoryOnly: boolean;
  regex: RegExp;
}

export function compileIgnoreRule(raw: string): IgnoreRule | null {
  let pattern = raw.trim();
  if (pattern === '' || pattern.startsWith('#')) return null;
  if (pattern.includes('\0')) return null;
  let negated = false;
  if (pattern.startsWith('!')) {
    negated = true;
    pattern = pattern.slice(1);
  }
  let directoryOnly = false;
  if (pattern.endsWith('/')) {
    directoryOnly = true;
    pattern = pattern.slice(0, -1);
  }
  let anchored = false;
  if (pattern.startsWith('/')) {
    anchored = true;
    pattern = pattern.slice(1);
  }
  if (pattern === '') return null;
  if (pattern.includes('..')) throw new Error(`ignore pattern must not contain "..": ${raw}`);
  if (pattern.includes('/') && !anchored) {
    anchored = true;
  }
  const body = globBodyToRegExpSource(pattern);
  const prefix = anchored ? '^' : '(?:^|.*/)';
  const suffix = directoryOnly ? '(?:/.*)?$' : '(?:/.*)?$';
  return { negated, directoryOnly, regex: new RegExp(`${prefix}${body}${suffix}`) };
}

export class IgnoreMatcher {
  private readonly rules: IgnoreRule[];

  constructor(patterns: readonly string[]) {
    const rules: IgnoreRule[] = [];
    for (const pattern of patterns) {
      const rule = compileIgnoreRule(pattern);
      if (rule) rules.push(rule);
    }
    this.rules = rules;
  }

  get size(): number {
    return this.rules.length;
  }

  matches(relativePosixPath: string, isDirectory = false): boolean {
    let matched = false;
    for (const rule of this.rules) {
      if (rule.directoryOnly && !isDirectory) {
        if (!this.matchesAncestorDir(rule, relativePosixPath)) continue;
        if (rule.negated) matched = false;
        else matched = true;
        continue;
      }
      if (rule.regex.test(relativePosixPath)) {
        matched = !rule.negated;
      }
    }
    return matched;
  }

  private matchesAncestorDir(rule: IgnoreRule, relativePosixPath: string): boolean {
    const parts = relativePosixPath.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      if (rule.regex.test(parts.slice(0, i).join('/'))) return true;
    }
    return false;
  }
}
