import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, RULE_MAP, checkBbcode, checkHtmlBalance, parseSupportedLanguages } from '../src/api.mjs';
import { baseData, ctxWith, runRule, runRemote } from './helpers.mjs';

const EN = 'A short and clean English description for testing store rules.';
const KO = '스토어 페이지 규칙을 시험하기 위한 깔끔한 한국어 설명입니다.';

// ---------- registry ----------

test('registry: 28 rules = 20 remote + 8 assets, all unique', () => {
  assert.equal(RULES.length, 28);
  assert.equal(RULES.filter((r) => r.mode === 'remote').length, 20);
  assert.equal(RULES.filter((r) => r.mode === 'assets').length, 8);
  assert.equal(RULE_MAP.size, 28);
  for (const r of RULES) {
    assert.ok(r.title && r.description && r.severity && r.eval, r.id);
  }
});

// ---------- SPL-001 ----------

test('SPL-001: 5 screenshots pass, 4 fail with error', () => {
  assert.equal(runRemote('SPL-001').issues.length, 0);
  const out = runRemote('SPL-001', { screenshots: baseData().screenshots.slice(0, 4) });
  assert.equal(out.issues.length, 1);
  assert.match(out.issues[0].message, /4장/);
  assert.match(out.issues[0].evidence, /screenshots\.length == 4/);
});

// ---------- SPL-002 ----------

test('SPL-002: 1920x1080 and 2560x1440 pass; 640x360 fails; unknown size warns', () => {
  assert.equal(runRemote('SPL-002').issues.length, 0);
  const shots = baseData().screenshots;
  shots[1] = { id: 1, path_full: 'https://cdn.example/ss_1.2560x1440.jpg' };
  assert.equal(runRemote('SPL-002', { screenshots: shots }).issues.length, 0);
  shots[2] = { id: 2, path_full: 'https://cdn.example/ss_2.640x360.jpg' };
  const bad = runRemote('SPL-002', { screenshots: shots });
  assert.equal(bad.issues.length, 1);
  assert.match(bad.issues[0].message, /640×360/);
  const unknown = runRemote('SPL-002', { screenshots: [{ id: 0, path_full: 'https://cdn.example/ss_nosize.jpg' }] });
  assert.equal(unknown.issues.length, 1);
  assert.equal(unknown.issues[0].severity, 'warn');
});

// ---------- SPL-003 ----------

test('SPL-003: duplicate screenshot path warns; distinct passes', () => {
  assert.equal(runRemote('SPL-003').issues.length, 0);
  const shots = baseData().screenshots;
  shots[1] = { ...shots[0], id: 1 };
  const out = runRemote('SPL-003', { screenshots: shots });
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].severity, 'warn');
  assert.match(out.issues[0].message, /#2.*#1/);
});

// ---------- SPL-004 ----------

test('SPL-004: empty or stub short_description fails per lang', () => {
  const dataByLang = {
    en: baseData({ short_description: EN }),
    ko: baseData({ short_description: '' }),
    ja: baseData({ short_description: '短い' }),
    'zh-Hans': baseData({ short_description: '这是一个用于测试的简短中文说明。' }),
  };
  const out = runRule('SPL-004', ctxWith(dataByLang));
  assert.equal(out.issues.length, 2);
  assert.deepEqual(out.issues.map((i) => i.lang), ['ko', 'ja']);
  assert.match(out.issues[0].message, /비어/);
  assert.match(out.issues[1].message, /2자로 너무 짧/);
});

// ---------- SPL-005 ----------

test('SPL-005: 300 chars pass, 301 chars warn', () => {
  assert.equal(runRemote('SPL-005', { short_description: 'a'.repeat(300) }).issues.length, 0);
  const out = runRemote('SPL-005', { short_description: 'a'.repeat(301) });
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].severity, 'warn');
  assert.match(out.issues[0].message, /301자/);
});

// ---------- SPL-006 ----------

test('SPL-006: newline, BBCode and HTML in short_description warn', () => {
  assert.equal(runRemote('SPL-006', { short_description: EN }).issues.length, 0);
  for (const bad of [`${EN}\nsecond line`, `[b]${EN}[/b]`, `<b>${EN}</b>`]) {
    const out = runRemote('SPL-006', { short_description: bad });
    assert.equal(out.issues.length, 1, bad);
    assert.equal(out.issues[0].severity, 'warn');
  }
});

// ---------- SPL-007 ----------

test('SPL-007: time-based copy detected in en/ko/ja/zh', () => {
  assert.equal(runRemote('SPL-007', { short_description: EN }).issues.length, 0);
  const cases = [
    ['en', 'Coming soon: an adventure awaits in the library.'],
    ['ko', '출시 기념 이벤트에 참여하고 특별한 보상을 받으세요.'],
    ['ja', '発売中！ライブラリを片付けよう。'],
    ['zh-Hans', '现已推出，快来体验魔法图书馆的整理之旅。'],
  ];
  for (const [lang, text] of cases) {
    const dataByLang = { en: baseData({ short_description: EN }), [lang]: baseData({ short_description: text }) };
    if (lang === 'en') dataByLang.en.short_description = text;
    const out = runRule('SPL-007', ctxWith(dataByLang));
    assert.equal(out.issues.length, 1, lang);
    assert.equal(out.issues[0].severity, 'warn');
    assert.equal(out.issues[0].lang, lang);
  }
});

// ---------- SPL-008 / SPL-009 ----------

test('SPL-008: target short_description identical to source → fallback error', () => {
  const ctx = ctxWith({ en: baseData({ short_description: EN }), ko: baseData({ short_description: EN }) });
  const out = runRule('SPL-008', ctx);
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].lang, 'ko');
  assert.match(out.issues[0].message, /번역 폴백/);
  const ok = runRule('SPL-008', ctxWith({ en: baseData({ short_description: EN }), ko: baseData({ short_description: KO }) }));
  assert.equal(ok.issues.length, 0);
});

test('SPL-009: supported_languages lists ko yet short_description equals English → error; unlisted ko only triggers SPL-008', () => {
  const ctx = ctxWith({ en: baseData({ short_description: EN }), ko: baseData({ short_description: EN }) });
  const out = runRule('SPL-009', ctx);
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].lang, 'ko');
  assert.match(out.issues[0].message, /supported_languages/);

  const enOnlySupported = baseData({ short_description: EN, supported_languages: 'English, Japanese' });
  const ctx2 = ctxWith({ en: enOnlySupported, ko: baseData({ short_description: EN, supported_languages: 'English, Japanese' }) });
  assert.equal(ctx2.supportedLangs.includes('ko'), false);
  assert.equal(runRule('SPL-009', ctx2).issues.length, 0);
  assert.equal(runRule('SPL-008', ctx2).issues.length, 1);
});

// ---------- SPL-010 ----------

test('SPL-010: URL in short_description warns; clean text passes', () => {
  assert.equal(runRemote('SPL-010', { short_description: EN }).issues.length, 0);
  const a = runRemote('SPL-010', { short_description: `${EN} https://example.com/x` });
  assert.equal(a.issues.length, 1);
  assert.equal(a.issues[0].severity, 'warn');
  const b = runRemote('SPL-010', { short_description: `${EN} www.example.com` });
  assert.equal(b.issues.length, 1);
});

// ---------- SPL-011 ----------

test('SPL-011: BBCode stack parser catches unclosed, stray and improper nesting', () => {
  assert.deepEqual(checkBbcode('[b]x[/b] [url=https://a]link[/url] [list][*]a[*]b[/list]'), []);
  assert.equal(checkBbcode('[b]unclosed').length, 1);
  assert.equal(checkBbcode('stray[/b]').length, 1);
  assert.equal(checkBbcode('[b][i]x[/b][/i]').length, 2);
  assert.deepEqual(checkBbcode('[hr] line [*] bullet'), []);
});

test('SPL-011: HTML balance parser handles void tags and mismatched pairs', () => {
  assert.deepEqual(checkHtmlBalance('<p>a<br>b<img src="x"></p><ul><li>c</li></ul>'), []);
  assert.equal(checkHtmlBalance('<p><b>x</p>').length, 1);
  assert.equal(checkHtmlBalance('<p>x').length, 1);
  assert.equal(checkHtmlBalance('</div>').length, 1);
  assert.equal(checkHtmlBalance('<p>a</p><!-- <div> -->').length, 0);
});

test('SPL-011: runRule flags About tags per language', () => {
  const clean = runRemote('SPL-011', { detailed_description: '<p>fine</p>' });
  assert.equal(clean.issues.length, 0);
  const bad = runRule('SPL-011', ctxWith({
    en: baseData({ detailed_description: '<p>[b]never closed</p>' }),
    ko: baseData({ detailed_description: '<p>괜찮아요</p>' }),
  }));
  assert.equal(bad.issues.length, 1);
  assert.equal(bad.issues[0].lang, 'en');
  assert.match(bad.issues[0].message, /\[b\] 태그가 닫히지 않았습니다/);
  const skipped = runRule('SPL-011', ctxWith({ en: baseData({}) }, { aboutByLang: {} }));
  assert.ok(skipped.skipped);
});

// ---------- SPL-012 ----------

test('SPL-012: identical or empty About in target language → error; translated About passes', () => {
  const enAbout = `<p>${'English about text. '.repeat(40)}</p>`;
  const koAbout = `<p>${'한국어 소개 문단입니다. '.repeat(40)}</p>`;
  assert.equal(runRule('SPL-012', ctxWith({ en: baseData({ detailed_description: enAbout }), ko: baseData({ detailed_description: koAbout }) })).issues.length, 0);
  const same = runRule('SPL-012', ctxWith({ en: baseData({ detailed_description: enAbout }), ko: baseData({ detailed_description: enAbout }) }));
  assert.equal(same.issues.length, 1);
  assert.equal(same.issues[0].lang, 'ko');
  const empty = runRule('SPL-012', ctxWith({ en: baseData({ detailed_description: enAbout }), ko: baseData({ detailed_description: '' }) }));
  assert.equal(empty.issues.length, 1);
  assert.match(empty.issues[0].message, /번역이 없습니다/);
  const noSource = runRule('SPL-012', ctxWith({ en: baseData({ detailed_description: '' }), ko: baseData({ detailed_description: '<p>x</p>' }) }));
  assert.ok(noSource.skipped);
});

// ---------- SPL-013 / SPL-014 ----------

test('SPL-013: About under 600 chars warns, 600 passes', () => {
  const short = runRule('SPL-013', ctxWith({ en: baseData({ detailed_description: '<p>too short</p>' }) }));
  assert.equal(short.issues.length, 1);
  assert.equal(short.issues[0].severity, 'warn');
  assert.match(short.issues[0].message, /9자/);
  const ok = runRule('SPL-013', ctxWith({ en: baseData({ detailed_description: `<p>${'x'.repeat(600)}</p>` }) }));
  assert.equal(ok.issues.length, 0);
});

test('SPL-014: no About images → info finding; image present passes', () => {
  const none = runRule('SPL-014', ctxWith({ en: baseData({ detailed_description: '<p>text only</p>' }) }));
  assert.equal(none.issues.length, 1);
  assert.equal(none.issues[0].severity, 'info');
  const withImg = runRule('SPL-014', ctxWith({ en: baseData({ detailed_description: '<p><img src="extras/a.jpg"></p>' }) }));
  assert.equal(withImg.issues.length, 0);
});

// ---------- SPL-015 ----------

test('SPL-015: empty requirements fail, non-empty pass, mac-only game passes with mac minimum', () => {
  const bad = runRemote('SPL-015', { pc_requirements: { minimum: '' } });
  assert.equal(bad.issues.length, 1);
  const emptyHtml = runRemote('SPL-015', { pc_requirements: { minimum: '<strong></strong>' } });
  assert.equal(emptyHtml.issues.length, 1);
  assert.equal(runRemote('SPL-015').issues.length, 0);
  const macOnly = runRemote('SPL-015', {
    platforms: { windows: false, mac: true, linux: false },
    pc_requirements: { minimum: '' },
    mac_requirements: { minimum: 'macOS 13' },
  });
  assert.equal(macOnly.issues.length, 0);
});

// ---------- SPL-016 / SPL-017 ----------

test('SPL-016: empty genres warn; one genre passes', () => {
  assert.equal(runRemote('SPL-016').issues.length, 0);
  const out = runRemote('SPL-016', { genres: [] });
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].severity, 'warn');
});

test('SPL-017: coming_soon contradictions warn (past date, missing date, released but TBA)', () => {
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: false, date: 'Nov 20, 2026' } }).issues.length, 0);
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: true, date: 'Mar 15, 2027' } }).issues.length, 0);
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: true, date: 'Jan 1, 2020' } }).issues.length, 1);
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: true, date: 'TBA' } }).issues.length, 1);
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: true, date: '' } }).issues.length, 1);
  assert.equal(runRemote('SPL-017', { release_date: { coming_soon: false, date: 'Coming soon' } }).issues.length, 1);
});

// ---------- SPL-018 ----------

test('SPL-018: languageTable present passes, missing warns, no HTML → skipped', () => {
  const html = '<div id="languageTable"><table><tr><th>lang</th></tr><tr><td>English</td></tr></table></div>';
  const ok = runRule('SPL-018', ctxWith({ en: baseData() }, { storePages: { en: html } }));
  assert.equal(ok.issues.length, 0);
  const missing = runRule('SPL-018', ctxWith({ en: baseData() }, { storePages: { ko: '<html><body>no table</body></html>' } }));
  assert.equal(missing.issues.length, 1);
  assert.equal(missing.issues[0].lang, 'ko');
  assert.equal(missing.issues[0].severity, 'warn');
  const skipped = runRule('SPL-018', ctxWith({ en: baseData() }));
  assert.ok(skipped.skipped);
});

// ---------- SPL-019 / SPL-020 ----------

test('SPL-019: no movies → info; one movie passes', () => {
  assert.equal(runRemote('SPL-019').issues.length, 0);
  const out = runRemote('SPL-019', { movies: [] });
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].severity, 'info');
});

test('SPL-020: paid without price_overview → info; free game passes', () => {
  assert.equal(runRemote('SPL-020').issues.length, 0);
  const out = runRemote('SPL-020', { price_overview: undefined });
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].severity, 'info');
  assert.equal(runRemote('SPL-020', { price_overview: undefined, is_free: true }).issues.length, 0);
});

// ---------- supported_languages helper shared with SPL-009 ----------

test('SPL-009: parseSupportedLanguages marks real 4197610 as NOT supporting Korean', () => {
  const supported = parseSupportedLanguages('English, Traditional Chinese, Japanese, Simplified Chinese');
  assert.equal(supported.includes('ko'), false);
  assert.equal(supported.includes('ja'), true);
  assert.equal(supported.includes('zh-Hans'), true);
  assert.equal(supported.includes('zh-Hant'), true);
});
