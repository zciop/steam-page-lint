import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANG_TO_STEAM, STEAM_TO_LANG, normalizeLang, toSteamLang, fromSteamLang,
  parseSupportedLanguages, parseLangList,
} from '../src/api.mjs';

test('langs: CLI code → Steam code mapping (ko→koreana, ja→japanese, zh-Hans→schinese, zh-Hant→tchinese)', () => {
  assert.equal(toSteamLang('ko'), 'koreana');
  assert.equal(toSteamLang('ja'), 'japanese');
  assert.equal(toSteamLang('zh-Hans'), 'schinese');
  assert.equal(toSteamLang('zh-Hant'), 'tchinese');
  assert.equal(toSteamLang('en'), 'english');
  assert.equal(toSteamLang('pt-BR'), 'brazilian');
  assert.equal(LANG_TO_STEAM['es-419'], 'latam');
  assert.equal(STEAM_TO_LANG.koreana, 'ko');
});

test('langs: normalizeLang accepts CLI codes, Steam codes, BCP-47 aliases', () => {
  assert.equal(normalizeLang('ko'), 'ko');
  assert.equal(normalizeLang('koreana'), 'ko');
  assert.equal(normalizeLang('ko-KR'), 'ko');
  assert.equal(normalizeLang('zh-hans'), 'zh-Hans');
  assert.equal(normalizeLang('zh-CN'), 'zh-Hans');
  assert.equal(normalizeLang('zh-tw'), 'zh-Hant');
  assert.equal(normalizeLang('schinese'), 'zh-Hans');
  assert.equal(normalizeLang('pt-br'), 'pt-BR');
  assert.equal(normalizeLang('klingon-ish'), null);
  assert.equal(normalizeLang(''), null);
  assert.equal(normalizeLang(undefined), null);
});

test('langs: parseSupportedLanguages parses the real appdetails HTML string', () => {
  assert.deepEqual(
    parseSupportedLanguages('English, Traditional Chinese, Japanese, Simplified Chinese'),
    ['en', 'zh-Hant', 'ja', 'zh-Hans'],
  );
  assert.deepEqual(
    parseSupportedLanguages('English, Korean, <strong>*</strong>languages with full audio support'),
    ['en', 'ko'],
  );
  assert.deepEqual(parseSupportedLanguages(''), []);
  assert.deepEqual(parseSupportedLanguages(undefined), []);
  assert.deepEqual(parseSupportedLanguages('Spanish - Spain, Spanish - Latin America, Portuguese - Brazil'), ['es', 'es-419', 'pt-BR']);
});

test('langs: parseLangList splits comma/space lists and drops unknown tokens', () => {
  assert.deepEqual(parseLangList('en,ko,ja,zh-Hans'), ['en', 'ko', 'ja', 'zh-Hans']);
  assert.deepEqual(parseLangList(['en', 'koreana', 'nope']), ['en', 'ko']);
  assert.deepEqual(parseLangList('en ko'), ['en', 'ko']);
  assert.deepEqual(parseLangList(null), []);
});

test('langs: fromSteamLang round-trips every mapped language', () => {
  for (const [cli, steam] of Object.entries(LANG_TO_STEAM)) {
    assert.equal(fromSteamLang(steam), cli, `${steam} → ${cli}`);
  }
});
