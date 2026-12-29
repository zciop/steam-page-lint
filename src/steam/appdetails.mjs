// appdetails.mjs — load Steam appdetails data from local files or the public API.
import fs from 'node:fs';
import path from 'node:path';
import { fromSteamLang, normalizeLang, toSteamLang } from '../langs.mjs';

export const USER_AGENT = 'steam-page-lint/0.1.0 (+https://github.com/zciop/steam-page-lint)';
export const API_BASE = 'https://store.steampowered.com/api/appdetails';
export const STORE_BASE = 'https://store.steampowered.com/app';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Unwrap `{ "<appid>": { success: true, data: {...} } }` → data object. */
export function unwrapAppDetails(json, appid) {
  if (!json || typeof json !== 'object') return null;
  if (json.data && typeof json.data === 'object') return json.data;
  const keys = Object.keys(json);
  for (const k of keys) {
    const v = json[k];
    if (v && typeof v === 'object' && v.success === true && v.data && typeof v.data === 'object') {
      if (appid === undefined || appid === null || String(k) === String(appid)) return v.data;
    }
  }
  if (json.steam_appid) return json;
  return null;
}

/**
 * Load a local JSON file that may be:
 *  - a raw Steam API response (`{ "<appid>": { success, data } }`),
 *  - a wrapper `{ data: {...} }`, or
 *  - a bare appdetails `data` object.
 * Returns { appid, data }.
 */
export function loadAppDetailsJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  let json;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    throw Object.assign(new Error(`JSON 파싱 실패: ${filePath} — ${e.message}`), { code: 'PARSE' });
  }
  let appid = null;
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    for (const k of Object.keys(json)) {
      const v = json[k];
      if (/^\d+$/.test(k) && v && typeof v === 'object' && v.data) appid = Number(k);
      if (k === 'appid' && json.langs) appid = Number(json.appid);
    }
  }
  const data = unwrapAppDetails(json);
  if (!data) {
    throw Object.assign(new Error(`appdetails 데이터를 찾을 수 없습니다: ${filePath}`), { code: 'PARSE' });
  }
  if (data.steam_appid) appid = Number(data.steam_appid);
  return { appid, data };
}

/**
 * Load an appdetails fixture directory.
 * Recognized file names (lang may be a CLI code or a Steam code):
 *   appdetails.<lang>.json · <appid>.<steamLang>.json · <lang>.json
 *   store.<lang>.html · <appid>.<steamLang>.html · page-<appid>.<lang>.html
 *   bundle.json / appdetails.json → { appid, langs: { ko: data }, storePages: { ko: html } }
 * Returns { appid, dataByLang, storePages }.
 */
export function loadAppDetailsDir(dir, { appidHint = null, langs = null } = {}) {
  const files = fs.readdirSync(dir).sort();
  const dataByLang = {};
  const storePages = {};
  let appid = appidHint ? Number(appidHint) : null;

  const langFromToken = (tok) => normalizeLang(tok) || fromSteamLang(tok);

  for (const file of files) {
    const abs = path.join(dir, file);
    const lower = file.toLowerCase();
    if (lower.endsWith('.json')) {
      if (/^(bundle|appdetails)\.json$/.test(lower)) {
        const json = JSON.parse(fs.readFileSync(abs, 'utf8'));
        if (json.appid) appid = Number(json.appid);
        for (const [k, v] of Object.entries(json.langs || {})) {
          const code = langFromToken(k);
          if (code) dataByLang[code] = unwrapAppDetails(v) || v;
        }
        for (const [k, v] of Object.entries(json.storePages || {})) {
          const code = langFromToken(k);
          if (code) storePages[code] = String(v);
        }
        continue;
      }
      let m = /^appdetails\.([A-Za-z-]+)\.json$/.exec(file);
      if (!m) m = /^(\d+)\.([A-Za-z-]+)\.json$/.exec(file);
      let langTok = null;
      if (m) {
        if (m.length === 3) { appid = appid || Number(m[1]); langTok = m[2]; }
        else langTok = m[1];
      } else {
        m = /^([A-Za-z-]+)\.json$/.exec(file);
        if (m) langTok = m[1];
      }
      if (!langTok) continue;
      const code = langFromToken(langTok);
      if (!code) continue;
      const { appid: fileAppid, data } = loadAppDetailsJson(abs);
      appid = appid || fileAppid;
      dataByLang[code] = data;
    } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      let m = /^store\.([A-Za-z-]+)\.(?:html|htm)$/.exec(file);
      let langTok = null;
      if (!m) m = /^(\d+)\.([A-Za-z-]+)\.(?:html|htm)$/.exec(file);
      if (m && m.length === 3) { appid = appid || Number(m[1]); langTok = m[2]; }
      else if (m) langTok = m[1];
      if (!langTok) m = /^page-\d+\.([A-Za-z-]+)\.(?:html|htm)$/.exec(file);
      if (!langTok && m) langTok = m[1];
      if (!langTok) m = /^([A-Za-z-]+)\.(?:html|htm)$/.exec(file);
      if (!langTok && m) langTok = m[1];
      if (!langTok) continue;
      const code = langFromToken(langTok);
      if (!code) continue;
      storePages[code] = fs.readFileSync(abs, 'utf8');
    }
  }

  const wanted = langs && langs.length ? langs : null;
  const filtered = {};
  const filteredPages = {};
  for (const [l, d] of Object.entries(dataByLang)) {
    if (!wanted || wanted.includes(l)) filtered[l] = d;
  }
  for (const [l, h] of Object.entries(storePages)) {
    if (!wanted || wanted.includes(l)) filteredPages[l] = h;
  }
  return { appid, dataByLang: filtered, storePages: filteredPages };
}

function cacheFile(cacheDir, appid, steamLang, ext) {
  return path.join(cacheDir, `${appid}.${steamLang}.${ext}`);
}

function isFresh(file, ttlMs) {
  try {
    const st = fs.statSync(file);
    return ttlMs > 0 && Date.now() - st.mtimeMs <= ttlMs;
  } catch {
    return false;
  }
}

async function fetchWithRetry(url, { fetchImpl, headers, retries = 2, delayMs = 1000 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, { headers, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        throw Object.assign(new Error(`HTTP ${res.status} — ${url}`), { fatal: true });
      }
      return res;
    } catch (e) {
      lastErr = e;
      if (e.fatal) break;
      if (attempt < retries) await sleep(delayMs * (attempt + 1));
    }
  }
  throw lastErr;
}

/**
 * Fetch (or read from a cached/fixture dir) appdetails + store HTML for every
 * requested language. Requests are spaced by `delayMs` (default 1000 ms).
 *
 * Returns { appid, dataByLang, storePages, warnings: [] }.
 */
export async function fetchRemote({
  appid,
  langs,
  cacheDir = null,
  cacheTtlHours = 24,
  fixturesDir = null,
  fetchHtml = true,
  delayMs = 1000,
  fetchImpl = globalThis.fetch,
  log = () => {},
} = {}) {
  const dataByLang = {};
  const storePages = {};
  const warnings = [];
  const ttlMs = cacheTtlHours * 3600 * 1000;
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json,text/html;q=0.9,*/*;q=0.5' };
  if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  let networkCalls = 0;

  for (const lang of langs) {
    const steamLang = toSteamLang(lang);
    let data = null;

    // 1) offline fixture dir (no network)
    if (fixturesDir) {
      const candidates = [
        path.join(fixturesDir, `${appid}.${steamLang}.json`),
        path.join(fixturesDir, `appdetails.${lang}.json`),
        path.join(fixturesDir, `${appid}.${lang}.json`),
      ];
      const hit = candidates.find((f) => fs.existsSync(f));
      if (hit) {
        data = loadAppDetailsJson(hit).data;
      } else {
        warnings.push(`fixture 없음: ${appid}.${steamLang}.json (${lang}) — 건너뜁니다`);
        continue;
      }
    }

    // 2) cache
    if (!data && !fixturesDir && cacheDir) {
      const cf = cacheFile(cacheDir, appid, steamLang, 'json');
      if (isFresh(cf, ttlMs)) data = loadAppDetailsJson(cf).data;
    }

    // 3) network
    if (!data) {
      if (typeof fetchImpl !== 'function') {
        throw Object.assign(new Error('fetch API를 사용할 수 없습니다 (Node ≥ 18 필요)'), { code: 'NETWORK' });
      }
      if (networkCalls > 0) await sleep(delayMs);
      networkCalls++;
      const url = `${API_BASE}?appids=${appid}&l=${steamLang}&cc=us`;
      log(`fetch appdetails ${appid} l=${steamLang}`);
      const res = await fetchWithRetry(url, { fetchImpl, headers, delayMs });
      const json = await res.json();
      const entry = json && json[String(appid)];
      if (!entry || entry.success !== true || !entry.data) {
        throw Object.assign(new Error(`appdetails 실패: appid ${appid} (l=${steamLang}) — success=false`), { code: 'NOT_FOUND' });
      }
      data = entry.data;
      if (cacheDir) fs.writeFileSync(cacheFile(cacheDir, appid, steamLang, 'json'), JSON.stringify(json), 'utf8');
    }
    dataByLang[lang] = data;

    // store page HTML (non-fatal — some rules are skipped when it is missing)
    if (fetchHtml) {
      let html = null;
      if (fixturesDir) {
        const candidates = [
          path.join(fixturesDir, `${appid}.${steamLang}.html`),
          path.join(fixturesDir, `store.${lang}.html`),
          path.join(fixturesDir, `page-${appid}.${lang}.html`),
        ];
        const hit = candidates.find((f) => fs.existsSync(f));
        if (hit) html = fs.readFileSync(hit, 'utf8');
      }
      if (!html && !fixturesDir && cacheDir) {
        const cf = cacheFile(cacheDir, appid, steamLang, 'html');
        if (isFresh(cf, ttlMs)) html = fs.readFileSync(cf, 'utf8');
      }
      if (!html && !fixturesDir) {
        if (typeof fetchImpl !== 'function') {
          warnings.push(`store HTML을 불러올 수 없습니다 (${lang}) — 해당 언어 HTML 기반 룰은 건너뜁니다`);
        } else {
          if (networkCalls > 0) await sleep(delayMs);
          networkCalls++;
          const url = `${STORE_BASE}/${appid}/?l=${steamLang}&cc=us`;
          log(`fetch store page ${appid} l=${steamLang}`);
          try {
            const res = await fetchWithRetry(url, { fetchImpl, headers, delayMs, retries: 1 });
            html = await res.text();
            if (cacheDir) fs.writeFileSync(cacheFile(cacheDir, appid, steamLang, 'html'), html, 'utf8');
          } catch (e) {
            warnings.push(`store HTML 요청 실패 (${lang}): ${e.message}`);
            html = null;
          }
        }
      }
      if (html) storePages[lang] = html;
    }
  }

  return { appid, dataByLang, storePages, warnings };
}
