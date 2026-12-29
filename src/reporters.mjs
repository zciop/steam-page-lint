// reporters.mjs — text, JSON and Markdown formatters.
const ANSI = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m', green: '\x1b[32m', gray: '\x1b[90m',
};
const GLYPH = { error: '✖', warn: '▲', info: 'ℹ' };
const SEV_COLOR = { error: 'red', warn: 'yellow', info: 'cyan' };

function paint(enabled) {
  return (text, color) => (enabled && color && ANSI[color] ? `${ANSI[color]}${text}${ANSI.reset}` : text);
}

function scoreColor(score) {
  if (score >= 90) return 'green';
  if (score >= 70) return 'yellow';
  return 'red';
}

export function formatText(result, { color = false, version = result.version || '0.1.0' } = {}) {
  const c = paint(color);
  const lines = [];
  const s = result.summary;
  lines.push(c(`steam-page-lint v${version}`, 'bold'));
  lines.push('');
  lines.push(c(
    `Steam page score ${result.score}/100 · ${s.rulesTotal} rules (${s.rulesEvaluated} evaluated · ${s.passed} passed · ${s.failed} failed · ${s.skipped} skipped) · ✖ ${s.error} · ▲ ${s.warn} · ℹ ${s.info}`,
    scoreColor(result.score),
  ));
  const langList = Object.keys(result.langs || {}).join(', ');
  lines.push(c(
    `appid ${result.appid ?? '—'} · source ${result.sourceLang} · langs ${langList || '—'}${result.assetsDir ? ` · assets ${result.assetsDir}` : ''}`,
    'dim',
  ));
  lines.push('');

  if (result.issues.length === 0) {
    lines.push(c('✔ 위반 없음 — 깨끗합니다.', 'green'));
  }

  for (const issue of result.issues) {
    const col = SEV_COLOR[issue.severity] || 'cyan';
    const lang = issue.lang ? `[${issue.lang}]` : (issue.file ? `[${issue.file}]` : '');
    lines.push(`${c(GLYPH[issue.severity] || 'ℹ', col)} ${c(issue.id.padEnd(9), col)} ${lang ? c(lang.padEnd(12), 'dim') : ''} ${issue.message}`);
    if (issue.evidence) lines.push(c(`    evidence: ${issue.evidence}`, 'gray'));
    if (issue.suggestion) lines.push(c(`    → ${issue.suggestion}`, 'gray'));
  }

  if (result.warnings && result.warnings.length) {
    lines.push('');
    for (const w of result.warnings) lines.push(c(`⚠ ${w}`, 'yellow'));
  }

  const skippedRules = (result.rules || []).filter((r) => r.status === 'skipped');
  if (skippedRules.length) {
    lines.push('');
    lines.push(c('Skipped:', 'dim'));
    for (const r of skippedRules) lines.push(c(`  · ${r.id} ${r.title} — ${r.skippedReason || '건너뜀'}`, 'dim'));
  }

  return lines.join('\n') + '\n';
}

export function formatJson(result, { version = result.version || '0.1.0' } = {}) {
  const out = {
    tool: 'steam-page-lint',
    version,
    appid: result.appid ?? null,
    generatedAt: result.generatedAt,
    sourceLang: result.sourceLang,
    score: result.score,
    summary: result.summary,
    supportedLangs: result.supportedLangs || [],
    langs: result.langs || {},
    issues: result.issues.map((i) => ({
      id: i.id,
      severity: i.severity,
      ...(i.lang ? { lang: i.lang } : {}),
      ...(i.file ? { file: i.file } : {}),
      message: i.message,
      evidence: i.evidence || '',
      ...(i.suggestion ? { suggestion: i.suggestion } : {}),
    })),
    rules: (result.rules || []).map((r) => ({
      id: r.id,
      title: r.title,
      mode: r.mode,
      severity: r.severity,
      status: r.status,
      issues: r.issues,
      ...(r.skippedReason ? { skippedReason: r.skippedReason } : {}),
    })),
    warnings: result.warnings || [],
  };
  return JSON.stringify(out, null, 2) + '\n';
}

function mdEscape(text) {
  return String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function formatMarkdown(result, { version = result.version || '0.1.0' } = {}) {
  const s = result.summary;
  const lines = [];
  lines.push(`# steam-page-lint report — appid ${result.appid ?? '—'}`);
  lines.push('');
  lines.push(`**Score ${result.score}/100** · ✖ ${s.error} error · ▲ ${s.warn} warn · ℹ ${s.info} info · ${s.passed} passed / ${s.failed} failed / ${s.skipped} skipped (${s.rulesTotal} rules)`);
  lines.push('');
  lines.push(`- Generated: ${result.generatedAt}`);
  lines.push(`- Source language: \`${result.sourceLang}\``);
  lines.push(`- Languages: ${Object.keys(result.langs || {}).map((l) => `\`${l}\``).join(', ') || '—'}`);
  if (result.assetsDir) lines.push(`- Assets dir: \`${result.assetsDir}\``);
  lines.push(`- Tool: steam-page-lint v${version}`);
  lines.push('');

  lines.push('## Issues');
  lines.push('');
  if (!result.issues.length) {
    lines.push('No issues — clean.');
  } else {
    lines.push('| Severity | Rule | Lang / File | Message | Evidence |');
    lines.push('|---|---|---|---|---|');
    for (const i of result.issues) {
      const where = i.lang || i.file || '—';
      lines.push(`| ${i.severity} | ${i.id} | ${mdEscape(where)} | ${mdEscape(i.message)} | ${mdEscape(i.evidence || '')} |`);
    }
  }
  lines.push('');

  const langKeys = Object.keys(result.langs || {});
  if (langKeys.length) {
    lines.push('## Languages');
    lines.push('');
    lines.push('| Lang | Steam code | In supported_languages | Short desc chars | Fallback | About chars | About images |');
    lines.push('|---|---|---|---:|---|---:|---:|');
    for (const k of langKeys) {
      const l = result.langs[k];
      lines.push(`| ${l.label} (\`${k}\`) | \`${l.steamLang}\` | ${l.supportedInTable ? 'yes' : 'no'} | ${l.shortDescriptionLength} | ${l.fallback ? '**yes**' : 'no'} | ${l.aboutLength} | ${l.aboutImages} |`);
    }
    lines.push('');
  }

  lines.push('## Rules');
  lines.push('');
  lines.push('| Rule | Status | Severity | Title |');
  lines.push('|---|---|---|---|');
  for (const r of result.rules || []) {
    const status = r.status === 'skipped' ? `skipped (${mdEscape(r.skippedReason || '')})` : r.status;
    lines.push(`| ${r.id} | ${status} | ${r.severity} | ${mdEscape(r.title)} |`);
  }
  lines.push('');

  if (result.warnings && result.warnings.length) {
    lines.push('## Warnings');
    lines.push('');
    for (const w of result.warnings) lines.push(`- ${w}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function summaryLine(result) {
  const s = result.summary;
  return `score=${result.score} errors=${s.error} warnings=${s.warn} infos=${s.info} passed=${s.passed} failed=${s.failed} skipped=${s.skipped}`;
}
