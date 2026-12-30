import type { Finding, ScanResult } from '../core/types.js';
import type { Severity } from '../utils/severity.js';

function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  if (severity === 'critical' || severity === 'high') return 'error';
  if (severity === 'medium') return 'warning';
  return 'note';
}

function securitySeverity(severity: Severity): string {
  switch (severity) {
    case 'critical':
      return '9.5';
    case 'high':
      return '8.0';
    case 'medium':
      return '5.0';
    case 'low':
      return '2.0';
    default:
      return '0.0';
  }
}

export interface SarifLog {
  $schema: string;
  version: '2.1.0';
  runs: {
    tool: {
      driver: {
        name: string;
        version: string;
        semanticVersion: string;
        informationUri: string;
        rules: {
          id: string;
          name: string;
          shortDescription: { text: string };
          help: { text: string };
          properties: { severity: Severity; 'security-severity': string; tags: string[] };
        }[];
      };
    };
    invocations: { executionSuccessful: boolean; properties: { verdict: string; thresholdReached: boolean } }[];
    results: {
      ruleId: string;
      level: 'error' | 'warning' | 'note';
      message: { text: string };
      locations?: { physicalLocation: { artifactLocation: { uri: string }; region?: { startLine: number } } }[];
      properties: { severity: Severity; scanner: string };
    }[];
  }[];
}

export function buildSarif(result: ScanResult): SarifLog {
  const rules = new Map<string, Finding>();
  for (const finding of result.findings) {
    if (!rules.has(finding.ruleId)) rules.set(finding.ruleId, finding);
  }
  const ruleList = [...rules.values()].map((finding) => ({
    id: finding.ruleId,
    name: finding.ruleId.replace(/[^A-Za-z0-9]+/g, '_'),
    shortDescription: { text: finding.title },
    help: { text: finding.advice ?? finding.message },
    properties: {
      severity: finding.severity,
      'security-severity': securitySeverity(finding.severity),
      tags: ['security', finding.scanner]
    }
  }));

  const results = result.findings.map((finding) => {
    const entry: SarifLog['runs'][0]['results'][number] = {
      ruleId: finding.ruleId,
      level: sarifLevel(finding.severity),
      message: { text: finding.message + (finding.advice ? ' ' + finding.advice : '') },
      properties: { severity: finding.severity, scanner: finding.scanner }
    };
    if (finding.file) {
      entry.locations = [
        {
          physicalLocation: {
            artifactLocation: { uri: finding.file },
            ...(finding.line ? { region: { startLine: finding.line } } : {})
          }
        }
      ];
    }
    return entry;
  });

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'RepoReady',
            version: result.tool.version,
            semanticVersion: result.tool.version,
            informationUri: 'https://github.com/adellavalli/repoready',
            rules: ruleList
          }
        },
        invocations: [
          {
            executionSuccessful: true,
            properties: { verdict: result.verdict, thresholdReached: result.thresholdReached }
          }
        ],
        results
      }
    ]
  };
}

export function renderSarif(result: ScanResult): string {
  return JSON.stringify(buildSarif(result), null, 2) + '\n';
}
