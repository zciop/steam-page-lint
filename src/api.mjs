// api.mjs — public programmatic API.
export { VERSION, runLint, computeScore, SCORE_WEIGHTS } from './core.mjs';
export { RULES, RULE_MAP, MANUAL_ROADMAP, REMOTE_RULE_COUNT, ASSET_RULE_COUNT } from './rules/index.mjs';
export {
  REMOTE_RULES, TIME_PHRASE_PATTERNS, checkBbcode, checkHtmlBalance, normText, charLen,
  SHORT_DESC_MAX, ABOUT_MIN_CHARS,
} from './rules/remote.mjs';
export { ASSET_RULES, scanAssets, findAssetFiles, findScreenshotFiles } from './rules/assets.mjs';
export { readImageBuffer, readImageInfo, is16by9 } from './image.mjs';
export {
  extractAboutHtml, parseLanguageTable, stripHtml, countImages, decodeEntities, extractInnerHtmlById, looksLikeStorePage,
} from './steam/storepage.mjs';
export {
  loadAppDetailsJson, loadAppDetailsDir, fetchRemote, unwrapAppDetails, USER_AGENT,
} from './steam/appdetails.mjs';
export {
  LANG_TO_STEAM, STEAM_TO_LANG, LANG_LABEL, normalizeLang, toSteamLang, fromSteamLang, parseSupportedLanguages, parseLangList,
} from './langs.mjs';
export {
  DEFAULT_CONFIG, CONFIG_FILENAME, SEVERITIES, resolveConfig, loadConfigFile, findConfigFile, normalizeSeverity,
} from './config.mjs';
export { formatText, formatJson, formatMarkdown } from './reporters.mjs';
export { toSarif } from './sarif.mjs';
