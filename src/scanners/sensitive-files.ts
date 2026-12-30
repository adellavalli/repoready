import type { ScanContext, ScannerOutput } from '../core/scan.js';
import type { Finding } from '../core/types.js';
import { SEVERITIES, severityRank, type Severity } from '../utils/severity.js';

interface SensitiveKind {
  ruleId: string;
  title: string;
  category: string;
  baseSeverity: Severity;
  advice: string;
  test: (relativePath: string, basename: string) => boolean;
}

const ENV_TEMPLATE = /^\.env\.(?:example|sample|template|dist|defaults?)$/i;

const KINDS: SensitiveKind[] = [
  {
    ruleId: 'sensitive-files/env-file',
    title: 'Environment file',
    category: 'environment',
    baseSeverity: 'high',
    advice: 'Keep real values out of the repository, add the file to .gitignore, and commit only a .env.example template.',
    test: (_rel, base) => base === '.env' || (base.startsWith('.env.') && !ENV_TEMPLATE.test(base))
  },
  {
    ruleId: 'sensitive-files/env-template',
    title: 'Environment template',
    category: 'environment',
    baseSeverity: 'info',
    advice: 'Make sure the template contains placeholder values only, never real credentials.',
    test: (_rel, base) => ENV_TEMPLATE.test(base)
  },
  {
    ruleId: 'sensitive-files/private-key',
    title: 'Private key or keystore',
    category: 'private-key',
    baseSeverity: 'high',
    advice: 'Remove the key from the repository, rotate it, and store it in a secret manager or environment variable.',
    test: (_rel, base) =>
      /\.(?:pem|key|p12|pfx|jks|keystore|ppk|p8|kdbx|ovpn)$/i.test(base) ||
      /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)$/i.test(base)
  },
  {
    ruleId: 'sensitive-files/credentials',
    title: 'Credential or auth configuration file',
    category: 'credentials',
    baseSeverity: 'high',
    advice: 'Remove the file from the repository, rotate any stored credentials, and keep them outside version control.',
    test: (_rel, base) =>
      ['.npmrc', '.pypirc', '.netrc', '.git-credentials', '.htpasswd', 'credentials.json', 'service-account.json', 'secrets.json', 'secrets.yaml', 'secrets.yml', 'secrets.toml', 'kubeconfig', 'auth.json', '.yarnrc.yml', 'token.json', 'client_secret.json'].includes(base.toLowerCase()) ||
      /service-account.*\.json$/i.test(base) ||
      /(?:^|[\\/])\.aws[\\/]credentials$/i.test(_rel) ||
      /(?:^|[\\/])\.docker[\\/]config\.json$/i.test(_rel) ||
      /(?:^|[\\/])\.kube[\\/]config$/i.test(_rel)
  },
  {
    ruleId: 'sensitive-files/database-backup',
    title: 'Database file or dump',
    category: 'database',
    baseSeverity: 'medium',
    advice: 'Database files may contain production data; remove them from the repository and add *.sqlite, *.db, *.dump and *.sql to .gitignore.',
    test: (_rel, base) => /\.(?:sqlite3?|db|dump|mdb|accdb)$/i.test(base) || /\.sql$/i.test(base)
  },
  {
    ruleId: 'sensitive-files/auth-session',
    title: 'Session or cookie store',
    category: 'session',
    baseSeverity: 'medium',
    advice: 'Session and cookie files grant account access; delete them and keep them out of version control.',
    test: (_rel, base) =>
      /(?:^cookies\.(?:txt|json)$|^session\.(?:json|txt)$|^storage-?state\.json$|^auth-?state\.json$|\.cookie$)/i.test(base)
  },
  {
    ruleId: 'sensitive-files/backup',
    title: 'Backup or swap file',
    category: 'backup',
    baseSeverity: 'low',
    advice: 'Delete backup and swap files; they often contain stale copies of secrets or local configuration.',
    test: (_rel, base) => /\.(?:bak|orig|old|swp|swo|tmp|copy)$/i.test(base) || base.endsWith('~') || /\.bak\./i.test(base)
  },
  {
    ruleId: 'sensitive-files/log-file',
    title: 'Log file',
    category: 'logs',
    baseSeverity: 'low',
    advice: 'Log files can leak tokens and personal data; add *.log to .gitignore and delete the file.',
    test: (_rel, base) => /\.log(?:\.\d+)?$/i.test(base)
  }
];

function adjustSeverity(base: Severity, status: 'tracked' | 'untracked' | 'ignored'): Severity {
  if (base === 'info') return base;
  if (status === 'tracked') {
    const escalated: Record<Severity, Severity> = { info: 'info', low: 'medium', medium: 'high', high: 'critical', critical: 'critical' };
    return escalated[base];
  }
  if (status === 'ignored') {
    const index = Math.max(0, severityRank(base) - 1);
    return SEVERITIES[index] as Severity;
  }
  return base;
}

export async function runSensitiveFilesScanner(ctx: ScanContext): Promise<ScannerOutput> {
  const findings: Finding[] = [];
  const isGitRepo = ctx.git.isRepository;
  for (const file of ctx.walk.files) {
    const parts = file.relativePath.split('/');
    const base = parts[parts.length - 1] ?? file.relativePath;
    for (const kind of KINDS) {
      if (!kind.test(file.relativePath, base)) continue;
      const tracked = ctx.trackedFiles.has(file.relativePath);
      const ignored = !tracked && ctx.ignoredFiles.has(file.relativePath);
      const status: 'tracked' | 'untracked' | 'ignored' = !isGitRepo ? 'untracked' : tracked ? 'tracked' : ignored ? 'ignored' : 'untracked';
      const severity = adjustSeverity(kind.baseSeverity, status);
      let message: string;
      if (!isGitRepo) {
        message = `${kind.title} present in the project folder (no git repository to check tracking).`;
      } else if (tracked) {
        message = `${kind.title} is tracked by git and would be published.`;
      } else if (status === 'untracked') {
        message = `${kind.title} is present and not ignored by git; a broad "git add ." would stage it.`;
      } else {
        message = `${kind.title} is present and ignored by git; ignored is not safe — accidental changes to ignore rules can still expose it.`;
      }
      findings.push({
        ruleId: kind.ruleId,
        scanner: 'sensitive-files',
        severity,
        title: kind.title,
        message,
        file: file.relativePath,
        advice: kind.advice,
        metadata: { category: kind.category, gitStatus: status, bytes: file.size }
      });
      break;
    }
  }
  return { findings, note: `${findings.length} sensitive file(s) reported` };
}
