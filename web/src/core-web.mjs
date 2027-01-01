// core-web.mjs — steam-page-lint 코어의 브라우저 이식판.
// work/steam-page-lint/src/core.mjs 와 같은 순서·같은 점수식을 쓰지만, 입력이 이미 메모리에 있는
// 데이터(appdetails JSON + 스토어 HTML)라 node:fs 없이 돈다. 자산 8룰은 파일 폴더가 필요하므로 'skipped'로 표시한다.
import { REMOTE_RULES } from '../vendor/rules/remote.mjs';
import { normalizeLang, parseSupportedLanguages, toSteamLang, langLabel } from '../vendor/langs.mjs';
import { extractAboutHtml, countImages, stripHtml } from '../vendor/steam/storepage.mjs';

export const VERSION = '0.2.0-web';
export const SCORE_WEIGHTS = { error: 10, warn: 3, info: 1 };
export const DEFAULT_LANGS = ['en', 'ko', 'ja', 'zh-Hans'];

// rules/assets.mjs 의 8개 자산 룰 메타데이터(브라우저에서는 파일을 읽을 수 없어 skipped).
export const ASSET_RULES = [
  { id: 'SPL-A01', title: 'Header capsule 920×430', severity: 'error' },
  { id: 'SPL-A02', title: 'Small capsule 462×174', severity: 'error' },
  { id: 'SPL-A03', title: 'Main capsule 1232×706', severity: 'error' },
  { id: 'SPL-A04', title: 'Vertical capsule 748×896', severity: 'error' },
  { id: 'SPL-A05', title: 'Library capsule 600×900', severity: 'error' },
  { id: 'SPL-A06', title: 'Library hero 3840×1240 PNG', severity: 'error' },
  { id: 'SPL-A07', title: 'Library logo 투명 PNG', severity: 'error' },
  { id: 'SPL-A08', title: '스크린샷 파일 세트', severity: 'error' },
];

export function computeScore(counts) {
  const raw = 100 - ((counts.errors || 0) * SCORE_WEIGHTS.error
    + (counts.warnings || 0) * SCORE_WEIGHTS.warn
    + (counts.infos || 0) * SCORE_WEIGHTS.info);
  return Math.max(0, Math.min(100, raw));
}

function detectAppid(dataByLang) {
  for (const d of Object.values(dataByLang)) {
    if (d && d.steam_appid) return String(d.steam_appid);
  }
  return null;
}

/**
 * @param {object} input
 * @param {string|number} [input.appid]
 * @param {{[lang:string]: object}} input.dataByLang  appdetails `data` 객체(언어별)
 * @param {{[lang:string]: string}} [input.storePages] 스토어 HTML(언어별)
 * @param {string[]} [input.langs]
 * @param {string} [input.sourceLang]
 * @param {Date|string|number} [input.now]
 */
export function runWebLint(input = {}) {
  const langsWanted = (input.langs && input.langs.length ? input.langs : DEFAULT_LANGS)
    .map((l) => normalizeLang(l)).filter(Boolean);
  const sourceLangWanted = normalizeLang(input.sourceLang) || 'en';
  const dataByLang = input.dataByLang || {};
  const storePages = input.storePages || {};
  const now = input.now ? new Date(input.now) : new Date();

  let appid = input.appid != null ? String(input.appid) : detectAppid(dataByLang);
  const hasAppData = Object.keys(dataByLang).length > 0;
  const hasStoreHtml = Object.keys(storePages).length > 0;
  if (!appid) appid = detectAppid(dataByLang);

  const dataLangs = Object.keys(dataByLang);
  const langs = langsWanted.filter((l) => dataByLang[l]);
  for (const l of dataLangs) if (!langs.includes(l)) langs.push(l);
  const sourceLang = dataByLang[sourceLangWanted] ? sourceLangWanted : (langs[0] || sourceLangWanted);

  let supportedLangs = [];
  for (const l of [sourceLang, ...langs]) {
    const d = dataByLang[l];
    if (d && d.supported_languages) {
      supportedLangs = parseSupportedLanguages(d.supported_languages);
      break;
    }
  }

  const aboutByLang = {};
  for (const lang of langs) {
    const page = storePages[lang] ? extractAboutHtml(storePages[lang]) : null;
    const data = dataByLang[lang];
    const about = page || (data && (data.detailed_description || data.about_the_game)) || null;
    if (about) aboutByLang[lang] = about;
  }
  for (const [lang, html] of Object.entries(storePages)) {
    if (!aboutByLang[lang]) {
      const about = extractAboutHtml(html);
      if (about) aboutByLang[lang] = about;
    }
  }

  const sourceData = dataByLang[sourceLang] || dataByLang[langs[0]] || null;
  const ctx = {
    appid, langs, sourceLang, dataByLang, storePages, aboutByLang, supportedLangs, assets: null, now,
    hasAppData, hasStoreHtml, sourceData,
  };

  const issues = [];
  const rules = [];
  const langOrder = new Map(langs.map((l, i) => [l, i]));

  for (const rule of REMOTE_RULES) {
    const base = { id: rule.id, title: rule.title, description: rule.description, mode: rule.mode, reference: rule.reference || '' };
    if (!hasAppData) {
      rules.push({ ...base, status: 'skipped', severity: rule.severity, issues: 0, skippedReason: 'appdetails 데이터 없음' });
      continue;
    }
    const out = rule.eval(ctx) || { issues: [] };
    if (out.skipped) {
      rules.push({ ...base, status: 'skipped', severity: rule.severity, issues: 0, skippedReason: out.skipped });
      continue;
    }
    const ruleIssues = (out.issues || []).map((i) => ({
      id: rule.id,
      severity: i.severity || rule.severity,
      ...(i.lang !== undefined ? { lang: i.lang } : {}),
      message: i.message,
      evidence: i.evidence || '',
      ...(i.suggestion ? { suggestion: i.suggestion } : {}),
    }));
    issues.push(...ruleIssues);
    rules.push({ ...base, status: ruleIssues.length ? 'fail' : 'pass', severity: rule.severity, issues: ruleIssues.length });
  }
  for (const a of ASSET_RULES) {
    rules.push({ id: a.id, title: a.title, description: '로컬 Steamworks 자산 파일 규격', mode: 'assets', reference: 'Steamworks: Store Graphical Assets',
      status: 'skipped', severity: a.severity, issues: 0, skippedReason: '자산 폴더 없음(CLI --assets)' });
  }

  const ruleIndex = new Map(REMOTE_RULES.map((r, i) => [r.id, i]));
  issues.sort((a, b) => {
    const ra = ruleIndex.get(a.id) ?? 999;
    const rb = ruleIndex.get(b.id) ?? 999;
    if (ra !== rb) return ra - rb;
    const la = langOrder.has(a.lang) ? langOrder.get(a.lang) : -1;
    const lb = langOrder.has(b.lang) ? langOrder.get(b.lang) : -1;
    if (la !== lb) return la - lb;
    return 0;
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

  const langSummary = {};
  for (const lang of langs) {
    const data = dataByLang[lang];
    if (!data) continue;
    const shortText = String(data.short_description || '').replace(/\s+/g, ' ').trim();
    const srcText = sourceData ? String(sourceData.short_description || '').replace(/\s+/g, ' ').trim() : '';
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
    appid: appid ? (Number(appid) || appid) : null,
    name: sourceData ? String(sourceData.name || '') : '',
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
      disabled: 0,
      total: issues.length,
      rulesTotal: REMOTE_RULES.length + ASSET_RULES.length,
      rulesEvaluated: REMOTE_RULES.length - rules.filter((r) => r.mode === 'remote' && r.status === 'skipped').length,
    },
    langs: langSummary,
    issues,
    rules,
    warnings: [],
    dataByLang,
    storePages,
  };
}
