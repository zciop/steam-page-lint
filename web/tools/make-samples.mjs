// make-samples.mjs — 실제 Steam 데이터에서 데모용 샘플 3종을 만든다.
//
//  · appdetails JSON: 캐시/픽스처 폴더의 {appid}.{steamLang}.json (원본 그대로, 래퍼 유지)
//  · 스토어 HTML: About(#game_area_description)과 언어 표(#languageTable) 블록만 남겨 잘라 낸다
//    → 3개 언어 × 3게임 = 약 2MB → 100KB 이하. 룰 결과는 원본과 동일(compare-engine.mjs 에서 확인).
//
// 실행: node tools/make-samples.mjs
// 출력: samples.json, fixtures/{appid}/appdetails.<lang>.json · store.<lang>.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const LANGS = ['en', 'ko', 'ja', 'zh-Hans'];
const STEAM = { en: 'english', ko: 'koreana', ja: 'japanese', 'zh-Hans': 'schinese' };

// 각 게임의 {appid}.{steamLang}.json · {appid}.{steamLang}.html 캐시가 있는 폴더.
// 기본값은 web/cache/<appid>/ 이고, 환경변수로 바꿀 수 있습니다.
//   SPL_CACHE_4459590=/path/to/cache SPL_CACHE_4427770=/path/to/cache node web/tools/make-samples.mjs
// 캐시를 새로 받으려면: node src/cli.mjs --app-id <appid> --langs en,ko,ja,zh-Hans --format json
const SOURCES = [
  { appid: 4459590, dir: process.env.SPL_CACHE_4459590 || path.join(ROOT, 'cache', '4459590'), note: 'Slotbound — 28룰 전부 통과(100점)' },
  { appid: 4427770, dir: process.env.SPL_CACHE_4427770 || path.join(ROOT, 'cache', '4427770'), note: 'The Falling Skies — 한국어·일본어 번역 폴백(47점)' },
  { appid: 2769870, dir: process.env.SPL_CACHE_2769870 || path.join(ROOT, 'cache', '2769870'), note: 'Pinch N Roll — 3개 언어 전체 폴백(9점)' },
];

function innerById(html, id) {
  const src = String(html || '');
  const openRe = new RegExp(`<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*\\bid\\s*=\\s*["']${id}["'][^>]*>`, 'i');
  const m = openRe.exec(src);
  if (!m) return null;
  const tag = m[1].toLowerCase();
  let depth = 1;
  const tagRe = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
  tagRe.lastIndex = m.index + m[0].length;
  const start = tagRe.lastIndex;
  let t;
  while ((t = tagRe.exec(src)) !== null) {
    if (t[0][1] === '/') depth--; else depth++;
    if (depth === 0) return { open: m[0], inner: src.slice(start, t.index), close: t[0] };
  }
  return { open: m[0], inner: src.slice(start), close: '' };
}

function trimStoreHtml(html, title) {
  const clean = String(html || '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  const about = innerById(clean, 'game_area_description');
  const table = innerById(clean, 'languageTable');
  const parts = [];
  parts.push('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + String(title || '') + '</title></head><body>');
  parts.push('<div class="page_title_area"><div id="appHubAppName">' + String(title || '') + '</div></div>');
  if (about) parts.push(about.open + about.inner.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '') + (about.close || '</div>'));
  if (table) parts.push(table.open + table.inner.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '') + (table.close || '</table>'));
  parts.push('</body></html>');
  return parts.join('\n');
}

const samples = [];
for (const src of SOURCES) {
  const dir = src.dir;
  const langs = {};
  const storePages = {};
  for (const lang of LANGS) {
    const jsonFile = path.join(dir, `${src.appid}.${STEAM[lang]}.json`);
    const htmlFile = path.join(dir, `${src.appid}.${STEAM[lang]}.html`);
    if (!fs.existsSync(jsonFile)) { console.warn('missing', jsonFile); continue; }
    langs[lang] = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    if (fs.existsSync(htmlFile)) {
      const html = fs.readFileSync(htmlFile, 'utf8');
      const name = (langs[lang][String(src.appid)] || {}).data?.name || '';
      storePages[lang] = trimStoreHtml(html, name);
    }
  }
  const first = Object.values(langs)[0];
  const data = first && first[String(src.appid)] ? first[String(src.appid)].data : {};
  const entry = {
    appid: src.appid,
    name: data.name || String(src.appid),
    langs,
    storePages,
    note: src.note,
    fetchedAt: fs.statSync(path.join(dir, `${src.appid}.english.json`)).mtime.toISOString().slice(0, 10),
  };
  samples.push(entry);

  // 픽스처(원본 비교용)
  const fx = path.join(ROOT, 'fixtures', String(src.appid));
  fs.mkdirSync(fx, { recursive: true });
  for (const lang of Object.keys(langs)) {
    fs.writeFileSync(path.join(fx, `appdetails.${lang}.json`), JSON.stringify(langs[lang]), 'utf8');
    if (storePages[lang]) fs.writeFileSync(path.join(fx, `store.${lang}.html`), storePages[lang], 'utf8');
  }
  console.log(`[sample] ${src.appid} ${entry.name} — langs=${Object.keys(langs).join(',')} html=${Object.keys(storePages).join(',')}`);
}

const out = { generatedAt: new Date().toISOString(), langs: LANGS, samples };
fs.writeFileSync(path.join(ROOT, 'samples.json'), JSON.stringify(out), 'utf8');
const size = fs.statSync(path.join(ROOT, 'samples.json')).size;
console.log(`samples.json — ${(size / 1024).toFixed(1)}KB · ${samples.length}종`);
