// langs.mjs — Steam language codes, display names and supported_languages parsing.

/** CLI language code → Steam `l=` parameter. */
export const LANG_TO_STEAM = {
  en: 'english',
  fr: 'french',
  it: 'italian',
  de: 'german',
  es: 'spanish',
  'es-419': 'latam',
  'pt-BR': 'brazilian',
  pt: 'portuguese',
  ru: 'russian',
  th: 'thai',
  tr: 'turkish',
  vi: 'vietnamese',
  pl: 'polish',
  da: 'danish',
  nl: 'dutch',
  fi: 'finnish',
  no: 'norwegian',
  sv: 'swedish',
  cs: 'czech',
  hu: 'hungarian',
  ro: 'romanian',
  bg: 'bulgarian',
  el: 'greek',
  uk: 'ukrainian',
  ar: 'arabic',
  id: 'indonesian',
  ko: 'koreana',
  ja: 'japanese',
  'zh-Hans': 'schinese',
  'zh-Hant': 'tchinese',
};

export const STEAM_TO_LANG = Object.fromEntries(
  Object.entries(LANG_TO_STEAM).map(([cli, steam]) => [steam, cli]),
);

export const LANG_LABEL = {
  en: 'English',
  ko: '한국어',
  ja: '日本語',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  fr: 'Français',
  it: 'Italiano',
  de: 'Deutsch',
  es: 'Español (España)',
  'es-419': 'Español (Latinoamérica)',
  'pt-BR': 'Português (Brasil)',
  pt: 'Português',
  ru: 'Русский',
  th: 'ไทย',
  tr: 'Türkçe',
  vi: 'Tiếng Việt',
  pl: 'Polski',
  da: 'Dansk',
  nl: 'Nederlands',
  fi: 'Suomi',
  no: 'Norsk',
  sv: 'Svenska',
  cs: 'Čeština',
  hu: 'Magyar',
  ro: 'Română',
  bg: 'Български',
  el: 'Ελληνικά',
  uk: 'Українська',
  ar: 'العربية',
  id: 'Bahasa Indonesia',
};

/** Name → canonical CLI code (from Noto Sans / Steamworks supported_languages string). */
const SUPPORTED_NAME_TO_LANG = {
  english: 'en',
  french: 'fr',
  italian: 'it',
  german: 'de',
  spanish: 'es',
  'spanish - spain': 'es',
  'spanish - latin america': 'es-419',
  latam: 'es-419',
  'portuguese': 'pt',
  'portuguese - portugal': 'pt',
  'portuguese - brazil': 'pt-BR',
  brazilian: 'pt-BR',
  russian: 'ru',
  thai: 'th',
  turkish: 'tr',
  vietnamese: 'vi',
  polish: 'pl',
  danish: 'da',
  dutch: 'nl',
  finnish: 'fi',
  norwegian: 'no',
  swedish: 'sv',
  czech: 'cs',
  hungarian: 'hu',
  romanian: 'ro',
  bulgarian: 'bg',
  greek: 'el',
  ukrainian: 'uk',
  arabic: 'ar',
  indonesian: 'id',
  schinese: 'zh-Hans',
  'simplified chinese': 'zh-Hans',
  tchinese: 'zh-Hant',
  'traditional chinese': 'zh-Hant',
  koreana: 'ko',
  korean: 'ko',
  japanese: 'ja',
};

/**
 * Normalize a language code: accepts CLI codes (`ko`, `zh-Hans`), Steam codes
 * (`koreana`, `schinese`), common BCP-47 aliases (`ko-KR`, `zh-hans`, `zh-Hant`).
 * Returns null when unknown.
 */
export function normalizeLang(code) {
  if (code === null || code === undefined) return null;
  const raw = String(code).trim();
  if (!raw) return null;
  if (LANG_TO_STEAM[raw]) return raw;
  const lower = raw.toLowerCase();
  for (const k of Object.keys(LANG_TO_STEAM)) {
    if (k.toLowerCase() === lower) return k;
  }
  if (LANG_TO_STEAM[lower]) return lower;
  if (STEAM_TO_LANG[lower]) return STEAM_TO_LANG[lower];
  if (SUPPORTED_NAME_TO_LANG[lower]) return SUPPORTED_NAME_TO_LANG[lower];
  // ko-KR → ko, pt-br → pt-BR, zh-hans → zh-Hans, zh-hant → zh-Hant
  const aliases = {
    'ko-kr': 'ko', kr: 'ko', 'ja-jp': 'ja', 'en-us': 'en', 'en-gb': 'en',
    'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant',
    'pt-br': 'pt-BR', 'es-mx': 'es-419', 'es-la': 'es-419',
  };
  if (aliases[lower]) return aliases[lower];
  const base = lower.split(/[-_]/)[0];
  if (base !== lower && LANG_TO_STEAM[base]) return base;
  return null;
}

export function toSteamLang(code) {
  const norm = normalizeLang(code) || code;
  return LANG_TO_STEAM[norm] || norm;
}

export function fromSteamLang(steam) {
  const s = String(steam || '').toLowerCase();
  if (STEAM_TO_LANG[s]) return STEAM_TO_LANG[s];
  return normalizeLang(steam);
}

export function langLabel(code) {
  return LANG_LABEL[code] || code;
}

/**
 * Parse the appdetails `supported_languages` HTML string, e.g.
 * `"English, Korean, <strong>*</strong>languages with full audio support"`.
 * Returns canonical CLI codes.
 */
export function parseSupportedLanguages(html) {
  if (!html) return [];
  const text = String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return [];
  const out = [];
  for (const chunk of text.split(',')) {
    const name = chunk.trim().toLowerCase();
    if (!name) continue;
    const hit = SUPPORTED_NAME_TO_LANG[name];
    if (hit) out.push(hit);
    else if (LANG_TO_STEAM[chunk.trim()]) out.push(chunk.trim());
  }
  return [...new Set(out)];
}

export function parseLangList(input) {
  if (Array.isArray(input)) return input.map(normalizeLang).filter(Boolean);
  if (!input) return [];
  return String(input)
    .split(/[,\s]+/)
    .map((s) => normalizeLang(s))
    .filter(Boolean);
}
