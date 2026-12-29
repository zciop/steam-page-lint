// storepage.mjs — parse the public Steam store HTML page (no dependency).

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; }
    });
}

/** Strip HTML into plain text (block tags → whitespace). */
export function stripHtml(html) {
  if (!html) return '';
  const noScripts = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const spaced = noScripts
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|td|th|table|blockquote|pre)>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(spaced).replace(/\s+/g, ' ').trim();
}

/** Count <img> tags in an HTML fragment. */
export function countImages(html) {
  if (!html) return 0;
  return (String(html).match(/<img\b[^>]*>/gi) || []).length;
}

/**
 * Extract the inner HTML of the element carrying `id="<id>"` using a depth
 * counter for same-name tags. Returns null when the element is absent.
 */
export function extractInnerHtmlById(html, id) {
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
    if (t[0][1] === '/') depth--;
    else depth++;
    if (depth === 0) {
      return src.slice(start, t.index);
    }
  }
  return src.slice(start);
}

/** About HTML for a locale page: `#game_area_description` inner HTML. */
export function extractAboutHtml(html) {
  if (!html) return null;
  const inner = extractInnerHtmlById(html, 'game_area_description');
  if (inner === null) return null;
  // Drop Steam's own "게임 정보"/"About This Game" heading if it is the first h2.
  return inner.replace(/^\s*<h2>\s*[^<]*<\/h2>/i, '').trim();
}

/**
 * Parse the `#languageTable` section. Returns { found, rows } where rows counts
 * language rows (a <tr> containing at least one <td>).
 */
export function parseLanguageTable(html) {
  if (!html) return { found: false, rows: 0 };
  const section = extractInnerHtmlById(html, 'languageTable');
  if (section === null) return { found: false, rows: 0 };
  const rows = (section.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [])
    .filter((tr) => /<td\b/i.test(tr)).length;
  return { found: true, rows };
}

/** Does the store HTML look like a Steam store page (vs. a login/age wall)? */
export function looksLikeStorePage(html) {
  if (!html) return false;
  return /id\s*=\s*["']game_area_description["']/i.test(html)
    || /id\s*=\s*["']appHubAppName["']/i.test(html)
    || /store\.steampowered\.com/i.test(html);
}

export { VOID_TAGS };
