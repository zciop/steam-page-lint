// ui.js — 셀프서브 감사 페이지 UI (번들 시 core-web.mjs·diagnosis.mjs 와 같은 스코프에서 돈다)
/* global SPL_SAMPLES, runWebLint, freeDiagnosis, lockedPreview, DEFAULT_LANGS, VERSION */

(function () {
  'use strict';

  const LANGS = ['en', 'ko', 'ja', 'zh-Hans'];
  const PRICE = { basic: '₩49,000', deep: '₩149,000' };
  const $ = (sel) => document.querySelector(sel);

  const state = { result: null, sample: null, busy: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function scoreColor(score) {
    if (score >= 90) return '#1F6F5C';
    if (score >= 75) return '#5C7A3F';
    if (score >= 40) return '#B0761A';
    return '#B0402E';
  }
  function gradeOf(score) {
    if (score >= 95) return '출시 준비 완료';
    if (score >= 75) return '작은 결함만 정리하면 됨';
    if (score >= 40) return '번역·메타데이터 손봐야 함';
    return '출시 전 큰 결함';
  }
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ---------------------------------------------------------------- 데이터
  function sampleList() {
    return (window.SPL_SAMPLES && window.SPL_SAMPLES.samples) || [];
  }
  function findSample(appid) {
    return sampleList().find((s) => String(s.appid) === String(appid)) || null;
  }
  function unwrap(entry) {
    const k = Object.keys(entry || {})[0];
    return (entry && entry[k] && entry[k].data) || null;
  }
  function lintSample(sample) {
    const dataByLang = {};
    for (const lang of Object.keys(sample.langs)) {
      const d = unwrap(sample.langs[lang]);
      if (d) dataByLang[lang] = d;
    }
    return runWebLint({ appid: sample.appid, dataByLang, storePages: sample.storePages || {}, langs: LANGS });
  }

  async function lintLive(appid) {
    // serve.mjs(로컬 프록시) 가 있으면 실시간, 없으면 안내만.
    if (!/^https?:$/.test(location.protocol)) return { error: 'offline' };
    try {
      const res = await fetch(`/api/audit?appid=${encodeURIComponent(appid)}&langs=${LANGS.join(',')}`, { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { error: body.error || ('HTTP ' + res.status), detail: body.detail || '' };
      }
      const payload = await res.json();
      return { result: runWebLint({ appid, dataByLang: payload.dataByLang, storePages: payload.storePages || {}, langs: LANGS }) };
    } catch (e) {
      return { error: 'proxy', detail: String((e && e.message) || e) };
    }
  }

  // ---------------------------------------------------------------- 렌더
  function renderFree(result) {
    const d = freeDiagnosis(result);
    const color = scoreColor(result.score);
    const grade = gradeOf(result.score);
    const langPills = result.checkedLangs.map((l) => {
      const row = result.langs[l] || {};
      const bad = row.fallback ? ' · 폴백' : '';
      return `<span class="lang-pill">${esc(row.label || l)} <b>${row.shortDescriptionLength || 0}</b>자${bad}</span>`;
    }).join('');

    return `
      <section class="card verdict" id="freeReport">
        <div class="verdict-top">
          <div class="score-box">
            <div><span class="score-num" style="color:${color}">${result.score}</span><span class="score-of">/100</span></div>
            <div class="score-grade">${esc(grade)}</div>
            <div class="score-bar"><span style="width:${result.score}%;background:${color}"></span></div>
          </div>
          <div class="meta">
            <h3>${esc(result.name || 'app ' + result.appid)}</h3>
            <div class="sub">AppID ${esc(String(result.appid || '-'))} · ${result.summary.rulesEvaluated}/${result.summary.rulesTotal}룰 자동 평가 · 언어 ${result.checkedLangs.length}개</div>
            <div class="chips">
              <span class="tag error">심각 ${result.summary.error}</span>
              <span class="tag warn">보통 ${result.summary.warn}</span>
              <span class="tag info">참고 ${result.summary.info}</span>
              <span class="tag ok">통과 ${result.summary.passed}</span>
            </div>
            <div class="langs" style="margin-top:10px">${langPills}</div>
          </div>
        </div>
        <div class="lines">
          ${d.lines.map((l, i) => `<div class="line"><span class="n">${['①', '②', '③'][i]}</span><span>${esc(l.replace(/^[①②③]\s*/, ''))}</span></div>`).join('')}
        </div>
        <div class="note">무료 진단은 <b>3줄</b>까지입니다. 아래 유료 리포트에는 28룰 전부의 근거·언어별 표·고칠 문구 체크리스트가 들어갑니다.</div>
      </section>`;
  }

  function renderLocked(result) {
    const locked = lockedPreview(result);
    const rows = locked.ruleRows.map((r) => `
      <tr>
        <td class="id">${esc(r.id)}</td>
        <td>${esc(r.title)}</td>
        <td class="st ${r.mode === 'assets' ? 'skipped' : ''}">${r.mode === 'assets' ? '자산 필요' : '🔒'}</td>
      </tr>`).join('');
    const checks = locked.checklist.map((c) => `<div class="check-item"><span class="idx">${esc(c.id)}</span><span>${esc(c.title)}</span></div>`).join('');

    return `
      <section class="card locked" id="lockedReport">
        <div class="lock-head">
          <h2>유료 리포트 미리보기 — 전체 28룰 · 카피 리라이트 체크리스트</h2>
          <p class="sub">${locked.issueCount}건의 결함 근거, 언어별 짧은 설명/About 표, 고칠 문구 12항목(이 페이지 해당 ${locked.checklistApplicable}개)이 들어갑니다.</p>
        </div>
        <div class="lock-body">
          <div class="blur">
            <table class="rules">
              <thead><tr><th>룰</th><th>항목</th><th>판정</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <div class="checklist">${checks}</div>
          </div>
          <div class="lock-veil">
            <div class="lock-box">
              <div class="lock-icon" aria-hidden="true">🔒</div>
              <h3>전체 28룰 상세 리포트 + 카피 리라이트 체크리스트</h3>
              <p>본편 ${PRICE.basic} · 딥 ${PRICE.deep} — 결제 링크(Polar/Gumroad) 연결 예정. 지금은 아래 버튼으로 신청 문구를 복사해 보낼 수 있어요.</p>
              <div class="pay">
                <button class="btn pay-btn" type="button" data-pay="basic" aria-disabled="true" title="결제 링크 연결 예정">본편 ${PRICE.basic}</button>
                <button class="btn pay-btn" type="button" data-pay="deep" aria-disabled="true" title="결제 링크 연결 예정">딥 ${PRICE.deep}</button>
              </div>
              <div class="pay-note">결제 링크 자리: <code>data-pay="basic|deep"</code> → Polar 체크아웃 URL 로 교체</div>
            </div>
          </div>
        </div>
      </section>`;
  }

  function renderMessage(text) {
    return `<div class="card" style="padding:18px 20px"><div class="msg" style="margin:0">${text}</div></div>`;
  }

  function render() {
    const root = $('#result');
    if (!state.result) { root.innerHTML = ''; return; }
    root.innerHTML = renderFree(state.result) + renderLocked(state.result);
  }

  async function run(appidRaw) {
    if (state.busy) return;
    const raw = String(appidRaw == null ? $('#appid').value : appidRaw).trim();
    const fromUrl = /store\.steampowered\.com\/app\/(\d+)/i.exec(raw);
    const appid = fromUrl ? fromUrl[1] : (/^\d+$/.test(raw) ? raw : '');
    const root = $('#result');
    if (!appid) {
      root.innerHTML = renderMessage('AppID(숫자) 또는 스팀 상점 URL을 넣어 주세요. 예: <b>4459590</b> · https://store.steampowered.com/app/4459590/');
      return;
    }
    state.busy = true;
    const sample = findSample(appid);
    if (sample) {
      state.sample = sample;
      state.result = lintSample(sample);
      render();
      state.busy = false;
      return;
    }
    root.innerHTML = renderMessage('AppID <b>' + esc(appid) + '</b> 는 내장 샘플이 아니에요. 실시간 조회를 시도하는 중…');
    const live = await lintLive(appid);
    state.busy = false;
    if (live.result) {
      state.sample = null;
      state.result = live.result;
      render();
      return;
    }
    const why = live.error === 'offline'
      ? '이 파일은 오프라인 단일 HTML이라 Steam API를 직접 부를 수 없어요(스팀 API는 CORS를 열지 않습니다).'
      : (live.error === 'proxy' ? '로컬 프록시(serve.mjs)에 연결하지 못했어요.' : 'Steam API 응답 오류: ' + esc(live.error));
    root.innerHTML = renderMessage(
      why + '<br><br>오프라인 데모는 실제 데이터 3종(Slotbound·The Falling Skies·Pinch N Roll)만 지원합니다. '
      + '임의 AppID를 보려면 <code>node serve.mjs</code>(로컬 프록시)로 열거나 CLI를 쓰세요: '
      + '<code>node src/cli.mjs --app-id ' + esc(appid) + ' --langs en,ko,ja,zh-Hans --format markdown</code>'
    );
  }

  function bind() {
    $('#runBtn').addEventListener('click', () => run());
    $('#appid').addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
    document.body.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-sample]');
      if (chip) {
        $('#appid').value = chip.getAttribute('data-sample');
        run(chip.getAttribute('data-sample'));
        return;
      }
      const pay = e.target.closest('[data-pay]');
      if (pay) {
        const plan = pay.getAttribute('data-pay');
        const text = `steam-page-lint 유료 리포트 신청 — ${plan === 'deep' ? '딥 ' + PRICE.deep : '본편 ' + PRICE.basic}\nAppID: ${state.result ? state.result.appid : '(미지정)'}\n게임: ${state.result ? state.result.name : ''}\n언어: en,ko,ja,zh-Hans\n(내 점수: ${state.result ? state.result.score : '-'}/100 · 결함 ${state.result ? state.result.issues.length : '-'}건)`;
        const done = () => toast('신청 문구를 복사했어요 — 메일·DM에 붙여 넣으세요');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, () => toast('복사하지 못했어요'));
        } else {
          toast('이 브라우저에서는 복사가 안 돼요');
        }
      }
    });
  }

  function sampleChips() {
    return sampleList().map((s) => {
      const r = lintSample(s);
      return `<button class="chip" type="button" data-sample="${s.appid}">${esc(s.name)} <span class="score">${r.score}점</span></button>`;
    }).join('');
  }

  function boot() {
    const chips = $('#samples');
    if (chips) chips.innerHTML = '<span class="lab">실제 데이터 샘플:</span> ' + sampleChips();
    const v = $('#version');
    if (v) v.textContent = 'v' + VERSION;
    bind();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
