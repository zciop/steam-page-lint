# steam-page-lint web — 브라우저 셀프서브 감사 (v0.2)

스팀 스토어 페이지를 브라우저에서 바로 점검하는 **단일 오프라인 HTML** 프로토타입입니다.
CLI(`src/core.mjs`, 28룰)의 원격 20룰을 브라우저로 이식해 **같은 룰 순서·같은 점수식**으로 계산하고, 결과를 이렇게 보여 줍니다.

1. **무료 3줄 진단** — 점수/등급, 언어별 짧은 설명 길이·폴백 배지, ①무엇이 걸렸나 ②유저에게 어떻게 보이나 ③해결 한 문장
2. **잠금(유료) 리포트** — 28룰 표(판정 흐림) + 카피 리라이트 체크리스트 12항목 + 잠금 오버레이

**라이브:** <https://zciop.github.io/steam-page-lint/> — `docs/index.html`은 이 폴더의 `build.mjs` 출력과 같은 파일입니다(`docs/steam-page-lint-audit.html`도 동일).

## 내장 샘플 3종 (실제 공개 스팀 데이터 · CLI 리포트와 점수 일치)

| AppID | 게임 | 점수 | 내용 |
|---|---|---:|---|
| 4459590 | Slotbound | **100** | 13개 언어 전부 번역됨 — "결함 0건" 케이스 |
| 4427770 | The Falling Skies | **47** | ko·ja 짧은 설명/About 영어 폴백, zh-Hans About 343자 |
| 2769870 | Pinch N Roll | **9** | ko·ja·zh-Hans 3개 언어 전체 폴백 + About 이미지 0 |

## 구성

| 경로 | 설명 |
|---|---|
| `build.mjs` | 의존성 0 번들러 — `src/`·`vendor/`·`samples.json`을 `public/steam-page-lint-audit.html` 하나로 묶습니다 |
| `src/core-web.mjs` | CLI `core.mjs`의 브라우저판 (같은 룰 순서·같은 점수식) |
| `src/diagnosis.mjs` | 무료 3줄 진단 생성 + 잠금(유료) 리포트 모델 + 카피 리라이트 체크리스트 12항목 |
| `src/ui.js` · `src/styles.css` · `src/index.html` | 화면 |
| `vendor/{langs.mjs, rules/remote.mjs, steam/storepage.mjs}` | CLI 저장소 모듈의 복사본(원본과 byte 동일) |
| `samples.json` | 내장 샘플 3종 (실제 스팀 데이터에서 About·언어표만 남겨 자름) |
| `serve.mjs` | 로컬 프록시 + 정적 서버 — `node web/serve.mjs` → `http://127.0.0.1:8770/` |
| `tools/make-samples.mjs` | 캐시 폴더에서 `samples.json` 재생성 |

## 다시 빌드하기

```bash
# 저장소 루트에서
node web/build.mjs
# → web/public/steam-page-lint-audit.html
cp web/public/steam-page-lint-audit.html docs/index.html
cp web/public/steam-page-lint-audit.html docs/steam-page-lint-audit.html
```

샘플을 바꾸려면 `tools/make-samples.mjs`의 `SOURCES`에 각 게임의 `{appid}.{steamLang}.json`·`.html` 캐시 폴더를 지정합니다(기본 `web/cache/<appid>/`, 환경변수 `SPL_CACHE_<appid>`로 덮어쓰기).

## 실시간 AppID 조회 (로컬 프록시)

스팀 API는 CORS를 열지 않으므로, 내장 샘플 3종 밖의 임의 AppID는 `node web/serve.mjs`로 띄운 로컬 서버(`/api/audit?appid=…&langs=en,ko,ja,zh-Hans`)를 통해서만 조회됩니다. 요청 간 1초 간격 · 24시간 디스크 캐시 · 429/5xx 재시도 2회이며, GitHub Pages 같은 정적 호스팅에서는 내장 샘플만 동작합니다.

```bash
node web/serve.mjs                        # http://127.0.0.1:8770/ , 임의 AppID 실시간 조회
node web/serve.mjs --fixtures <cacheDir>  # 오프라인 (캐시 폴더의 {appid}.{steamLang}.json/.html 사용)
```

## 정직한 범위

- 원격 20룰만 실제 계산합니다. 자산 8룰(`SPL-A01`~`A08`)은 자산 폴더 업로드가 필요해 UI에서 `자산 필요`(skipped)로 표시하고, 수동 4항목(캡슐 문구 금지·로고 가독성·Library hero 안전영역·게임플레이 태그)은 자동화하지 않습니다.
- 결제 버튼(`[data-pay="basic|deep"]`)은 아직 `aria-disabled="true"` 자리 표시자입니다. Polar/Gumroad 상품을 만든 뒤 `src/ui.js`의 `renderLocked()`에서 체크아웃 URL로 바꾸면 됩니다. 지금 동작하는 것은 "신청 문구 복사"(클립보드)뿐이며 외부 발송은 없습니다.
- 유료 리포트 생성기(HTML/MD)·발송 흐름은 아직 없습니다.

## 검증 (빌드 당시 기록)

- 엔진 동등성: CLI `runLint` vs 브라우저 `runWebLint` — 실제 데이터 3종에서 점수·심각/보통/참고·이슈 목록·언어 요약이 완전 일치(15/15 PASS), 실제 CLI 리포트 점수(100/47/9)와도 일치
- Playwright E2E 19/19 PASS (데스크톱·390px 모바일, 오프라인 로드, 폴백 배지, 28룰 잠금 표, 결제 버튼 비활성, 신청 문구 복사, 프록시 실시간 경로, 콘솔 에러 0)
