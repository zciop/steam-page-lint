// serve.mjs — 로컬 프록시 + 정적 서버 (의존성 0).
//  · public/steam-page-lint-audit.html 을 http://127.0.0.1:8770/ 으로 서빙
//  · /api/audit?appid=4459590&langs=en,ko,ja,zh-Hans → Steam appdetails(언어별) + 상점 HTML 을 대신 받아 JSON 으로
//  · --fixtures <dir> 를 주면 네트워크 대신 로컬 캐시({appid}.{steamLang}.json/.html)를 읽는다(오프라인 테스트)
//  · 요청 간 1초 간격 · 24시간 디스크 캐시 · 429/5xx 재시도 2회 (CLI와 같은 예절)
//
// 실행: node serve.mjs            (기본 http://127.0.0.1:8770)
//       node serve.mjs --fixtures /path/to/cache --port 8771
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toSteamLang, normalizeLang } from './vendor/langs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const CACHE = path.join(HERE, '.proxy-cache');
const UA = 'steam-page-lint-web/0.2.0 (+https://github.com/zciop/steam-page-lint)';
const API = 'https://store.steampowered.com/api/appdetails';
const STORE = 'https://store.steampowered.com/app';
const API_LANGS = ['en', 'ko', 'ja', 'zh-Hans'];

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PORT = Number(argOf('--port', 8770));
const FIXTURES = argOf('--fixtures', null);
const TTL_MS = Number(argOf('--ttl-hours', 24)) * 3600 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequestAt = 0;

function cachePath(appid, steamLang, ext) {
  return path.join(CACHE, `${appid}.${steamLang}.${ext}`);
}
function readFresh(file) {
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs <= TTL_MS) return fs.readFileSync(file, 'utf8');
  } catch { /* miss */ }
  return null;
}
async function politeFetch(url) {
  const wait = 1000 - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json,text/html;q=0.9,*/*;q=0.5' }, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { fatal: true });
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (e.fatal) break;
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function loadLang(appid, lang) {
  const steamLang = toSteamLang(lang);
  const fxJson = FIXTURES && path.join(FIXTURES, `${appid}.${steamLang}.json`);
  const fxHtml = FIXTURES && path.join(FIXTURES, `${appid}.${steamLang}.html`);

  let jsonText = null;
  let html = null;
  if (FIXTURES) {
    if (!fs.existsSync(fxJson)) throw Object.assign(new Error(`fixture 없음: ${appid}.${steamLang}.json`), { code: 'NOFIX' });
    jsonText = fs.readFileSync(fxJson, 'utf8');
    if (fs.existsSync(fxHtml)) html = fs.readFileSync(fxHtml, 'utf8');
  } else {
    fs.mkdirSync(CACHE, { recursive: true });
    jsonText = readFresh(cachePath(appid, steamLang, 'json'));
    if (!jsonText) {
      jsonText = await politeFetch(`${API}?appids=${appid}&l=${steamLang}&cc=us`);
      fs.writeFileSync(cachePath(appid, steamLang, 'json'), jsonText, 'utf8');
    }
    html = readFresh(cachePath(appid, steamLang, 'html'));
    if (!html) {
      try {
        html = await politeFetch(`${STORE}/${appid}/?l=${steamLang}&cc=us`);
        fs.writeFileSync(cachePath(appid, steamLang, 'html'), html, 'utf8');
      } catch {
        html = null;
      }
    }
  }
  const json = JSON.parse(jsonText);
  const entry = json[String(appid)];
  if (!entry || entry.success !== true || !entry.data) {
    throw Object.assign(new Error(`appdetails 실패: appid ${appid} (l=${steamLang})`), { code: 'NOTFOUND' });
  }
  return { data: entry.data, html };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/api/audit') {
    const appid = url.searchParams.get('appid') || '';
    if (!/^\d{1,10}$/.test(appid)) {
      res.writeHead(400, { 'Content-Type': MIME['.json'] });
      res.end(JSON.stringify({ error: 'bad_appid' }));
      return;
    }
    const langs = (url.searchParams.get('langs') || API_LANGS.join(',')).split(',').map((l) => normalizeLang(l)).filter(Boolean);
    try {
      const dataByLang = {};
      const storePages = {};
      for (const lang of langs) {
        const { data, html } = await loadLang(appid, lang);
        dataByLang[lang] = data;
        if (html) storePages[lang] = html;
      }
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ appid, source: FIXTURES ? 'fixtures' : 'steam', dataByLang, storePages }));
    } catch (e) {
      res.writeHead(e.code === 'NOTFOUND' ? 404 : 502, { 'Content-Type': MIME['.json'] });
      res.end(JSON.stringify({ error: e.code || 'fetch_failed', detail: String(e.message || e) }));
    }
    return;
  }
  const rel = url.pathname === '/' ? '/steam-page-lint-audit.html' : url.pathname;
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^([.][.][/\\])+/, ''));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found — public/steam-page-lint-audit.html 을 먼저 빌드하세요 (node build.mjs)');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`steam-page-lint-web → http://127.0.0.1:${PORT}/  (${FIXTURES ? 'fixtures: ' + FIXTURES : 'live Steam API · 1s 간격 · 24h 캐시'})`);
});
