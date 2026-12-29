// config.mjs — .steam-page-lint.json loading and defaults.
import fs from 'node:fs';
import path from 'node:path';
import { normalizeLang, parseLangList } from './langs.mjs';

export const CONFIG_FILENAME = '.steam-page-lint.json';
export const SEVERITIES = ['error', 'warn', 'info', 'off'];

export const DEFAULT_CONFIG = {
  appid: null,
  langs: ['en', 'ko', 'ja', 'zh-Hans'],
  sourceLang: 'en',
  assetsDir: null,
  ignore: [],
  severity: {},
  cacheTtlHours: 24,
  cacheDir: '.steam-page-lint-cache',
  failOn: 'error',
  format: 'text',
  output: null,
  fetchHtml: true,
  delayMs: 1000,
};

export function normalizeSeverity(value) {
  const v = String(value ?? '').toLowerCase();
  if (v === 'warning') return 'warn';
  if (v === 'error' || v === 'warn' || v === 'info' || v === 'off') return v;
  return null;
}

export function resolveConfig(raw = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...raw };
  if (raw.langs !== undefined) cfg.langs = parseLangList(raw.langs);
  if (raw.sourceLang !== undefined) cfg.sourceLang = normalizeLang(raw.sourceLang) || String(raw.sourceLang);
  if (!Array.isArray(cfg.ignore)) cfg.ignore = cfg.ignore ? [String(cfg.ignore)] : [];
  const sev = {};
  for (const [id, v] of Object.entries(raw.severity || {})) {
    const s = normalizeSeverity(v);
    if (s) sev[id.toUpperCase()] = s;
  }
  cfg.severity = sev;
  if (raw.appid !== undefined && raw.appid !== null) cfg.appid = String(raw.appid);
  if (raw.cacheTtlHours !== undefined) cfg.cacheTtlHours = Number(raw.cacheTtlHours);
  if (raw.delayMs !== undefined) cfg.delayMs = Number(raw.delayMs);
  return cfg;
}

export function loadConfigFile(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    throw Object.assign(new Error(`설정 파일을 읽을 수 없습니다: ${filePath}`), { code: 'CONFIG' });
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw Object.assign(new Error(`설정 JSON 파싱 실패: ${filePath} — ${e.message}`), { code: 'CONFIG' });
  }
  return resolveConfig(json);
}

export function findConfigFile(cwd) {
  const p = path.join(cwd, CONFIG_FILENAME);
  return fs.existsSync(p) ? p : null;
}
