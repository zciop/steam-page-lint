import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runLint, formatText, formatJson, formatMarkdown, toSarif, RULES } from '../src/api.mjs';
import { ROOT } from './helpers.mjs';

async function badResult() {
  return runLint({
    cwd: ROOT,
    file: ['examples/bad-sample'],
    assetsDir: 'examples/bad-sample/assets',
    langs: ['en', 'ko', 'ja', 'zh-Hans'],
    now: '2026-12-30T00:00:00Z',
  });
}

test('reporters: JSON output shape matches the documented schema', async () => {
  const result = await badResult();
  const json = JSON.parse(formatJson(result));
  assert.equal(json.tool, 'steam-page-lint');
  assert.equal(json.version, '0.1.0');
  assert.equal(json.appid, 990001);
  assert.equal(json.generatedAt, '2026-12-30T00:00:00.000Z');
  assert.equal(json.score, result.score);
  assert.ok(json.summary.error > 0 && json.summary.warn > 0 && json.summary.info > 0);
  assert.equal(json.summary.failed, 28);
  assert.equal(json.summary.total, json.issues.length);
  assert.equal(json.summary.error + json.summary.warn + json.summary.info, json.issues.length);
  assert.equal(json.rules.length, 28);
  assert.equal(json.langs.ko.fallback, true);
  assert.equal(json.langs.ko.shortDescriptionLength, result.langs.ko.shortDescriptionLength);
  assert.equal(json.issues[0].id, 'SPL-001');
  const issue = json.issues.find((i) => i.id === 'SPL-008');
  assert.equal(issue.severity, 'error');
  assert.equal(issue.lang, 'ko');
  assert.ok(issue.message && issue.evidence);
});

test('reporters: text output has score line, glyphs and evidence', async () => {
  const result = await badResult();
  const text = formatText(result, { color: false });
  assert.match(text, /^steam-page-lint v0\.1\.0/);
  assert.match(text, /Steam page score 0\/100 · 28 rules \(28 evaluated · 0 passed · 28 failed/);
  assert.match(text, /appid 990001 · source en · langs en, ko, ja, zh-Hans · assets examples\/bad-sample\/assets/);
  assert.match(text, /✖ SPL-001/);
  assert.match(text, /evidence: screenshots\.length == 3/);
  assert.match(text, /→ /);
});

test('reporters: markdown output has issues/languages/rules tables', async () => {
  const result = await badResult();
  const md = formatMarkdown(result);
  assert.match(md, /^# steam-page-lint report — appid 990001/);
  assert.match(md, /\*\*Score 0\/100\*\*/);
  assert.match(md, /## Issues\n\n\| Severity \| Rule \| Lang \/ File \| Message \| Evidence \|/);
  assert.match(md, /\| error \| SPL-008 \| ko \|/);
  assert.match(md, /## Languages/);
  assert.match(md, /## Rules/);
  assert.match(md, /\| SPL-A08 \| fail \| error \|/);
  // pipes inside cell text must be escaped
  assert.equal(md.split('\n').filter((l) => l.startsWith('| ')).every((l) => l.endsWith('|')), true);
});

test('reporters: SARIF 2.1.0 output is valid and maps severities', async () => {
  const result = await badResult();
  const sarif = toSarif(result, { rules: RULES });
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.$schema, 'https://json.schemastore.org/sarif-2.1.0.json');
  const run = sarif.runs[0];
  assert.equal(run.tool.driver.name, 'steam-page-lint');
  assert.equal(run.tool.driver.rules.length, 28);
  assert.equal(run.results.length, result.issues.length);
  const error = run.results.find((r) => r.ruleId === 'SPL-008');
  assert.equal(error.level, 'error');
  assert.equal(error.fingerprints['steamPageLint/v1'].length, 40);
  assert.ok(error.locations[0].physicalLocation.artifactLocation.uri.includes('store.steampowered.com/app/990001'));
  const asset = run.results.find((r) => r.ruleId === 'SPL-A01');
  assert.equal(asset.level, 'error');
  assert.equal(asset.locations[0].physicalLocation.artifactLocation.uri, 'header_capsule.png');
  const warn = run.results.find((r) => r.ruleId === 'SPL-005');
  assert.equal(warn.level, 'warning');
  const info = run.results.find((r) => r.ruleId === 'SPL-014');
  assert.equal(info.level, 'note');
  assert.equal(run.properties.score, result.score);
});

test('reporters: good sample text says clean and JSON has zero issues', async () => {
  const result = await runLint({
    cwd: ROOT,
    file: ['examples/good-sample'],
    assetsDir: 'examples/good-sample/assets',
    langs: ['en', 'ko', 'ja', 'zh-Hans'],
    now: '2026-12-30T00:00:00Z',
  });
  assert.equal(result.score, 100);
  assert.equal(result.issues.length, 0);
  assert.equal(result.summary.passed, 28);
  const text = formatText(result);
  assert.match(text, /Steam page score 100\/100 · 28 rules \(28 evaluated · 28 passed · 0 failed · 0 skipped\)/);
  assert.match(text, /✔ 위반 없음/);
  const md = formatMarkdown(result);
  assert.match(md, /No issues — clean\./);
  const sarif = toSarif(result);
  assert.equal(sarif.runs[0].results.length, 0);
});
