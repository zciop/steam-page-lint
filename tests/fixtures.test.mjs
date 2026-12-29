import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runLint, fetchRemote, loadAppDetailsJson } from '../src/api.mjs';
import { ROOT, makeTempDir } from './helpers.mjs';

const FIXTURES_4197610 = path.join(ROOT, 'examples', 'fixtures', '4197610');

test('fixtures 4197610: real appdetails (5 langs) + real Korean store HTML', async () => {
  const result = await runLint({
    cwd: ROOT,
    file: ['examples/fixtures/4197610'],
    langs: ['en', 'ko', 'ja', 'zh-Hans', 'zh-Hant'],
    sourceLang: 'en',
    now: '2026-12-30T00:00:00Z',
  });
  assert.equal(result.appid, 4197610);
  assert.equal(result.sourceLang, 'en');
  assert.deepEqual(result.checkedLangs, ['en', 'ko', 'ja', 'zh-Hans', 'zh-Hant']);
  assert.equal(result.summary.rulesTotal, 28);
  // 20 remote evaluated (SPL-018 runs because the Korean store HTML is present), 8 assets skipped
  assert.equal(result.summary.rulesEvaluated, 20);
  assert.equal(result.summary.skipped, 8);
  assert.equal(result.summary.passed, 17);
  assert.equal(result.summary.failed, 3);
  assert.equal(result.summary.error, 2);
  assert.equal(result.summary.warn, 0);
  assert.equal(result.summary.info, 1);
  assert.equal(result.score, 79);

  const fallback = result.issues.find((i) => i.id === 'SPL-008');
  assert.ok(fallback, 'SPL-008 fallback for Korean');
  assert.equal(fallback.lang, 'ko');
  assert.equal(fallback.severity, 'error');
  const aboutFallback = result.issues.find((i) => i.id === 'SPL-012');
  assert.ok(aboutFallback, 'SPL-012 about fallback for Korean');
  assert.equal(aboutFallback.lang, 'ko');
  const img = result.issues.find((i) => i.id === 'SPL-014');
  assert.equal(img.severity, 'info');

  // SPL-009 must NOT fire: Korean is not listed in supported_languages for this app
  assert.equal(result.issues.some((i) => i.id === 'SPL-009'), false);
  // Japanese / Chinese translations pass
  assert.equal(result.langs.ja.fallback, false);
  assert.equal(result.langs['zh-Hans'].fallback, false);
  assert.equal(result.langs.ko.fallback, true);
  assert.equal(result.langs.en.shortDescriptionLength, 298);
  assert.equal(result.langs.ko.shortDescriptionLength, 298);
  assert.equal(result.langs.en.supportedInTable, true);
  assert.equal(result.langs.ko.supportedInTable, false);
  assert.equal(result.langs.ko.steamLang, 'koreana');
  // SPL-018 languageTable parsed from the real HTML → pass
  const rule18 = result.rules.find((r) => r.id === 'SPL-018');
  assert.equal(rule18.status, 'pass');
  // asset rules are skipped without --assets
  assert.ok(result.rules.filter((r) => r.mode === 'assets').every((r) => r.status === 'skipped'));
});

test('fixtures 4197610: English-only run has no fallback issues but no HTML → SPL-018 skipped', async () => {
  const result = await runLint({
    cwd: ROOT,
    file: ['examples/fixtures/4197610'],
    langs: ['en'],
    now: '2026-12-30T00:00:00Z',
  });
  assert.equal(result.issues.some((i) => i.id === 'SPL-008'), false);
  const r18 = result.rules.find((r) => r.id === 'SPL-018');
  assert.equal(r18.status, 'skipped');
});

test('loadAppDetailsJson unwraps the Steam API response shape', () => {
  const file = path.join(FIXTURES_4197610, '4197610.english.json');
  const { appid, data } = loadAppDetailsJson(file);
  assert.equal(appid, 4197610);
  assert.equal(data.name, 'Librarian: Tidy Up the Arcane Library!');
  assert.equal(data.screenshots.length, 8);
});

test('--app-id with --fixtures works fully offline through fetchRemote', async () => {
  const tmpCache = makeTempDir('cache');
  const res = await fetchRemote({
    appid: 4197610,
    langs: ['en', 'ko', 'ja'],
    fixturesDir: FIXTURES_4197610,
    cacheDir: tmpCache,
    cacheTtlHours: 24,
    delayMs: 0,
    fetchImpl: async () => { throw new Error('network must not be called'); },
  });
  assert.deepEqual(Object.keys(res.dataByLang).sort(), ['en', 'ja', 'ko']);
  assert.ok(res.storePages.ko, 'Korean store HTML loaded from fixture dir');
  assert.equal(res.warnings.length, 0);
  fs.rmSync(tmpCache, { recursive: true, force: true });
});

test('fetchRemote: mocked API + caching + 1s spacing default', async () => {
  const tmpCache = makeTempDir('cache');
  const calls = [];
  const appdata = (name) => ({
    '777': {
      success: true,
      data: {
        steam_appid: 777, type: 'game', name,
        short_description: `A clean short description for ${name}.`,
        detailed_description: `<p>${'About text. '.repeat(20)}</p>`,
        supported_languages: 'English, Korean',
        screenshots: [], movies: [], genres: [],
        release_date: { coming_soon: false, date: 'Nov 20, 2026' },
        pc_requirements: { minimum: 'OS: Windows 10' },
      },
    },
  });
  const html = '<div id="game_area_description"><p>hi</p></div><div id="languageTable"><table><tr><td>English</td></tr></table></div>';
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('appdetails')) return new Response(JSON.stringify(appdata(url.includes('koreana') ? '한국 게임' : 'Test Game')), { status: 200 });
    return new Response(html, { status: 200 });
  };

  const first = await fetchRemote({ appid: 777, langs: ['en', 'ko'], cacheDir: tmpCache, delayMs: 0, fetchImpl });
  assert.equal(calls.length, 4, 'appdetails + html for 2 langs');
  assert.ok(calls[0].includes('appids=777&l=english'));
  assert.ok(calls[1].includes('/app/777/?l=english'));
  assert.ok(calls[2].includes('l=koreana'));
  assert.equal(first.dataByLang.en.name, 'Test Game');
  assert.equal(first.dataByLang.ko.name, '한국 게임');
  assert.ok(fs.existsSync(path.join(tmpCache, '777.english.json')));
  assert.ok(fs.existsSync(path.join(tmpCache, '777.english.html')));

  const second = await fetchRemote({ appid: 777, langs: ['en', 'ko'], cacheDir: tmpCache, delayMs: 0, fetchImpl });
  assert.equal(calls.length, 4, 'second call hits cache, no network');
  assert.equal(second.dataByLang.ko.name, '한국 게임');
  fs.rmSync(tmpCache, { recursive: true, force: true });
});

test('fetchRemote: store HTML failure is non-fatal (rule SPL-018 skipped, not a crash)', async () => {
  const tmpCache = makeTempDir('cache');
  const fetchImpl = async (url) => {
    if (url.includes('appdetails')) {
      return new Response(JSON.stringify({
        '778': { success: true, data: { steam_appid: 778, type: 'game', name: 'X', short_description: 'A clean short description for X.', detailed_description: '<p>hi</p>', supported_languages: 'English', screenshots: [], movies: [], genres: [], release_date: { coming_soon: false, date: 'Nov 20, 2026' }, pc_requirements: { minimum: 'OS' } } },
      }), { status: 200 });
    }
    return new Response('nope', { status: 404 });
  };
  const res = await fetchRemote({ appid: 778, langs: ['en'], cacheDir: tmpCache, delayMs: 0, fetchImpl, retries: 0 });
  assert.ok(res.dataByLang.en);
  assert.equal(res.storePages.en, undefined);
  assert.ok(res.warnings.some((w) => w.includes('store HTML 요청 실패')));
  fs.rmSync(tmpCache, { recursive: true, force: true });
});

test('fetchRemote: appdetails success=false throws a fatal error', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ '999': { success: false } }), { status: 200 });
  await assert.rejects(
    () => fetchRemote({ appid: 999, langs: ['en'], delayMs: 0, fetchImpl }),
    /appdetails 실패: appid 999/,
  );
});
