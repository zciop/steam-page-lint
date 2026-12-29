import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, makeTempDir, writeFiles } from './helpers.mjs';

const CLI = path.join(ROOT, 'src', 'cli.mjs');
const BAD = ['--file', 'examples/bad-sample', '--assets', 'examples/bad-sample/assets', '--no-color'];
const GOOD = ['--file', 'examples/good-sample', '--assets', 'examples/good-sample/assets', '--no-color'];

function runCli(args, { cwd = ROOT, env = {} } = {}) {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', ...env },
  });
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('CLI: --version and --help', () => {
  const v = runCli(['--version']);
  assert.equal(v.code, 0);
  assert.equal(v.stdout.trim(), '0.1.0');
  const h = runCli(['--help']);
  assert.equal(h.code, 0);
  assert.match(h.stdout, /사용법/);
  assert.match(h.stdout, /--app-id/);
  assert.match(h.stdout, /--assets/);
  assert.match(h.stdout, /--format/);
});

test('CLI: --rules lists 28 rules (20 remote + 8 assets)', () => {
  const r = runCli(['--rules']);
  assert.equal(r.code, 0);
  const ids = r.stdout.split('\n').filter((l) => /^SPL-(A?\d+)\s/.test(l)).map((l) => l.split(/\s+/)[0]);
  assert.equal(ids.length, 28);
  assert.ok(ids.includes('SPL-001') && ids.includes('SPL-020') && ids.includes('SPL-A01') && ids.includes('SPL-A08'));
  assert.match(r.stdout, /28 rules \(20 remote \+ 8 assets\)/);
});

test('CLI: bad-sample → exit 1, score 0, all 28 rules violated, 41 findings', () => {
  const r = runCli(BAD);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Steam page score 0\/100 · 28 rules \(28 evaluated · 0 passed · 28 failed · 0 skipped\)/);
  assert.match(r.stdout, /✖ 22 · ▲ 16 · ℹ 3/);
  const ids = new Set(r.stdout.split('\n').map((l) => /^(?:✖|▲|ℹ) (SPL-A?\d+)/.exec(l)?.[1]).filter(Boolean));
  assert.equal(ids.size, 28);
  for (const id of ['SPL-001', 'SPL-008', 'SPL-009', 'SPL-018', 'SPL-A01', 'SPL-A07', 'SPL-A08']) {
    assert.ok(ids.has(id), id);
  }
});

test('CLI: bad-sample JSON output — consistent counts and rule statuses', () => {
  const r = runCli([...BAD, '--format', 'json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.summary.total, j.issues.length);
  assert.equal(j.summary.error + j.summary.warn + j.summary.info, j.issues.length);
  assert.equal(j.summary.total, 41);
  assert.equal(j.summary.failed, 28);
  assert.equal(j.summary.passed, 0);
  assert.equal(j.rules.filter((x) => x.status === 'fail').length, 28);
  assert.equal(j.score, Math.max(0, 100 - (j.summary.error * 10 + j.summary.warn * 3 + j.summary.info * 1)));
  assert.equal(j.langs.en.supportedInTable, true);
  assert.equal(j.langs.ko.fallback, true);
});

test('CLI: good-sample → exit 0, score 100, zero issues (even with --fail-on info)', () => {
  const r = runCli(GOOD);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Steam page score 100\/100 · 28 rules \(28 evaluated · 28 passed · 0 failed · 0 skipped\)/);
  assert.match(r.stdout, /✔ 위반 없음/);
  assert.equal(runCli([...GOOD, '--fail-on', 'info']).code, 0);
  const j = JSON.parse(runCli([...GOOD, '--format', 'json']).stdout);
  assert.equal(j.issues.length, 0);
  assert.equal(j.score, 100);
});

test('CLI: --fail-on none and --fail-on warn on bad-sample', () => {
  assert.equal(runCli([...BAD, '--fail-on', 'none']).code, 0);
  assert.equal(runCli([...BAD, '--fail-on', 'warn']).code, 1);
});

test('CLI: markdown and sarif formats, md alias', () => {
  const md = runCli([...BAD, '--format', 'md']);
  assert.equal(md.code, 1);
  assert.match(md.stdout, /^# steam-page-lint report — appid 990001/);
  assert.match(md.stdout, /\| SPL-001 \|/);

  const sarif = runCli([...GOOD, '--format', 'sarif']);
  assert.equal(sarif.code, 0);
  const s = JSON.parse(sarif.stdout);
  assert.equal(s.version, '2.1.0');
  assert.equal(s.runs[0].tool.driver.rules.length, 28);
});

test('CLI: --output writes report file (json) and prints a save note', () => {
  const tmp = makeTempDir('out');
  const outFile = path.join(tmp, 'nested', 'report.json');
  const r = runCli([...GOOD, '--format', 'json', '--output', outFile]);
  assert.equal(r.code, 0);
  assert.ok(fs.existsSync(outFile));
  const j = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  assert.equal(j.score, 100);
  assert.match(r.stdout, /json 리포트를 저장했습니다/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('CLI: --ignore disables rules and drops their findings', () => {
  const r = runCli([...BAD, '--format', 'json', '--ignore', 'SPL-014,SPL-019']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.issues.some((i) => i.id === 'SPL-014' || i.id === 'SPL-019'), false);
  assert.equal(j.summary.total, 39);
  assert.equal(j.summary.failed, 26);
  assert.equal(j.rules.find((x) => x.id === 'SPL-019').status, 'ignored');
});

test('CLI: config file (.steam-page-lint.json) auto-discovery, severity override, ignore', () => {
  const tmp = makeTempDir('cfg');
  const cfg = {
    file: [path.join(ROOT, 'examples', 'bad-sample')],
    assetsDir: path.join(ROOT, 'examples', 'bad-sample', 'assets'),
    langs: ['en', 'ko', 'ja', 'zh-Hans'],
    ignore: ['SPL-019'],
    severity: { 'SPL-001': 'info', 'SPL-008': 'warn' },
    failOn: 'error',
  };
  writeFiles(tmp, { '.steam-page-lint.json': JSON.stringify(cfg, null, 2) });
  const r = runCli(['--format', 'json'], { cwd: tmp });
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.issues.some((i) => i.id === 'SPL-019'), false);
  assert.equal(j.issues.find((i) => i.id === 'SPL-001').severity, 'info');
  assert.equal(j.issues.find((i) => i.id === 'SPL-008').severity, 'warn');
  // CLI flag overrides config: ignoring SPL-008 as well and failing only on error → exit still 1
  const r2 = runCli(['--format', 'json', '--ignore', 'SPL-008'], { cwd: tmp });
  const j2 = JSON.parse(r2.stdout);
  assert.equal(j2.issues.some((i) => i.id === 'SPL-008'), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('CLI: --app-id with --fixtures runs offline and reports app 4197610', () => {
  const r = runCli(['--app-id', '4197610', '--fixtures', 'examples/fixtures/4197610', '--langs', 'en,ko,ja,zh-Hans', '--no-color']);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /appid 4197610/);
  assert.match(r.stdout, /Steam page score 79\/100/);
  assert.match(r.stdout, /SPL-008/);
  assert.match(r.stdout, /\[ko\]/);
  // asset rules skipped in remote mode
  assert.match(r.stdout, /SPL-A01 Header capsule 920×430 — --assets 디렉터리 미지정/);
});

test('CLI: --file lang=path pairs work for multi-language JSON', () => {
  const r = runCli([
    '--file', 'en=examples/bad-sample/appdetails.en.json',
    '--file', 'ko=examples/bad-sample/appdetails.ko.json',
    '--file', 'ja=examples/bad-sample/appdetails.ja.json',
    '--no-color', '--format', 'json',
  ]);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.appid, 990001);
  assert.deepEqual(Object.keys(j.langs), ['en', 'ko', 'ja']);
  assert.equal(j.issues.filter((i) => i.id === 'SPL-008').length, 1);
  assert.equal(j.issues.filter((i) => i.id === 'SPL-004').length, 1);
});

test('CLI: single --file JSON with --lang', () => {
  const r = runCli(['--file', 'examples/bad-sample/appdetails.ko.json', '--lang', 'ko', '--source-lang', 'ko', '--format', 'json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.sourceLang, 'ko');
  assert.deepEqual(Object.keys(j.langs), ['ko']);
});

test('CLI: assets-only mode skips all 20 remote rules', () => {
  const r = runCli(['--assets', 'examples/good-sample/assets', '--format', 'json']);
  assert.equal(r.code, 0);
  const j = JSON.parse(r.stdout);
  assert.equal(j.issues.length, 0);
  assert.equal(j.rules.filter((x) => x.mode === 'remote').every((x) => x.status === 'skipped'), true);
  assert.equal(j.rules.filter((x) => x.mode === 'assets').every((x) => x.status === 'pass'), true);
  assert.equal(j.summary.rulesEvaluated, 8);
});

test('CLI: usage errors exit 2 (unknown option, no input, missing path, bad format)', () => {
  assert.equal(runCli(['--bogus']).code, 2);
  assert.equal(runCli(['--format', 'xml', ...GOOD]).code, 2);
  assert.equal(runCli(['--fail-on', 'sometimes', ...GOOD]).code, 2);
  const none = runCli([], { cwd: makeTempDir('empty') });
  assert.equal(none.code, 2);
  assert.match(none.stderr, /입력이 없습니다/);
  const missing = runCli(['--file', 'does-not-exist.json']);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /찾을 수 없습니다/);
  const missingAssets = runCli(['--file', 'examples/good-sample', '--assets', 'nope-assets']);
  assert.equal(missingAssets.code, 2);
  assert.match(missingAssets.stderr, /--assets 디렉터리를 찾을 수 없습니다/);
});

test('CLI: invalid JSON input exits 2 with parse error', () => {
  const tmp = makeTempDir('badjson');
  writeFiles(tmp, { 'broken.json': '{ not json' });
  const r = runCli(['--file', path.join(tmp, 'broken.json')]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /JSON 파싱 실패/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('CLI: --no-html skips SPL-018 in remote (--fixtures) mode', () => {
  const r = runCli(['--app-id', '4197610', '--fixtures', 'examples/fixtures/4197610', '--langs', 'en,ko', '--no-html', '--format', 'json']);
  const j = JSON.parse(r.stdout);
  assert.equal(j.rules.find((x) => x.id === 'SPL-018').status, 'skipped');
});
