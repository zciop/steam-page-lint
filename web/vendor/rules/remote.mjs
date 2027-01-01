// rules/remote.mjs — the 20 remote (appdetails + store HTML) rules.
import { stripHtml, countImages, parseLanguageTable } from '../steam/storepage.mjs';

// ---------- shared helpers ----------

export function normText(value) {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function charLen(value) {
  return [...normText(value)].length;
}

export function sourceData(ctx) {
  return ctx.dataByLang[ctx.sourceLang] || ctx.dataByLang[ctx.langs[0]] || null;
}

function sourceLangOf(ctx) {
  if (ctx.dataByLang[ctx.sourceLang]) return ctx.sourceLang;
  return ctx.langs.find((l) => ctx.dataByLang[l]) || ctx.sourceLang;
}

function nonEmptyDataLangs(ctx) {
  return ctx.langs.filter((l) => ctx.dataByLang[l]);
}

export function aboutPlain(ctx, lang) {
  const html = ctx.aboutByLang ? ctx.aboutByLang[lang] : null;
  return html ? stripHtml(html) : '';
}

// ---------- dictionaries ----------

export const TIME_PHRASE_PATTERNS = [
  { name: 'en', re: /\b(now available|available now|out now|coming soon|pre-?order(?: now)?|release[sd]? (?:on|today|tomorrow)|launch(?:ing|es)? (?:day|today|now)|on sale now|limited[- ]time|holiday sale)\b/i },
  { name: 'ko', re: /(지금\s*(?:바로\s*)?(?:출시|이용|구매|플레이|만나)|출시\s*(?:기념|예정|임박)|곧\s*출시|사전\s*(?:구매|예약)|한정\s*(?:판매|기간)|할인\s*중)/ },
  { name: 'ja', re: /(発売中|発売決定|発売予定|近日発売|予約受付中|配信中|今すぐ|期間限定|セール中)/ },
  { name: 'zh', re: /(现已推出|现已发售|现已上市|即将推出|即将发售|现正热卖|发售纪念|限时|预购)/ },
];

const FORMATTING_PATTERNS = [
  { re: /[\r\n]/, label: '줄바꿈' },
  { re: /\[\/?(?:b|i|u|s|h[1-3]|url|img|list|quote|code|spoiler|strike|table|tr|td)(?:=[^\]]*)?\]/i, label: 'BBCode' },
  { re: /<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/i, label: 'HTML 태그' },
];

// ---------- individual rules ----------

function spl001(ctx) {
  const data = sourceData(ctx);
  const n = Array.isArray(data.screenshots) ? data.screenshots.length : 0;
  if (n >= 5) return { issues: [] };
  return {
    issues: [{
      message: `스크린샷이 ${n}장뿐입니다 (최소 5장 필요)`,
      evidence: `screenshots.length == ${n}`,
      suggestion: 'Steamworks 스토어 페이지에 최소 5장의 스크린샷을 등록하세요.',
    }],
  };
}

function parseDimsFromUrl(url) {
  const s = String(url || '');
  const m = /\.(\d{3,5})x(\d{3,5})\./.exec(s) || /(\d{3,5})x(\d{3,5})/.exec(s);
  if (!m) return null;
  return { width: Number(m[1]), height: Number(m[2]) };
}

function spl002(ctx) {
  const data = sourceData(ctx);
  const shots = Array.isArray(data.screenshots) ? data.screenshots : [];
  const issues = [];
  shots.forEach((s, i) => {
    const url = s.path_full || s.path_thumbnail || s.thumbnail || '';
    const dims = parseDimsFromUrl(url);
    if (!dims) {
      issues.push({
        severity: 'warn',
        message: `스크린샷 #${i + 1} 해상도를 URL에서 확인할 수 없습니다`,
        evidence: url.slice(0, 160),
      });
      return;
    }
    const ratioOk = Math.abs(dims.width / dims.height - 16 / 9) <= 0.01;
    if (dims.width < 1920 || dims.height < 1080 || !ratioOk) {
      issues.push({
        message: `스크린샷 #${i + 1} 해상도 ${dims.width}×${dims.height} — 1920×1080 이상 16:9 필요`,
        evidence: `screenshots[${i}].path_full → ${dims.width}x${dims.height}`,
        suggestion: '1920×1080(16:9) 이상 PNG/JPG로 다시 업로드하세요.',
      });
    }
  });
  return { issues };
}

function spl003(ctx) {
  const data = sourceData(ctx);
  const shots = Array.isArray(data.screenshots) ? data.screenshots : [];
  const seen = new Map();
  const issues = [];
  shots.forEach((s, i) => {
    const url = String(s.path_full || s.path_thumbnail || '');
    let key;
    try {
      const u = new URL(url);
      key = u.pathname;
    } catch {
      key = url.split('?')[0];
    }
    if (seen.has(key)) {
      issues.push({
        severity: 'warn',
        message: `스크린샷 #${i + 1}이(가) #${seen.get(key) + 1}과(와) 중복입니다`,
        evidence: key,
      });
    } else {
      seen.set(key, i);
    }
  });
  return { issues };
}

function spl004(ctx) {
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    const text = normText(ctx.dataByLang[lang].short_description);
    if (!text) {
      issues.push({ lang, message: `[${lang}] 짧은 설명(short_description)이 비어 있습니다`, evidence: 'short_description == ""' });
    } else if ([...text].length < 10) {
      issues.push({
        lang,
        message: `[${lang}] 짧은 설명이 ${[...text].length}자로 너무 짧습니다 (최소 10자)`,
        evidence: `short_description(${lang}).length == ${[...text].length}`,
      });
    }
  }
  return { issues };
}

export const SHORT_DESC_MAX = 300;

function spl005(ctx) {
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    const text = normText(ctx.dataByLang[lang].short_description);
    const len = [...text].length;
    if (len > SHORT_DESC_MAX) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] 짧은 설명이 ${len}자 — ${SHORT_DESC_MAX}자 이하 권장`,
        evidence: `short_description(${lang}).length == ${len}`,
        suggestion: '짧은 설명을 300자 이내로 줄이세요.',
      });
    }
  }
  return { issues };
}

function spl006(ctx) {
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    const raw = String(ctx.dataByLang[lang].short_description || '');
    const hit = FORMATTING_PATTERNS.find((p) => p.re.test(raw));
    if (hit) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] 짧은 설명이 평문이 아닙니다 (${hit.label} 감지)`,
        evidence: `short_description(${lang}) contains ${hit.label}`,
        suggestion: '짧은 설명은 서식 없는 평문으로 작성하세요 ("No Formatting").',
      });
    }
  }
  return { issues };
}

function spl007(ctx) {
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    const combined = `${ctx.dataByLang[lang].short_description || ''} ${aboutPlain(ctx, lang)}`.trim();
    if (!combined) continue;
    const matched = [];
    for (const p of TIME_PHRASE_PATTERNS) {
      const m = p.re.exec(combined);
      if (m) matched.push(m[0]);
    }
    if (matched.length) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] 시간성 문구가 있습니다: "${matched.join('", "')}"`,
        evidence: `matched: ${matched.join(', ')}`,
        suggestion: '스팀 페이지는 "No time based text" 정책 — "Coming soon", "출시 기념" 같은 문구를 빼세요.',
      });
    }
  }
  return { issues };
}

function spl008(ctx) {
  const srcLang = sourceLangOf(ctx);
  const src = ctx.dataByLang[srcLang];
  if (!src) return { skipped: '소스 언어 appdata 없음' };
  const srcText = normText(src.short_description);
  if (!srcText) return { skipped: '소스 언어 짧은 설명 없음' };
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    if (lang === srcLang) continue;
    const text = normText(ctx.dataByLang[lang].short_description);
    if (text && text === srcText) {
      issues.push({
        lang,
        message: `번역 폴백: [${lang}] 짧은 설명이 [${srcLang}] 원문과 같습니다`,
        evidence: `short_description(${lang}) == short_description(${srcLang})`,
        suggestion: `Steam appdetails가 미지원 언어를 ${srcLang} 원문으로 폴백한 상태입니다 — 번역을 등록하거나 supported_languages에서 빼세요.`,
      });
    }
  }
  return { issues };
}

function spl009(ctx) {
  const srcLang = sourceLangOf(ctx);
  const src = ctx.dataByLang[srcLang];
  if (!src) return { skipped: '소스 언어 appdata 없음' };
  const srcText = normText(src.short_description);
  if (!srcText) return { skipped: '소스 언어 짧은 설명 없음' };
  const supported = ctx.supportedLangs || [];
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    if (lang === srcLang) continue;
    if (!supported.includes(lang)) continue;
    const text = normText(ctx.dataByLang[lang].short_description);
    if (text && text === srcText) {
      issues.push({
        lang,
        message: `supported_languages에 [${lang}]이(가) 있는데 짧은 설명이 [${srcLang}] 원문 그대로입니다`,
        evidence: `supported_languages includes ${lang} && short_description(${lang}) == short_description(${srcLang})`,
        suggestion: '지원 언어 표에서 빼거나 실제 번역된 짧은 설명을 등록하세요.',
      });
    }
  }
  return { issues };
}

function spl010(ctx) {
  const issues = [];
  for (const lang of nonEmptyDataLangs(ctx)) {
    const text = String(ctx.dataByLang[lang].short_description || '');
    const m = /(https?:\/\/\S+|www\.\S+)/i.exec(text);
    if (m) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] 짧은 설명에 URL이 있습니다: ${m[0].slice(0, 80)}`,
        evidence: m[0].slice(0, 120),
        suggestion: '리뷰 가이드: 다른 곳으로 연결되는 링크를 짧은 설명에 넣지 마세요.',
      });
    }
  }
  return { issues };
}

const BB_VOID = new Set(['hr', 'br']);

/** Stack parser for Steam BBCode — returns human-readable problems. */
export function checkBbcode(text) {
  const problems = [];
  const stack = [];
  const re = /\[(\/?)([a-zA-Z*]+)((?:=[^\]]*)?)\]/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    if (!closing) {
      if (BB_VOID.has(name) || name === '*') continue;
      stack.push(name);
    } else {
      const top = stack[stack.length - 1];
      if (top === name) { stack.pop(); continue; }
      const idx = stack.lastIndexOf(name);
      if (idx === -1) {
        problems.push(`닫는 태그 [/${name}]에 짝이 없습니다`);
      } else {
        const inner = stack.slice(idx + 1);
        problems.push(`[${inner.join('], [')}]가 닫히기 전에 [/${name}]가 나왔습니다`);
        stack.length = idx;
      }
    }
  }
  for (const t of stack) problems.push(`[${t}] 태그가 닫히지 않았습니다`);
  return problems;
}

const HTML_VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/** Stack parser for HTML tag balance in the About section. */
export function checkHtmlBalance(html) {
  const problems = [];
  const cleaned = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  const stack = [];
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const rest = m[3] || '';
    if (!closing) {
      if (rest.trim().endsWith('/')) continue;
      if (HTML_VOID.has(tag)) continue;
      stack.push(tag);
    } else {
      if (stack.length === 0) { problems.push(`짝 없는 닫는 태그 </${tag}>`); continue; }
      const top = stack[stack.length - 1];
      if (top === tag) { stack.pop(); continue; }
      const idx = stack.lastIndexOf(tag);
      if (idx === -1) { problems.push(`짝 없는 닫는 태그 </${tag}>`); continue; }
      const inner = stack.slice(idx + 1);
      problems.push(`<${inner.join('>, <')}>가 닫히기 전에 </${tag}>가 나왔습니다`);
      stack.length = idx;
    }
  }
  for (const t of stack) problems.push(`<${t}> 태그가 닫히지 않았습니다`);
  return problems;
}

function spl011(ctx) {
  const langs = ctx.langs.filter((l) => ctx.aboutByLang && ctx.aboutByLang[l]);
  if (!langs.length) return { skipped: 'About HTML 없음' };
  const issues = [];
  for (const lang of langs) {
    const html = ctx.aboutByLang[lang];
    const bb = checkBbcode(html);
    const htmlProblems = checkHtmlBalance(html);
    const problems = [...bb, ...htmlProblems];
    if (problems.length) {
      issues.push({
        lang,
        message: `[${lang}] About BBCode/HTML 짝이 맞지 않습니다 (${problems.length}건): ${problems.slice(0, 3).join('; ')}`,
        evidence: problems.slice(0, 5).join(' | '),
        suggestion: '닫히지 않거나 잘못 중첩된 태그를 고치세요. Steam BBCode는 짝이 맞아야 합니다.',
      });
    }
  }
  return { issues };
}

function spl012(ctx) {
  const srcLang = sourceLangOf(ctx);
  const srcPlain = normText(aboutPlain(ctx, srcLang));
  if (!srcPlain) return { skipped: `소스 언어(${srcLang}) About 없음` };
  const issues = [];
  for (const lang of ctx.langs) {
    if (lang === srcLang) continue;
    if (!ctx.dataByLang[lang]) continue;
    const plain = normText(aboutPlain(ctx, lang));
    if (!plain) {
      issues.push({
        lang,
        message: `[${lang}] About(상세 설명) 번역이 없습니다`,
        evidence: `about(${lang}) is empty`,
      });
    } else if (plain === srcPlain) {
      issues.push({
        lang,
        message: `[${lang}] About이 [${srcLang}] 원문과 같습니다 (번역 누락/폴백)`,
        evidence: `about(${lang}) == about(${srcLang})`,
      });
    }
  }
  return { issues };
}

export const ABOUT_MIN_CHARS = 600;

function spl013(ctx) {
  const issues = [];
  let checked = 0;
  for (const lang of ctx.langs) {
    if (!ctx.aboutByLang || !ctx.aboutByLang[lang]) continue;
    const plain = normText(aboutPlain(ctx, lang));
    if (!plain) continue; // missing About is SPL-012
    checked++;
    const len = [...plain].length;
    if (len < ABOUT_MIN_CHARS) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] About이 ${len}자 — ${ABOUT_MIN_CHARS}자 이상 권장`,
        evidence: `about(${lang}).length == ${len}`,
      });
    }
  }
  if (checked === 0) return { skipped: 'About HTML 없음' };
  return { issues };
}

function spl014(ctx) {
  const langs = ctx.langs.filter((l) => ctx.aboutByLang && ctx.aboutByLang[l]);
  if (!langs.length) return { skipped: 'About HTML 없음' };
  let total = 0;
  for (const lang of langs) total += countImages(ctx.aboutByLang[lang]);
  if (total > 0) return { issues: [] };
  return {
    issues: [{
      severity: 'info',
      message: 'About 섹션에 이미지가 없습니다',
      evidence: 'about html <img> count == 0',
      suggestion: 'extras/ 이미지 1장 이상을 About에 넣으면 페이지가 덜 밋밋합니다.',
    }],
  };
}

function requirementText(data) {
  const parts = [];
  const platforms = data.platforms || { windows: true };
  const check = (platform, req) => {
    if (platforms[platform] === false) return;
    const min = req && typeof req === 'object' ? req.minimum : null;
    if (min && stripHtml(min).length > 0) parts.push(platform);
  };
  check('windows', data.pc_requirements);
  check('mac', data.mac_requirements);
  check('linux', data.linux_requirements);
  if (!platforms.windows && platforms.mac !== true && platforms.linux !== true) {
    // unknown platform flags — fall back to plain pc_requirements
    const min = data.pc_requirements && data.pc_requirements.minimum;
    if (min && stripHtml(min).length > 0) parts.push('windows');
  }
  return parts;
}

function spl015(ctx) {
  const data = sourceData(ctx);
  const ok = requirementText(data);
  if (ok.length) return { issues: [] };
  return {
    issues: [{
      message: '시스템 요구사항(최소 사양, requirements.minimum)이 비어 있습니다',
      evidence: 'pc_requirements.minimum (windows/mac/linux) == ""',
      suggestion: 'Review Process: 플랫폼별 최소 시스템 요구사항은 필수입니다.',
    }],
  };
}

function spl016(ctx) {
  const data = sourceData(ctx);
  const n = Array.isArray(data.genres) ? data.genres.length : 0;
  if (n >= 1) return { issues: [] };
  return {
    issues: [{
      severity: 'warn',
      message: '장르(genres)가 1개도 없습니다',
      evidence: 'genres.length == 0',
      suggestion: 'Steamworks에서 장르를 1개 이상 선택하세요.',
    }],
  };
}

function spl017(ctx) {
  const data = sourceData(ctx);
  const rd = data.release_date || {};
  const dateStr = String(rd.date || '').trim();
  const comingSoon = rd.coming_soon === true || data.coming_soon === true;
  const issues = [];
  const isTba = !dateStr || /tba|coming soon|미정|未定|未公布/i.test(dateStr);
  if (comingSoon) {
    if (isTba) {
      issues.push({
        severity: 'warn',
        message: 'coming_soon=true인데 출시일이 비어 있거나 TBA입니다',
        evidence: `release_date.date == "${dateStr}"`,
      });
      return { issues };
    }
    const parsed = Date.parse(dateStr);
    if (Number.isNaN(parsed)) {
      issues.push({ severity: 'warn', message: `출시일을 해석할 수 없습니다: "${dateStr}"`, evidence: dateStr });
    } else {
      const now = ctx.now instanceof Date ? ctx.now : new Date(ctx.now || Date.now());
      const endOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      if (parsed < endOfToday - 24 * 3600 * 1000) {
        issues.push({
          severity: 'warn',
          message: `coming_soon=true인데 출시일 "${dateStr}"이(가) 과거입니다`,
          evidence: `release_date.coming_soon == true && date ${dateStr} < now`,
        });
      }
    }
  } else if (isTba) {
    issues.push({
      severity: 'warn',
      message: `coming_soon=false인데 출시일이 비어 있거나 TBA입니다 ("${dateStr}")`,
      evidence: `release_date.date == "${dateStr}"`,
    });
  }
  return { issues };
}

function spl018(ctx) {
  const pages = Object.entries(ctx.storePages || {});
  if (!pages.length) return { skipped: '스토어 HTML 없음 (appdata만 검사)' };
  const issues = [];
  for (const [lang, html] of pages) {
    const { found, rows } = parseLanguageTable(html);
    if (!found) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] 스토어 HTML에 #languageTable이 없습니다`,
        evidence: 'id="languageTable" not found',
      });
    } else if (rows < 1) {
      issues.push({
        severity: 'warn',
        lang,
        message: `[${lang}] #languageTable에 언어 행이 없습니다`,
        evidence: '#languageTable rows == 0',
      });
    }
  }
  return { issues };
}

function spl019(ctx) {
  const data = sourceData(ctx);
  const n = Array.isArray(data.movies) ? data.movies.length : 0;
  if (n >= 1) return { issues: [] };
  return {
    issues: [{
      severity: 'info',
      message: '트레일러(movies)가 없습니다',
      evidence: 'movies.length == 0',
      suggestion: '트레일러 1개 이상이면 전환율에 도움이 됩니다.',
    }],
  };
}

function spl020(ctx) {
  const data = sourceData(ctx);
  if (data.is_free === true) return { issues: [] };
  if (data.price_overview) return { issues: [] };
  return {
    issues: [{
      severity: 'info',
      message: '가격 정보(price_overview)가 없습니다 (유료 상품)',
      evidence: 'is_free == false && price_overview == undefined',
      suggestion: '아직 가격 미정이면 출시 전에 가격을 설정하세요.',
    }],
  };
}

export const REMOTE_RULES = [
  {
    id: 'SPL-001', title: '스크린샷 5장 이상', severity: 'error', mode: 'remote',
    description: 'Store page has at least 5 screenshots (Steamworks minimum).',
    reference: 'Steamworks: Store Graphical Assets — minimum 5 screenshots', eval: spl001,
  },
  {
    id: 'SPL-002', title: '스크린샷 1920×1080 이상 · 16:9', severity: 'error', mode: 'remote',
    description: 'Each screenshot is at least 1920×1080 and 16:9 (read from the Steam CDN path).',
    reference: 'Store Graphical Assets: "minimum of 1920px x 1080px or larger, 16:9 ratio"', eval: spl002,
  },
  {
    id: 'SPL-003', title: '스크린샷 중복 없음', severity: 'warn', mode: 'remote',
    description: 'No duplicate screenshots (same CDN path).',
    reference: 'Review Process: duplicate screenshot check', eval: spl003,
  },
  {
    id: 'SPL-004', title: '짧은 설명 존재', severity: 'error', mode: 'remote',
    description: 'short_description is present and not a stub (10+ characters) for every language.',
    reference: 'Store page required field', eval: spl004,
  },
  {
    id: 'SPL-005', title: '짧은 설명 300자 이하', severity: 'warn', mode: 'remote',
    description: 'short_description is at most 300 characters per language.',
    reference: 'Steamworks editor guidance: "a few hundred characters"', eval: spl005,
  },
  {
    id: 'SPL-006', title: '짧은 설명 평문', severity: 'warn', mode: 'remote',
    description: 'short_description contains no line breaks, HTML or BBCode ("No Formatting").',
    reference: 'Written Description: "No Formatting"', eval: spl006,
  },
  {
    id: 'SPL-007', title: '시간성 문구 없음', severity: 'warn', mode: 'remote',
    description: 'No time-based copy (Now Available, Coming soon, 출시 기념, 発売中, 现已推出 …).',
    reference: 'Steamworks: "No time based text"', eval: spl007,
  },
  {
    id: 'SPL-008', title: '번역 폴백 탐지', severity: 'error', mode: 'remote',
    description: 'short_description for a target language is identical to the source language (Steam API fallback).',
    reference: 'Measured: appdetails returns the English text for unsupported languages', eval: spl008,
  },
  {
    id: 'SPL-009', title: '지원 언어 ↔ 번역 불일치', severity: 'error', mode: 'remote',
    description: 'A language listed in supported_languages still has the source-language short_description.',
    reference: 'Measured: app 4197610 Korean fallback', eval: spl009,
  },
  {
    id: 'SPL-010', title: '짧은 설명에 URL 없음', severity: 'warn', mode: 'remote',
    description: 'short_description contains no external URL.',
    reference: 'Review guidelines: no off-site links', eval: spl010,
  },
  {
    id: 'SPL-011', title: 'About BBCode/HTML 짝·중첩', severity: 'error', mode: 'remote',
    description: 'About section has balanced BBCode and HTML tags (stack parser).',
    reference: 'Steam BBCode', eval: spl011,
  },
  {
    id: 'SPL-012', title: 'About 번역 누락', severity: 'error', mode: 'remote',
    description: 'About description is translated for every target language (not empty, not identical to source).',
    reference: 'Store page localization', eval: spl012,
  },
  {
    id: 'SPL-013', title: 'About 길이 ≥ 600자', severity: 'warn', mode: 'remote',
    description: 'About plain text is at least 600 characters per language.',
    reference: 'Review guidelines: "detailed and coherent"', eval: spl013,
  },
  {
    id: 'SPL-014', title: 'About 이미지 존재', severity: 'info', mode: 'remote',
    description: 'About section includes at least one image.',
    reference: 'Store page quality', eval: spl014,
  },
  {
    id: 'SPL-015', title: '시스템 요구사항(최소)', severity: 'error', mode: 'remote',
    description: 'Minimum system requirements are present for at least one enabled platform.',
    reference: 'Review Process: platform minimum requirements required', eval: spl015,
  },
  {
    id: 'SPL-016', title: '장르 1개 이상', severity: 'warn', mode: 'remote',
    description: 'At least one genre is selected.',
    reference: 'Store metadata', eval: spl016,
  },
  {
    id: 'SPL-017', title: '출시일 모순 없음', severity: 'warn', mode: 'remote',
    description: 'Release date is consistent with coming_soon (no past date / missing date).',
    reference: 'Store metadata', eval: spl017,
  },
  {
    id: 'SPL-018', title: '언어 테이블 파싱 성공', severity: 'warn', mode: 'remote',
    description: 'Store HTML has #languageTable with at least one language row.',
    reference: 'Store HTML #languageTable', eval: spl018,
  },
  {
    id: 'SPL-019', title: '트레일러 1개 이상', severity: 'info', mode: 'remote',
    description: 'At least one trailer (movies) is present.',
    reference: 'Store page quality', eval: spl019,
  },
  {
    id: 'SPL-020', title: '가격 정보 존재', severity: 'info', mode: 'remote',
    description: 'Paid products have price_overview (free products pass).',
    reference: 'Store metadata', eval: spl020,
  },
];
