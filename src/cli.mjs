#!/usr/bin/env node
// cli.mjs — steam-page-lint CLI entry.
import path from 'node:path';
import process from 'node:process';
import { runLint, VERSION } from './core.mjs';
import { loadConfigFile, findConfigFile } from './config.mjs';
import { formatText, formatJson, formatMarkdown } from './reporters.mjs';
import { toSarif } from './sarif.mjs';
import { RULES } from './rules/index.mjs';
import { normalizeLang } from './langs.mjs';

const HELP = `steam-page-lint v${VERSION} — 스팀 출시 전 페이지 프리플라이트 (28룰 · remote + assets)

사용법 / Usage
  steam-page-lint --app-id <id> [options]          # 공개 appdetails API + 스토어 HTML
  steam-page-lint --file <dir|json> [options]      # 로컬 픽스처 디렉터리/JSON 검사
  steam-page-lint --assets <dir> [options]         # 로컬 캡슐/스크린샷 자산 검사
  steam-page-lint --config .steam-page-lint.json

입력 / Input
  --app-id, --appid <n>        Steam appid (공개 API 호출, 1초 간격 · 24h 캐시)
  --file <dir|json>            로컬 입력 (반복 가능; ko=path.json, ko=page.html 형식도 지원)
  --html <lang=path.html>      스토어 HTML 파일 직접 지정 (반복 가능)
  --lang <code>                --file 단일 JSON의 언어 코드
  --fixtures <dir>             --app-id 조회 시 네트워크 대신 픽스처 디렉터리 사용
  --assets, --assets-dir <d>   로컬 업로드 자산 폴더 (SPL-A01…A08)
  --langs <en,ko,ja,zh-Hans>   검사 언어 (기본: en,ko,ja,zh-Hans)
  --source-lang <en>           원문 언어 (기본: en)

출력 / Output
  --format <text|json|markdown|sarif>   출력 형식 (md = markdown, 기본: text)
  --output, --out <file>                결과 파일 저장
  --fail-on <error|warn|info|none>      exit 1 기준 (기본: error)
  --ignore <SPL-019,SPL-014>            룰 무시
  --config <path>                       .steam-page-lint.json 경로
  --cache-dir <dir>                     캐시 폴더 (기본: .steam-page-lint-cache, "none"으로 끄기)
  --cache-ttl <hours>                   캐시 유효 시간 (기본: 24)
  --delay <ms>                          원격 요청 간격 (기본: 1000)
  --no-html                             스토어 HTML은 가져오지 않음
  --no-color                            색상 비활성화 (NO_COLOR 환경변수도 지원)
  --rules                               룰 28개 목록
  -v, --version / -h, --help

종료 코드 / Exit codes
  0 통과 · 1 --fail-on 이상 발견 · 2 실행 오류(사용법·네트워크·파싱)

예시 / Examples
  steam-page-lint --file examples/bad-sample --assets examples/bad-sample/assets
  steam-page-lint --file examples/good-sample --assets examples/good-sample/assets --fail-on info
  steam-page-lint --app-id 4197610 --langs en,ko,ja --format markdown --out report.md
  steam-page-lint --app-id 4197610 --format json --out report.json --fail-on warn
  steam-page-lint --app-id 4197610 --fixtures examples/fixtures/4197610 --langs en,ko,ja,zh-Hans
`;

function parseArgs(argv) {
  const args = {
    appid: null, langs: null, sourceLang: null, file: [], html: [], lang: null,
    assetsDir: null, config: null, fixtures: null, cacheDir: null, cacheTtlHours: null,
    delayMs: null, fetchHtml: null, format: null, output: null, failOn: null,
    ignore: [], rules: false, color: null, version: false, help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.startsWith('--') && a.includes('=');
    const key = eq ? a.slice(0, a.indexOf('=')) : a;
    const inlineVal = eq ? a.slice(a.indexOf('=') + 1) : null;
    const takeValue = () => {
      if (inlineVal !== null) return inlineVal;
      const v = argv[++i];
      if (v === undefined) throw Object.assign(new Error(`Missing value for ${key}`), { code: 'USAGE' });
      return v;
    };
    switch (key) {
      case '--app-id': case '--appid': case '--app': args.appid = takeValue(); break;
      case '--langs': args.langs = takeValue(); break;
      case '--source-lang': args.sourceLang = takeValue(); break;
      case '--file': args.file.push(takeValue()); break;
      case '--html': args.html.push(takeValue()); break;
      case '--lang': args.lang = takeValue(); break;
      case '--assets': case '--assets-dir': args.assetsDir = takeValue(); break;
      case '--config': args.config = takeValue(); break;
      case '--fixtures': args.fixtures = takeValue(); break;
      case '--cache-dir': args.cacheDir = takeValue(); break;
      case '--cache-ttl': args.cacheTtlHours = Number(takeValue()); break;
      case '--delay': args.delayMs = Number(takeValue()); break;
      case '--no-html': args.fetchHtml = false; break;
      case '--fetch-html': args.fetchHtml = true; break;
      case '--format': args.format = takeValue().toLowerCase(); break;
      case '--output': case '--out': args.output = takeValue(); break;
      case '--fail-on': args.failOn = takeValue().toLowerCase(); break;
      case '--ignore': args.ignore.push(...takeValue().split(/[,\s]+/).filter(Boolean)); break;
      case '--rules': args.rules = true; break;
      case '--no-color': args.color = false; break;
      case '-v': case '--version': args.version = true; break;
      case '-h': case '--help': args.help = true; break;
      default:
        if (key.startsWith('-')) throw Object.assign(new Error(`Unknown option: ${key}`), { code: 'USAGE' });
        // positional: treat as --file
        args.file.push(a);
    }
  }
  return args;
}

function failUsage(message) {
  process.stderr.write(`steam-page-lint: ${message}\n`);
  process.stderr.write('도움말: steam-page-lint --help\n');
  process.exitCode = 2;
}

function printRules() {
  process.stdout.write(`steam-page-lint v${VERSION} — ${RULES.length} rules (${RULES.filter((r) => r.mode === 'remote').length} remote + ${RULES.filter((r) => r.mode === 'assets').length} assets)\n\n`);
  for (const r of RULES) {
    process.stdout.write(`${r.id.padEnd(9)} ${r.severity.padEnd(6)} ${r.mode.padEnd(7)} ${r.title} — ${r.description}\n`);
  }
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    failUsage(e.message);
    return;
  }

  if (args.help) { process.stdout.write(HELP); return; }
  if (args.version) { process.stdout.write(`${VERSION}\n`); return; }
  if (args.rules) { printRules(); return; }

  const cwd = process.cwd();

  // config
  let fileCfg = {};
  try {
    if (args.config) {
      fileCfg = loadConfigFile(path.resolve(cwd, args.config));
    } else {
      const found = findConfigFile(cwd);
      if (found) fileCfg = loadConfigFile(found);
    }
  } catch (e) {
    process.stderr.write(`steam-page-lint: ${e.message}\n`);
    process.exitCode = 2;
    return;
  }

  const formatRaw = args.format || fileCfg.format || 'text';
  const format = formatRaw === 'md' ? 'markdown' : formatRaw;
  if (!['text', 'json', 'markdown', 'sarif'].includes(format)) {
    failUsage(`지원하지 않는 --format: ${formatRaw} (text|json|markdown|sarif)`);
    return;
  }
  const failOn = args.failOn || fileCfg.failOn || 'error';
  if (!['error', 'warn', 'info', 'none'].includes(failOn)) {
    failUsage(`지원하지 않는 --fail-on: ${failOn} (error|warn|info|none)`);
    return;
  }
  if (args.lang && !normalizeLang(args.lang)) {
    failUsage(`알 수 없는 언어 코드: ${args.lang}`);
    return;
  }

  // merge: CLI overrides config, config overrides defaults
  const merge = { ...fileCfg };
  if (args.appid !== null) merge.appid = args.appid;
  if (args.langs !== null) merge.langs = args.langs;
  if (args.sourceLang !== null) merge.sourceLang = args.sourceLang;
  if (args.file.length) merge.file = args.file;
  if (args.html.length) merge.html = args.html;
  if (args.lang !== null) merge.lang = args.lang;
  if (args.assetsDir !== null) merge.assetsDir = args.assetsDir;
  if (args.fixtures !== null) merge.fixtures = args.fixtures;
  if (args.cacheDir !== null) merge.cacheDir = args.cacheDir;
  if (args.cacheTtlHours !== null) merge.cacheTtlHours = args.cacheTtlHours;
  if (args.delayMs !== null) merge.delayMs = args.delayMs;
  if (args.fetchHtml !== null) merge.fetchHtml = args.fetchHtml;
  if (args.format !== null) merge.format = format;
  if (args.failOn !== null) merge.failOn = failOn;
  if (args.ignore.length) merge.ignore = [...(fileCfg.ignore || []), ...args.ignore];
  merge.cwd = cwd;

  const log = process.env.STEAM_PAGE_LINT_DEBUG
    ? (msg) => process.stderr.write(`[steam-page-lint] ${msg}\n`)
    : undefined;
  if (log) merge.log = log;

  let result;
  try {
    result = await runLint(merge);
  } catch (e) {
    process.stderr.write(`steam-page-lint: ${e.message}\n`);
    process.exitCode = 2;
    return;
  }

  let color = args.color;
  if (color === null) color = Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env);

  let output;
  if (format === 'text') output = formatText(result, { color, version: VERSION });
  else if (format === 'json') output = formatJson(result, { version: VERSION });
  else if (format === 'markdown') output = formatMarkdown(result, { version: VERSION });
  else output = JSON.stringify(toSarif(result, { rules: RULES, version: VERSION }), null, 2) + '\n';

  const outPath = args.output || fileCfg.output;
  if (outPath) {
    const abs = path.resolve(cwd, outPath);
    const fs = await import('node:fs');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, output, 'utf8');
    if (format === 'text') process.stdout.write(output);
    else process.stdout.write(`steam-page-lint: ${format} 리포트를 저장했습니다 → ${outPath}\n`);
  } else {
    process.stdout.write(output);
  }

  const s = result.summary;
  let failed = false;
  switch (failOn) {
    case 'error': failed = s.error > 0; break;
    case 'warn': failed = s.error + s.warn > 0; break;
    case 'info': failed = s.total > 0; break;
    case 'none': failed = false; break;
    default: failed = false;
  }
  process.exitCode = failed ? 1 : 0;
}

main();
