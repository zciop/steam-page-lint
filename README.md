# steam-page-lint

[![CI](https://github.com/zciop/steam-page-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/zciop/steam-page-lint/actions/workflows/ci.yml)

**Pre-launch lint for Steam store pages.** 28 deterministic rules for screenshots, short-description translation fallbacks, About BBCode/HTML, system requirements, release dates and local Steamworks capsule assets — a zero-dependency CLI and GitHub Action with text, JSON, Markdown and SARIF 2.1.0 output.

스팀 출시 전 스토어 페이지 프리플라이트 CLI입니다. `short_description` 영어 폴백(미지원 언어는 Steam `appdetails` API가 영어 원문을 그대로 돌려줍니다), 지원 언어 표와 번역 불일치, 스크린샷 장수·해상도·중복, 짧은 설명 길이·서식·시간성 문구·URL, About BBCode/HTML 짝, About 번역 누락·길이·이미지, 시스템 요구사항, 장르·출시일·트레일러·가격, 그리고 로컬 캡슐·스크린샷 파일 규격까지 **28개 룰**로 잡아냅니다. 의존성 0개, Node 18+ 에서 바로 실행됩니다.

```
✖ SPL-008   [ko]         번역 폴백: [ko] 짧은 설명이 [en] 원문과 같습니다
    evidence: short_description(ko) == short_description(en)
✖ SPL-012   [ko]         [ko] About이 [en] 원문과 같습니다 (번역 누락/폴백)
    evidence: about(ko) == about(en)
ℹ SPL-014    About 섹션에 이미지가 없습니다
    evidence: about html <img> count == 0
```

> **Scope, honestly (정직한 범위):** v0.1.0 is a **static, deterministic preflight** over public Steam data (`appdetails` API + store HTML) and local asset files. The 20 remote rules and 8 asset rules shipped are all implemented and tested. Four Steamworks checks that need a real browser render or the Steamworks back office are **not automated** and are listed under [Limitations & roadmap](#limitations--roadmap): capsule text ban, logo legibility, Library hero safe area (860×380), and the 5 gameplay-tagged screenshots.

**▶ 라이브 데모 (브라우저 · 설치 없음):** <https://zciop.github.io/steam-page-lint/> — 실제 스팀 게임 3종의 공개 데이터(Slotbound 100점 · The Falling Skies 47점 · Pinch N Roll 9점)로 **무료 3줄 진단 → 잠금 28룰 리포트 UI**를 바로 체험할 수 있습니다. 같은 단일 HTML이 [`docs/steam-page-lint-audit.html`](docs/steam-page-lint-audit.html)에도 있고, 브라우저 이식 엔진과 빌드 소스는 [`web/`](web/)에 있습니다(오프라인 동작 · 외부 요청 0).

**Paid multilingual QA report (free 3-line diagnosis → ₩49,000, deep ₩149,000)** — send a Steam app ID; I run `steam-page-lint` (28 rules) across your store page languages, add the 4 manual checks the tool can't automate, and return a report with fix-ready copy. Open a [`qa-request` issue](https://github.com/zciop/steam-page-lint/issues/new?template=qa-request.yml) to apply. The tool itself stays free (MIT).

## 유료 점검 — Steam 스토어 다국어 QA 리포트

무료 CLI·GitHub Action(`steam-page-lint`)은 그대로 MIT로 공개되어 있습니다. 유료 상품은 **제가 대신 돌려 드리는 리포트**입니다.

**무료 3줄 진단** — 스팀 AppID/URL만 주시면 원격 20룰로 점검해 **3줄 요약**을 무료로 회신합니다. → [이슈: 무료 3줄 진단 / 유료 리포트 신청](https://github.com/zciop/steam-page-lint/issues/new?template=qa-request.yml)

| | 무료 3줄 진단 | 본편 ₩49,000 | 딥 ₩149,000 |
|---|---|---|---|
| 28룰 자동 점검 (원격 20 · `en,ko,ja,zh-Hans`) | 3줄 요약 | 전체 리포트 (HTML/MD) | 전체 리포트 |
| 자산 8룰 (`SPL-A01`~`A08`) | — | 자산 폴더 제공 시 | 자산 폴더 제공 시 |
| 수동 확인 4항목* | — | ✓ | ✓ |
| 고칠 문구·체크리스트 | — | ✓ | ✓ |
| 경쟁작 비교 · 스크린샷 카피 제안 | — | — | ✓ |

\* 캡슐 문구 금지 · 로고 가독성 · Library hero 안전영역(860×380) · 게임플레이 태그 스크린샷 5장 — [Limitations & roadmap](#limitations--roadmap)대로 자동화하지 않는 4항목입니다.

**정직한 범위** — v0.1.0은 공개 Steam 데이터(`appdetails` + 스토어 HTML)와 로컬 자산 파일만 보는 정적 프리플라이트입니다. 번역의 의미 품질은 판정하지 않고 **원문과 같은지(폴백)만** 결정론적으로 봅니다. LLM 번역 평가는 이 리포트에 포함되지 않습니다. 브라우저 렌더·Steamworks 백오피스가 필요한 항목은 자동화하지 않았습니다.

**무료로 직접 돌려 보기** — `node src/cli.mjs --app-id <appid> --langs en,ko,ja,zh-Hans --format markdown`

---

## Quick start

```bash
# from a checkout — no install step
node src/cli.mjs --file examples/bad-sample  --assets examples/bad-sample/assets   # exit 1 · score 0  · 28/28 rules failed
node src/cli.mjs --file examples/good-sample --assets examples/good-sample/assets  # exit 0 · score 100 · 28/28 rules passed

# from npm (once published) — real app (fetches the public appdetails API + store HTML, 1 s spacing, 24 h cache)
npx steam-page-lint --app-id 4197610 --langs en,ko,ja,zh-Hans --format markdown --out report.md --fail-on error

# 4 languages + JSON
npx steam-page-lint --app-id 4197610 --langs en,ko,ja,zh-Hans --format json --out report.json

# local capsule / screenshot folder only
npx steam-page-lint --file examples/fixtures/4197610 --assets ./store_assets --format markdown

# config file
npx steam-page-lint --config .steam-page-lint.json
```

The bundled fixture `examples/fixtures/4197610/` is real Steam data (app 4197610, 5 languages + a trimmed Korean store page). Running it offline scores **79/100** and finds the real Korean fallback:

```bash
node src/cli.mjs --app-id 4197610 --fixtures examples/fixtures/4197610 --langs en,ko,ja,zh-Hans
# Steam page score 79/100 · 28 rules (20 evaluated · 17 passed · 3 failed · 8 skipped) · ✖ 2 · ▲ 0 · ℹ 1
```

### CLI options

| Option | Description |
|---|---|
| `--app-id <n>` (`--appid`) | Steam appid — fetches the public `appdetails` API per language + the store HTML page |
| `--file <dir\|json>` | Local input (repeatable). A directory with `appdetails.<lang>.json`, `<appid>.<steamLang>.json`, `store.<lang>.html`, `bundle.json`; or a single JSON; or `ko=path.json` pairs |
| `--html <lang=path.html>` | Store HTML file for a language (repeatable) |
| `--lang <code>` | Language of a single `--file` JSON |
| `--fixtures <dir>` | With `--app-id`: read fixtures instead of the network (fully offline) |
| `--assets <dir>` (`--assets-dir`) | Local Steamworks capsule / screenshot folder (rules `SPL-A01…A08`) |
| `--langs <list>` | Languages to check (default `en,ko,ja,zh-Hans`) |
| `--source-lang <code>` | Source language for fallback comparison (default `en`) |
| `--format <text\|json\|markdown\|sarif>` | Output format (`md` = `markdown`; default `text`) |
| `--output <file>` (`--out`) | Write the report to a file |
| `--fail-on <error\|warn\|info\|none>` | Exit 1 when findings at/above this severity exist (default `error`) |
| `--ignore <ids>` | Comma-separated rule IDs to skip |
| `--config <path>` | `.steam-page-lint.json` (auto-discovered in cwd when omitted) |
| `--cache-dir <dir>` / `--cache-ttl <hours>` | Cache location (default `.steam-page-lint-cache`) and TTL (default 24 h); `--cache-dir none` disables |
| `--delay <ms>` | Spacing between remote requests (default 1000 ms) |
| `--no-html` | Don't fetch store HTML in remote mode (HTML-dependent rules are skipped) |
| `--rules` | List all 28 rules |
| `--no-color` | Disable ANSI colors (also honours `NO_COLOR`) |
| `-v, --version` / `-h, --help` | Version / help |

**Exit codes:** `0` clean (under `--fail-on`), `1` findings at/above `--fail-on`, `2` usage / network / parse error.

**Language codes:** CLI codes map to Steam `l=` codes — `ko→koreana`, `ja→japanese`, `zh-Hans→schinese`, `zh-Hant→tchinese`, `en→english`, `pt-BR→brazilian`, `es-419→latam`, and 24 more (`src/langs.mjs`). `koreana`, `ko-KR`, `zh-CN` etc. are accepted on input too.

**Steam etiquette:** `appdetails` / store HTML requests are spaced 1 s apart, cached for 24 h, retried on 429/5xx, and sent with `User-Agent: steam-page-lint/0.1.0 (+https://github.com/zciop/steam-page-lint)`. Only public pages are read — no login, no Steamworks API key.

---

## Rules — 28 total (20 remote + 8 assets)

### Remote — appdetails + store HTML (20)

| ID | Rule | Check | Severity | Source |
|---|---|---|---|---|
| SPL-001 | 스크린샷 5장 이상 | `screenshots.length >= 5` | error | appdetails |
| SPL-002 | 스크린샷 1920×1080 이상 · 16:9 | resolution parsed from each `path_full` CDN URL | error | appdetails |
| SPL-003 | 스크린샷 중복 | duplicate CDN path | warn | appdetails |
| SPL-004 | 짧은 설명 존재 | `short_description` non-empty and ≥ 10 chars per language | error | appdetails |
| SPL-005 | 짧은 설명 300자 이하 | `short_description` ≤ 300 chars per language | warn | appdetails |
| SPL-006 | 짧은 설명 평문 | no line breaks, HTML or BBCode | warn | appdetails |
| SPL-007 | 시간성 문구 없음 | dictionary: Now Available, Coming soon, 출시 기념, 発売中, 现已推出 … | warn | appdetails |
| SPL-008 | 번역 폴백 탐지 | target `short_description` == source text → Steam API fallback | error | appdetails (all langs) |
| SPL-009 | 지원 언어 ↔ 번역 불일치 | lang listed in `supported_languages` yet `short_description` == source | error | appdetails |
| SPL-010 | 짧은 설명에 URL 없음 | `https?://` or `www.` present | warn | appdetails |
| SPL-011 | About BBCode/HTML 짝·중첩 | stack parser on About (`[b]…[/b]`, HTML tags) | error | store HTML / appdetails |
| SPL-012 | About 번역 누락 | target About empty or identical to source About | error | store HTML / appdetails |
| SPL-013 | About 길이 ≥ 600자 | plain-text About length per language | warn | store HTML / appdetails |
| SPL-014 | About 이미지 존재 | ≥ 1 `<img>` in About | info | store HTML / appdetails |
| SPL-015 | 시스템 요구사항(최소) | at least one enabled platform has `requirements.minimum` | error | appdetails |
| SPL-016 | 장르 1개 이상 | `genres.length >= 1` | warn | appdetails |
| SPL-017 | 출시일 모순 없음 | `coming_soon=true` with past / missing date (and released but TBA) | warn | appdetails |
| SPL-018 | 언어 테이블 파싱 성공 | `#languageTable` exists with ≥ 1 language row | warn | store HTML |
| SPL-019 | 트레일러 1개 이상 | `movies.length >= 1` | info | appdetails |
| SPL-020 | 가격 정보 존재 | paid product has `price_overview` (free passes) | info | appdetails |

### Assets — local upload files (8)

Drop your Steamworks store assets in a folder (`--assets ./store_assets`):

| ID | Rule | File pattern (case-insensitive) | Required | Severity |
|---|---|---|---|---|
| SPL-A01 | Header capsule | `header_capsule.*` | 920×430 | error |
| SPL-A02 | Small capsule | `small_capsule.*` | 462×174 | error |
| SPL-A03 | Main capsule | `main_capsule.*` | 1232×706 | error |
| SPL-A04 | Vertical capsule | `vertical_capsule.*` | 748×896 | error |
| SPL-A05 | Library capsule | `library_capsule.*` | 600×900 | error |
| SPL-A06 | Library hero | `library_hero.*` | 3840×1240 `.png` | error |
| SPL-A07 | Library logo | `library_logo.*` | transparent PNG, width 1280 or height 720 | error |
| SPL-A08 | 스크린샷 파일 세트 | `screenshots/*` (or `screenshot_*.png`) | ≥ 5 files, each ≥ 1920×1080, 16:9 | error |

Image dimensions are read from the file headers with a built-in PNG/JPEG/WebP reader — zero dependencies.

### Scoring

`score = 100 − error×10 − warn×3 − info×1`, clamped to 0–100. A rule that cannot run because its input is missing (e.g. asset rules without `--assets`, or `SPL-018` without store HTML) is reported as **skipped**, not silently passed or failed.

---

## Configuration — `.steam-page-lint.json`

```json
{
  "appid": 4197610,
  "langs": ["en", "ko", "ja", "zh-Hans"],
  "sourceLang": "en",
  "assetsDir": "./store_assets",
  "ignore": ["SPL-019"],
  "severity": { "SPL-013": "warn", "SPL-005": "off" },
  "cacheTtlHours": 24,
  "failOn": "error",
  "format": "text",
  "output": "steam-page-lint-report.md"
}
```

- `severity` accepts `error` · `warn` · `info` · `off` per rule ID; `ignore` skips a rule entirely.
- Local runs can point at fixtures instead of the API: `"file": ["./fixtures/app-4197610"]`.
- JSON Schema for editors: [`schema/steam-page-lint.config.schema.json`](schema/steam-page-lint.config.schema.json).

### JSON output

```json
{
  "tool": "steam-page-lint",
  "version": "0.1.0",
  "appid": 4197610,
  "generatedAt": "2026-12-30T00:00:00.000Z",
  "sourceLang": "en",
  "score": 79,
  "summary": { "error": 2, "warn": 0, "info": 1, "passed": 17, "failed": 3, "skipped": 8, "disabled": 0, "total": 3, "rulesTotal": 28, "rulesEvaluated": 20 },
  "langs": {
    "ko": { "steamLang": "koreana", "label": "한국어", "supportedInTable": false, "shortDescriptionLength": 298, "fallback": true, "aboutLength": 2108, "aboutImages": 0 }
  },
  "issues": [
    { "id": "SPL-008", "severity": "error", "lang": "ko",
      "message": "번역 폴백: [ko] 짧은 설명이 [en] 원문과 같습니다",
      "evidence": "short_description(ko) == short_description(en)" }
  ],
  "rules": [
    { "id": "SPL-001", "title": "스크린샷 5장 이상", "mode": "remote", "severity": "error", "status": "pass", "issues": 0 }
  ],
  "warnings": []
}
```

---

## GitHub Action

```yaml
name: steam-page-lint
on:
  workflow_dispatch:
  schedule: [{ cron: '0 0 * * 1' }]   # Monday 09:00 KST
  push: { paths: ['store_assets/**'] }

permissions:
  contents: read
  security-events: write

jobs:
  steam-page:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: zciop/steam-page-lint@v1
        with:
          appid: '4197610'
          langs: 'en,ko,ja,zh-Hans'
          assets-dir: './store_assets'
          fail-on: error
          report: steam-page-lint-report.md
          sarif: steam-page-lint.sarif
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with: { sarif_file: steam-page-lint.sarif }
```

`action.yml` is a composite action: it runs `node src/cli.mjs` from the action's own checkout (or `npx steam-page-lint@<version>` when `version` is set), writes the report and SARIF files, and exposes `score`, `errors`, `warnings`, `infos` outputs. A full example workflow lives in [`examples/.github/workflows/steam-page-lint.yml`](examples/.github/workflows/steam-page-lint.yml).

*Tag `v1` follows the v0.1.0 release; pinned tags are `v0.1.0` and `v1`.*

---

## Local fixtures & tests

```
examples/
├─ bad-sample/     appdetails ×4 + store.ko.html + assets/ → exit 1, score 0, 28/28 rules fail (41 findings)
├─ good-sample/    appdetails ×4 + store ×4 + assets/     → exit 0, score 100, 28/28 rules pass
└─ fixtures/4197610/  real Steam data: appdetails ×5 (en, koreana, japanese, schinese, tchinese) + trimmed Korean store page
tests/             78 tests (node:test) — rule unit tests, image/storepage parsers, mock fetch + cache, reporters/SARIF, CLI
```

```bash
npm test          # node --test tests/*.test.mjs  → 78 pass
```

Fixture formats accepted by `--file`:

- Directory: `appdetails.<lang>.json`, `<appid>.<steamLang>.json`, `store.<lang>.html`, `<appid>.<steamLang>.html`, or `bundle.json` (`{ "appid": …, "langs": { "ko": {…} }, "storePages": { "ko": "<html>" } }`).
- Single JSON: a raw Steam API response (`{ "<appid>": { "success": true, "data": {…} } }`) or a bare `data` object, with `--lang <code>`.
- `lang=path` pairs: `--file en=a.json --file ko=b.json --html ko=store.ko.html`.

---

## Limitations & roadmap

Automated in v0.1.0: all 28 rules above. **Not automated** (need a real browser render or the Steamworks back office — kept as a manual checklist):

- Capsule image text ban (no text other than the game title) — manual review
- Logo legibility — manual review
- Library hero safe area (860×380) — manual review
- Gameplay-tagged screenshots (5 tags in Steamworks) — Steamworks back office only

Roadmap: sticky PR comment reporter (needs `GITHUB_TOKEN`), multi-app config, LLM translation-quality checks (a separate paid product, not part of this OSS core), PDF report. The core stays deterministic and dependency-free.

## Release status

- Repository: https://github.com/zciop/steam-page-lint (MIT © 2026 zciop)
- Tags: `v0.1.0` (release) and `v1` (moving major tag)
- CI: GitHub Actions on Node 18 / 20 / 22 — `npm test`, bad/good sample exit codes, SARIF validation
- npm: **not published yet** (`npm publish --access public` once a maintainer logs in)
- Web audit prototype (v0.2): GitHub Pages <https://zciop.github.io/steam-page-lint/> — `docs/index.html` (+ `docs/steam-page-lint-audit.html`), source in `web/` (see [web/README.md](web/README.md)). Checkout buttons are still `aria-disabled` placeholders until a Polar/Gumroad product exists; the live page works offline on the 3 built-in samples, and an arbitrary AppID needs the local proxy `node web/serve.mjs` (Steam's API does not allow CORS).

## License

MIT © 2026 zciop
