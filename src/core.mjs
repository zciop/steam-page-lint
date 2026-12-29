// core.mjs — orchestration: load inputs, evaluate the 28 rules, score, summarize.
import fs from 'node:fs';
import path from 'node:path';
import { RULES, RULE_MAP } from './rules/index.mjs';
import { resolveConfig } from './config.mjs';
import { normalizeLang, parseSupportedLanguages, toSteamLang, langLabel } from './langs.mjs';
import {
  loadAppDetailsJson, loadAppDetailsDir, fetchRemote,
} from './steam/appdetails.mjs';
import { extractAboutHtml, countImages, stripHtml } from './steam/storepage.mjs';
import { scanAssets } from './rules/assets.mjs';

export const VERSION = '0.1.0';
export const SCORE_WEIGHTS = { error: 10, warn: 3, info: 1 };

export function computeScore(counts) {
  const raw = 100 - ((counts.errors || 0) * SCORE_WEIGHTS.error
    + (counts.warnings || 0) * SCORE_WEIGHTS.warn
    + (counts.infos || 0) * SCORE_WEIGHTS.info);
  return Math.max(0, Math.min(100, raw));
}

function usageError(message) {
  return Object.assign(new Error(message), { code: 'USAGE' });
}

function normalizeOptions(input = {}) {
  const cfg = resolveConfig(input.config || {});
  const opts = { ...cfg };
  const keys = [
    'appid', 'langs', 'sourceLang', 'assetsDir', 'ignore', 'severity', 'cacheTtlHours',
    'cacheDir', 'failOn', 'format', 'output', 'fetchHtml', 'delayMs', 'file', 'html', 'lang',
    'fixtures', 'now', 'fetchImpl', 'log', 'cwd',
  ];
  for (const k of keys) {
    if (input[k] !== undefined && input[k] !== null) opts[k] = input[k];
  }
  if (typeof opts.langs === 'string') opts.langs = opts.langs.split(/[,\s]+/).filter(Boolean);
  opts.langs = (opts.langs || []).map((l) => normalizeLang(l)).filter(Boolean);
  opts.sourceLang = normalizeLang(opts.sourceLang) || opts.sourceLang || 'en';
  if (opts.appid !== null && opts.appid !== undefined) opts.appid = String(opts.appid);
  if (!Array.isArray(opts.file)) opts.file = opts.file ? [opts.file] : [];
  if (!Array.isArray(opts.html)) opts.html = opts.html ? [opts.html] : [];
  const sev = {};
  for (const [id, v] of Object.entries(opts.severity || {})) {
    const s = String(v).toLowerCase();
    sev[id.toUpperCase()] = s === 'warning' ? 'warn' : s;
  }
  opts.severity = sev;
  return opts;
}

/** Load all local inputs referenced by --file (path, directory, or lang=path). */
function loadLocalFiles(opts, warnings) {
  const dataByLang = {};
  const storePages = {};
  let appid = opts.appid || null;
  const singleFileLangs = [];

  for (const entry of opts.file) {
    const eq = /^([A-Za-z][A-Za-z0-9-]*)=(.+)$/.exec(entry);
    if (eq && normalizeLang(eq[1])) {
      const lang = normalizeLang(eq[1]);
      const p = path.resolve(opts.cwd || process.cwd(), eq[2]);
      if (!fs.existsSync(p)) throw usageError(`파일을 찾을 수 없습니다: ${p}`);
      if (/\.html?$/i.test(p)) {
        storePages[lang] = fs.readFileSync(p, 'utf8');
      } else {
        const { appid: a, data } = loadAppDetailsJson(p);
        appid = appid || (a ? String(a) : null);
        dataByLang[lang] = data;
      }
      continue;
    }
    const p = path.resolve(opts.cwd || process.cwd(), entry);
    if (!fs.existsSync(p)) throw usageError(`경로를 찾을 수 없습니다: ${p}`);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      const loaded = loadAppDetailsDir(p, { appidHint: appid, langs: opts.langs });
      if (loaded.appid) appid = String(loaded.appid);
      Object.assign(dataByLang, loaded.dataByLang);
      Object.assign(storePages, loaded.storePages);
    } else if (/\.html?$/i.test(p)) {
      const lang = opts.lang ? normalizeLang(opts.lang) : opts.sourceLang;
      storePages[lang || opts.sourceLang] = fs.readFileSync(p, 'utf8');
    } else {
      const { appid: a, data } = loadAppDetailsJson(p);
      if (a) appid = appid || String(a);
      singleFileLangs.push({ data, appid: a ? String(a) : null });
    }
  }

  for (const item of singleFileLangs) {
    // language: explicit --lang, else the only requested lang, else sourceLang
    const lang = opts.lang
      ? normalizeLang(opts.lang)
      : (opts.langs.length === 1 ? opts.langs[0] : opts.sourceLang);
    dataByLang[lang || 'en'] = item.data;
  }

  for (const entry of opts.html) {
    const m = /^([A-Za-z][A-Za-z0-9-]*)=(.+)$/.exec(entry);
    if (!m || !normalizeLang(m[1])) continue;
    const p = path.resolve(opts.cwd || process.cwd(), m[2]);
    if (!fs.existsSync(p)) throw usageError(`HTML 파일을 찾을 수 없습니다: ${p}`);
    storePages[normalizeLang(m[1])] = fs.readFileSync(p, 'utf8');
  }

  if (Object.keys(dataByLang).length === 0 && Object.keys(storePages).length === 0) {
    warnings.push('로컬 입력에서 appdetails 데이터를 찾지 못했습니다');
  }
  return { appid, dataByLang, storePages };
}

function detectAppid(dataByLang) {
  for (const d of Object.values(dataByLang)) {
    if (d && d.steam_appid) return String(d.steam_appid);
  }
  return null;
}

/**
 * Run the linter.
 * @returns {Promise<object>} result object (see README "JSON output").
 */
export async function runLint(input = {}) {
  const opts = normalizeOptions(input);
  const warnings = [];
  const log = opts.log || (() => {});

  let appid = opts.appid || null;
  let dataByLang = {};
  let storePages = {};

  if (opts.file.length > 0) {
    const loaded = loadLocalFiles(opts, warnings);
    appid = opts.appid || loaded.appid || null;
    dataByLang = loaded.dataByLang;
    storePages = loaded.storePages;
  } else if (appid) {
    if (opts.langs.length === 0) opts.langs = ['en'];
    const remote = await fetchRemote({
      appid,
      langs: opts.langs,
      cacheDir: opts.cacheDir && opts.cacheDir !== 'none' ? path.resolve(opts.cwd || process.cwd(), opts.cacheDir) : null,
      cacheTtlHours: opts.cacheTtlHours,
      fixturesDir: opts.fixtures ? path.resolve(opts.cwd || process.cwd(), opts.fixtures) : null,
      fetchHtml: opts.fetchHtml !== false,
      delayMs: opts.delayMs,
      fetchImpl: opts.fetchImpl || globalThis.fetch,
      log,
    });
    dataByLang = remote.dataByLang;
    storePages = remote.storePages;
    warnings.push(...remote.warnings);
  }

  const hasAppData = Object.keys(dataByLang).length > 0;
  const hasStoreHtml = Object.keys(storePages).length > 0;

  let assets = null;
  if (opts.assetsDir) {
    const dir = path.resolve(opts.cwd || process.cwd(), opts.assetsDir);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      throw usageError(`--assets 디렉터리를 찾을 수 없습니다: ${dir}`);
    }
    assets = scanAssets(dir);
  }

  if (!hasAppData && !hasStoreHtml && !assets) {
    throw usageError('검사할 입력이 없습니다 — --app-id, --file 또는 --assets 중 하나를 지정하세요.');
  }

  if (!appid) appid = detectAppid(dataByLang);

  // languages: requested ones that have data, plus any extra data languages
  const dataLangs = Object.keys(dataByLang);
  let langs = opts.langs.filter((l) => dataByLang[l]);
  for (const l of dataLangs) if (!langs.includes(l)) langs.push(l);
  const sourceLang = dataByLang[opts.sourceLang] ? opts.sourceLang : (langs[0] || opts.sourceLang);

  // supported_languages (from source data, falling back to any data)
  let supportedLangs = [];
  for (const l of [sourceLang, ...langs]) {
    const d = dataByLang[l];
    if (d && d.supported_languages) {
      supportedLangs = parseSupportedLanguages(d.supported_languages);
      break;
    }
  }

  // About HTML per language: store page #game_area_description first, then appdetails
  const aboutByLang = {};
  for (const lang of langs) {
    const page = storePages[lang] ? extractAboutHtml(storePages[lang]) : null;
    const data = dataByLang[lang];
    const about = page || (data && (data.detailed_description || data.about_the_game)) || null;
    if (about) aboutByLang[lang] = about;
  }
  // store pages may exist for languages without appdata
  for (const [lang, html] of Object.entries(storePages)) {
    if (!aboutByLang[lang]) {
      const about = extractAboutHtml(html);
      if (about) aboutByLang[lang] = about;
    }
  }

  const now = opts.now ? new Date(opts.now) : new Date();
  const ctx = {
    appid, langs, sourceLang, dataByLang, storePages, aboutByLang, supportedLangs, assets, now,
    hasAppData, hasStoreHtml, sourceData: dataByLang[sourceLang] || dataByLang[langs[0]] || null,
  };

  // evaluate rules in registry order
  const issues = [];
  const rules = [];
  const ignoreSet = new Set((opts.ignore || []).map((s) => String(s).toUpperCase()));
  const langOrder = new Map(langs.map((l, i) => [l, i]));

  for (const rule of RULES) {
    const base = {
      id: rule.id,
      title: rule.title,
      description: rule.description,
      mode: rule.mode,
      reference: rule.reference || '',
    };
    if (ignoreSet.has(rule.id)) {
      rules.push({ ...base, status: 'ignored', severity: opts.severity[rule.id] || rule.severity, issues: 0 });
      continue;
    }
    if (opts.severity[rule.id] === 'off') {
      rules.push({ ...base, status: 'disabled', severity: 'off', issues: 0 });
      continue;
    }
    if (rule.mode === 'remote' && !hasAppData) {
      rules.push({ ...base, status: 'skipped', severity: opts.severity[rule.id] || rule.severity, issues: 0, skippedReason: 'appdetails 데이터 없음' });
      continue;
    }
    if (rule.mode === 'assets' && !assets) {
      rules.push({ ...base, status: 'skipped', severity: opts.severity[rule.id] || rule.severity, issues: 0, skippedReason: '--assets 디렉터리 미지정' });
      continue;
    }
    let out;
    try {
      out = rule.eval(ctx) || { issues: [] };
    } catch (e) {
      throw Object.assign(new Error(`룰 ${rule.id} 평가 실패: ${e.message}`), { code: 'RULE' });
    }
    if (out.skipped) {
      rules.push({ ...base, status: 'skipped', severity: opts.severity[rule.id] || rule.severity, issues: 0, skippedReason: out.skipped });
      continue;
    }
    const ruleIssues = (out.issues || []).map((i) => {
      const sev = opts.severity[rule.id] || i.severity || rule.severity;
      const issue = {
        id: rule.id,
        severity: sev,
        ...(i.lang !== undefined ? { lang: i.lang } : {}),
        message: i.message,
        evidence: i.evidence || '',
      };
      if (i.file) issue.file = i.file;
      if (i.suggestion) issue.suggestion = i.suggestion;
      return issue;
    });
    issues.push(...ruleIssues);
    rules.push({
      ...base,
      status: ruleIssues.length ? 'fail' : 'pass',
      severity: opts.severity[rule.id] || rule.severity,
      issues: ruleIssues.length,
    });
  }

  const ruleIndex = new Map(RULES.map((r, i) => [r.id, i]));
  issues.sort((a, b) => {
    const ra = ruleIndex.get(a.id) ?? 999;
    const rb = ruleIndex.get(b.id) ?? 999;
    if (ra !== rb) return ra - rb;
    const la = langOrder.has(a.lang) ? langOrder.get(a.lang) : -1;
    const lb = langOrder.has(b.lang) ? langOrder.get(b.lang) : -1;
    if (la !== lb) return la - lb;
    return String(a.file || '').localeCompare(String(b.file || ''));
  });

  const counts = { errors: 0, warnings: 0, infos: 0 };
  for (const i of issues) {
    if (i.severity === 'error') counts.errors++;
    else if (i.severity === 'warn') counts.warnings++;
    else counts.infos++;
  }
  const passed = rules.filter((r) => r.status === 'pass').length;
  const failed = rules.filter((r) => r.status === 'fail').length;
  const skipped = rules.filter((r) => r.status === 'skipped').length;
  const disabled = rules.filter((r) => r.status === 'ignored' || r.status === 'disabled').length;

  const langSummary = {};
  for (const lang of langs) {
    const data = dataByLang[lang];
    if (!data) continue;
    const shortText = String(data.short_description || '').replace(/\s+/g, ' ').trim();
    const srcText = ctx.sourceData ? String(ctx.sourceData.short_description || '').replace(/\s+/g, ' ').trim() : '';
    const aboutHtml = aboutByLang[lang] || '';
    langSummary[lang] = {
      steamLang: toSteamLang(lang),
      label: langLabel(lang),
      supportedInTable: supportedLangs.includes(lang),
      shortDescriptionLength: [...shortText].length,
      fallback: lang !== sourceLang && Boolean(shortText) && shortText === srcText,
      aboutLength: [...stripHtml(aboutHtml)].length,
      aboutImages: countImages(aboutHtml),
    };
  }

  return {
    tool: 'steam-page-lint',
    version: VERSION,
    appid: appid ? Number(appid) || appid : null,
    generatedAt: now.toISOString(),
    sourceLang,
    checkedLangs: langs,
    supportedLangs,
    score: computeScore(counts),
    summary: {
      error: counts.errors,
      warn: counts.warnings,
      info: counts.infos,
      passed,
      failed,
      skipped,
      disabled,
      total: issues.length,
      rulesTotal: RULES.length,
      rulesEvaluated: RULES.length - skipped - disabled,
    },
    langs: langSummary,
    issues,
    rules,
    warnings,
    assetsDir: assets ? opts.assetsDir : null,
  };
}

export { RULES, RULE_MAP };
