import type { Severity } from '../utils/severity.js';
import { redactSecret } from '../utils/redact.js';

export interface SecretMatch {
  ruleId: string;
  title: string;
  severity: Severity;
  advice: string;
  redacted: string;
}

interface DetectorSpec {
  ruleId: string;
  title: string;
  severity: Severity;
  advice: string;
  patterns: RegExp[];
  extract?: (line: string, match: RegExpExecArray) => string;
  filter?: (line: string, match: RegExpExecArray) => boolean;
}

const PLACEHOLDER_PATTERN =
  /(?:\$\{|\{\{|process\.env|os\.environ|import\.meta\.env|your[_-]|example|placeholder|changeme|change[_-]me|xxxx|\*\*\*|^<.*>$|^\.\.\.|^(?:todo|none|null|true|false|undefined|password|secret)$|insert[_-]?here|replace[_-]?me|^dummy|^sample|^redacted)/i;

function looksLikePlaceholder(value: string): boolean {
  return PLACEHOLDER_PATTERN.test(value);
}

function characterClasses(value: string): number {
  let classes = 0;
  if (/[a-z]/.test(value)) classes += 1;
  if (/[A-Z]/.test(value)) classes += 1;
  if (/[0-9]/.test(value)) classes += 1;
  if (/[^A-Za-z0-9]/.test(value)) classes += 1;
  return classes;
}

function makeRegex(pattern: RegExp): RegExp {
  return pattern.flags.includes('g') ? pattern : new RegExp(pattern.source, pattern.flags + 'g');
}

const DETECTORS: DetectorSpec[] = [
  {
    ruleId: 'secrets/github-token',
    title: 'GitHub access token',
    severity: 'critical',
    advice: 'Revoke the token in GitHub Settings → Developer settings and load it from an environment variable instead.',
    patterns: [/\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/]
  },
  {
    ruleId: 'secrets/aws-access-key-id',
    title: 'AWS access key ID',
    severity: 'high',
    advice: 'Deactivate the access key in AWS IAM and use short-lived credentials or an environment variable.',
    patterns: [/\b(?:(?:AKIA|ASIA|AIDA|AROA|AIPA|ANPA|ANVA|AGPA)[A-Z0-9]{16}|A3T[A-Z0-9]{17})\b/]
  },
  {
    ruleId: 'secrets/aws-secret-access-key',
    title: 'AWS secret access key',
    severity: 'high',
    advice: 'Rotate the secret access key in AWS IAM and keep it out of source control.',
    patterns: [/(?:aws[_-]?)?(?:secret[_-]?access[_-]?key|secret[_-]?key)["']?\s*(?::=|[:=])\s*["']?([A-Za-z0-9/+]{40})["']?/i],
    filter: (_line, match) => {
      const value = match[1] ?? '';
      return value.length === 40 && characterClasses(value) >= 2 && !looksLikePlaceholder(value);
    }
  },
  {
    ruleId: 'secrets/private-key-block',
    title: 'Private key block',
    severity: 'critical',
    advice: 'Remove the key from the repository, rotate it, and store it in a secret manager or environment variable.',
    patterns: [/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/]
  },
  {
    ruleId: 'secrets/slack-token',
    title: 'Slack token',
    severity: 'high',
    advice: 'Revoke the token in the Slack API console and use an environment variable.',
    patterns: [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/]
  },
  {
    ruleId: 'secrets/slack-webhook',
    title: 'Slack incoming webhook URL',
    severity: 'medium',
    advice: 'Delete the webhook in Slack and regenerate it outside the repository.',
    patterns: [/https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+/]
  },
  {
    ruleId: 'secrets/stripe-key',
    title: 'Stripe live secret key',
    severity: 'critical',
    advice: 'Roll the key in the Stripe dashboard and load it from an environment variable.',
    patterns: [/\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/]
  },
  {
    ruleId: 'secrets/google-api-key',
    title: 'Google API key',
    severity: 'high',
    advice: 'Restrict or rotate the key in Google Cloud Console and avoid committing it.',
    patterns: [/\bAIza[0-9A-Za-z_-]{35}\b/]
  },
  {
    ruleId: 'secrets/openai-key',
    title: 'OpenAI API key',
    severity: 'high',
    advice: 'Revoke the key in the OpenAI dashboard and load it from an environment variable.',
    patterns: [/\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/],
    filter: (_line, match) => !/^sk-ant-/.test(match[0])
  },
  {
    ruleId: 'secrets/anthropic-key',
    title: 'Anthropic API key',
    severity: 'high',
    advice: 'Revoke the key in the Anthropic console and load it from an environment variable.',
    patterns: [/\bsk-ant-[A-Za-z0-9_-]{20,}\b/]
  },
  {
    ruleId: 'secrets/npm-token',
    title: 'npm access token',
    severity: 'high',
    advice: 'Revoke the token on npmjs.com and use an environment variable or OIDC publishing.',
    patterns: [/\bnpm_[A-Za-z0-9]{36}\b/]
  },
  {
    ruleId: 'secrets/npmrc-auth-token',
    title: 'npm registry auth token',
    severity: 'high',
    advice: 'Remove _authToken from the file, rotate the token, and use a local user-level .npmrc or environment variable.',
    patterns: [/^\s*\/\/[^\s:=]+:_authToken\s*=\s*["']?(\S+?)["']?\s*$/],
    filter: (_line, match) => (match[1] ?? '').length >= 16 && !looksLikePlaceholder(match[1] ?? '')
  },
  {
    ruleId: 'secrets/pypi-token',
    title: 'PyPI API token',
    severity: 'high',
    advice: 'Revoke the token on PyPI and use a trusted publisher or environment variable.',
    patterns: [/\bpypi-[A-Za-z0-9_-]{50,}\b/]
  },
  {
    ruleId: 'secrets/digitalocean-token',
    title: 'DigitalOcean API token',
    severity: 'high',
    advice: 'Revoke the token in the DigitalOcean control panel and load it from an environment variable.',
    patterns: [/\bdop_v1_[a-f0-9]{64}\b/]
  },
  {
    ruleId: 'secrets/jwt',
    title: 'JSON Web Token',
    severity: 'medium',
    advice: 'Confirm this token is a harmless sample; real tokens belong in an environment variable.',
    patterns: [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/]
  },
  {
    ruleId: 'secrets/bearer-token',
    title: 'Bearer token',
    severity: 'medium',
    advice: 'Move the bearer token to an environment variable and avoid committing it.',
    patterns: [/\bBearer\s+([A-Za-z0-9._~+/-]{24,}=*)/i],
    filter: (_line, match) => !looksLikePlaceholder(match[1] ?? '') && characterClasses(match[1] ?? '') >= 2
  },
  {
    ruleId: 'secrets/database-url',
    title: 'Database connection string with credentials',
    severity: 'high',
    advice: 'Rotate the database password, move the URL to an environment variable, and remove it from history.',
    patterns: [/\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|mssql|sqlserver):\/\/[^\s:@'"\/]+:[^\s@'"]+@/i]
  },
  {
    ruleId: 'secrets/generic-secret-assignment',
    title: 'Hardcoded secret assignment',
    severity: 'medium',
    advice: 'If this is a real credential, rotate it and move it to an environment variable; otherwise add an inline "repoready:ignore" comment.',
    patterns: [
      /(?:password|passwd|pwd|passphrase|secret[_-]?key|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|secret)["']?\s*(?::=|[:=])\s*["']?([^\s"';,#]{8,})["']?/i
    ],
    filter: (line, match) => {
      const value = match[1] ?? '';
      if (looksLikePlaceholder(value)) return false;
      if (/^(?:\$|process\.|os\.|env\.|import\.meta)/.test(value)) return false;
      if (characterClasses(value) < 2) return false;
      if (/\b(?:req|res|request|ctx|this|self|props|params|query|body)\.\w+/.test(value)) return false;
      if (!/[A-Za-z]/.test(value)) return false;
      void line;
      return true;
    }
  }
];

export const DETECTOR_RULE_IDS: readonly string[] = DETECTORS.map((detector) => detector.ruleId);

export const COMPILED_DETECTORS = DETECTORS.map((detector) => ({
  ...detector,
  regexes: detector.patterns.map(makeRegex)
}));

export function detectSecretsInLine(line: string): SecretMatch[] {
  const matches: SecretMatch[] = [];
  for (const detector of COMPILED_DETECTORS) {
    for (const regex of detector.regexes) {
      regex.lastIndex = 0;
      let match = regex.exec(line);
      while (match !== null) {
        const accepted = detector.filter ? detector.filter(line, match) : true;
        if (accepted) {
          const raw = detector.extract ? detector.extract(line, match) : match[0];
          matches.push({
            ruleId: detector.ruleId,
            title: detector.title,
            severity: detector.severity,
            advice: detector.advice,
            redacted: redactSecret(raw)
          });
          break;
        }
        if (match[0].length === 0) regex.lastIndex += 1;
        match = regex.exec(line);
      }
    }
  }
  return matches;
}

export interface InlineIgnore {
  all: boolean;
  ruleIds: Set<string>;
}

export function parseInlineIgnore(line: string): InlineIgnore | null {
  const marker = /repoready:ignore(-next-line)?(?:\s+([A-Za-z0-9/*_-]+(?:,[A-Za-z0-9/*_-]+)*))?/.exec(line);
  if (!marker) return null;
  if (marker[1]) return null;
  const all = !marker[2];
  const ruleIds = new Set<string>();
  if (marker[2]) {
    for (const id of marker[2].split(',')) ruleIds.add(id.trim());
  }
  return { all, ruleIds };
}

export function isIgnored(ignore: InlineIgnore | null, ruleId: string): boolean {
  if (!ignore) return false;
  if (ignore.all) return true;
  return ignore.ruleIds.has(ruleId) || ignore.ruleIds.has('*');
}
