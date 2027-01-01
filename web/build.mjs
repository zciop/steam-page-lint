// build.mjs — src/index.html + 스타일 + 브라우저 이식 엔진 + 샘플 데이터를 하나의 오프라인 HTML로 묶는다.
// (ESM import/export 를 걷어내고 IIFE 하나로 합치는 아주 단순한 번들러. 의존성 0.)
//
// 실행: node tools/make-samples.mjs && node build.mjs
// 출력: public/steam-page-lint-audit.html (더블클릭으로 열려도 동작 — 외부 요청 0)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = HERE; // build.mjs 는 프로젝트 루트에 있다

const MODULES = [
  'vendor/steam/storepage.mjs',
  'vendor/langs.mjs',
  'vendor/rules/remote.mjs',
  'src/core-web.mjs',
  'src/diagnosis.mjs',
  'src/ui.js',
];

function stripModuleSyntax(code) {
  return code
    // 한 줄짜리 import 전부 제거
    .replace(/^\s*import[^;]*;\s*$/gm, '')
    .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, '')
    // export 키워드 제거
    .replace(/^export\s+(default\s+)?(function|const|let|var|class|async)/gm, '$2')
    .replace(/^export\s*\{[^}]*\}\s*;?\s*$/gm, '')
    // 남은 import.meta 등 node 전용 표현 방어
    .replace(/import\.meta\.url/g, "'https://github.com/zciop/steam-page-lint'");
}

const bundle = MODULES.map((rel) => {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return `\n/* ===== ${rel} ===== */\n${stripModuleSyntax(code)}`;
}).join('\n');

const samples = fs.readFileSync(path.join(ROOT, 'samples.json'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');

const engine = `(function () {\n'use strict';\n${bundle}\n})();`;
const samplesJs = `window.SPL_SAMPLES = ${samples};`;

// 인라인 <script> 안에서 조기 종료를 일으키는 시퀀스를 중화한다.
const neutralize = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const out = html
  .replace('/*__CSS__*/', () => css)
  .replace('/*__SAMPLES__*/', () => neutralize(samplesJs))
  .replace('/*__ENGINE__*/', () => neutralize(engine));

const dest = path.join(ROOT, 'public', 'steam-page-lint-audit.html');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, out, 'utf8');

// 번들 문법 검사: Node에서 파싱만 시도 (DOM 없이도 syntax error 는 잡힌다)
try {
  new Function(engine);
  new Function(samplesJs);
} catch (e) {
  console.error('번들 문법 오류:', e.message);
  process.exit(1);
}

const size = fs.statSync(dest).size;
console.log(`built ${path.relative(ROOT, dest)} — ${(size / 1024).toFixed(1)}KB (외부 요청 0 · 오프라인 동작)`);
