// sarif.mjs — SARIF 2.1.0 output for GitHub code scanning.
import crypto from 'node:crypto';
import { RULES } from './rules/index.mjs';

const LEVEL_MAP = { error: 'error', warn: 'warning', info: 'note' };

function fingerprint(issue) {
  return crypto.createHash('sha1')
    .update(`${issue.id}|${issue.lang || ''}|${issue.file || ''}|${issue.message}`)
    .digest('hex');
}

function locationFor(result, issue) {
  if (issue.file) {
    return {
      physicalLocation: {
        artifactLocation: { uri: String(issue.file).split('\\').join('/'), uriBaseId: '%SRCROOT%' },
        region: { startLine: 1, startColumn: 1 },
      },
    };
  }
  const appid = result.appid ?? '0';
  return {
    physicalLocation: {
      artifactLocation: { uri: `https://store.steampowered.com/app/${appid}/${issue.lang ? `?l=${issue.lang}` : ''}` },
    },
  };
}

export function toSarif(result, { rules = RULES, version = result.version || '0.1.0', toolUri = 'https://github.com/zciop/steam-page-lint' } = {}) {
  const ruleIndex = new Map(rules.map((r, i) => [r.id, i]));
  const sarifRules = rules.map((r) => ({
    id: r.id,
    name: r.id.replace(/[^a-zA-Z0-9]/g, '_'),
    shortDescription: { text: r.description },
    fullDescription: { text: `${r.title} — ${r.description}` },
    helpUri: `${toolUri}#${r.id.toLowerCase()}`,
    defaultConfiguration: { level: LEVEL_MAP[r.severity] || 'warning' },
    properties: { tags: ['steam', 'steamworks', 'store-page', 'steam-page-lint'], mode: r.mode, reference: r.reference || '' },
  }));

  const results = result.issues.map((issue) => ({
    ruleId: issue.id,
    ruleIndex: ruleIndex.get(issue.id) ?? -1,
    level: LEVEL_MAP[issue.severity] || 'warning',
    message: {
      text: issue.evidence ? `${issue.message} [${issue.evidence}]` : issue.message,
    },
    locations: [locationFor(result, issue)],
    fingerprints: { 'steamPageLint/v1': fingerprint(issue) },
    properties: {
      severity: issue.severity,
      lang: issue.lang || '',
      evidence: issue.evidence || '',
      suggestion: issue.suggestion || '',
    },
  }));

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'steam-page-lint',
            version,
            informationUri: toolUri,
            rules: sarifRules,
          },
        },
        invocations: [{ executionSuccessful: true }],
        results,
        properties: { appid: result.appid ?? null, score: result.score, summary: result.summary },
      },
    ],
  };
}
