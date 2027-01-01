// diagnosis.mjs — 무료 3줄 핵심 진단 + 잠금(유료) 리포트 모델.
// 규칙 기반(LLM 없음). result 는 core-web.mjs 의 runWebLint() 결과.

const WHY = {
  'SPL-001': (n) => `스크린샷이 ${n}장뿐이면 스팀 첫 화면에서 게임이 '미완성'으로 읽히고, 위시리스트 전환율이 떨어집니다.`,
  'SPL-002': () => '해상도·비율이 규격 밖이면 스팀 클라이언트에서 잘리거나 흐리게 보여 첫인상이 깎입니다.',
  'SPL-003': () => '같은 스크린샷이 반복되면 실제 플레이 분량이 적다는 인상을 줍니다.',
  'SPL-004': () => '짧은 설명이 비면 검색·추천 카드에서 게임이 무엇인지 전달되지 않습니다.',
  'SPL-005': () => '300자를 넘으면 카드에서 잘려 핵심 문장이 사라집니다.',
  'SPL-006': () => '짧은 설명에 서식이 들어가면 스팀이 그대로 노출해 깨진 문장으로 보입니다.',
  'SPL-007': () => '“곧 출시”·“한정 판매” 같은 시간성 문구는 스팀 가이드 위반이고, 시간이 지나면 거짓 정보가 됩니다.',
  'SPL-008': () => '지원하지 않는 언어는 스팀 API가 영어 원문을 그대로 돌려줍니다. 그 언어 유저에게는 번역이 안 된 페이지로 보입니다.',
  'SPL-009': () => '지원 언어에 체크돼 있는데 번역이 없으면, 번역된 줄 알고 들어온 유저가 바로 이탈합니다.',
  'SPL-010': () => '짧은 설명 안의 외부 링크는 스팀 심사에서 지적되는 항목입니다.',
  'SPL-011': () => 'BBCode/HTML 짝이 틀어지면 About이 깨진 태그째로 노출됩니다.',
  'SPL-012': () => 'About이 영어 원문 그대로면, 짧은 설명만 번역하고 본문은 버린 페이지가 됩니다.',
  'SPL-013': () => 'About이 600자 미만이면 구매 판단에 필요한 정보(무엇을 하는 게임인지, 어떻게 노는지)가 부족합니다.',
  'SPL-014': () => 'About에 이미지가 없으면 긴 글만 이어져 읽히지 않습니다.',
  'SPL-015': () => '최소 사양이 없으면 구매 전에 돌아가는지 확인할 수 없어 환불·부정 리뷰로 이어집니다.',
  'SPL-016': () => '장르가 비면 스팀 추천·태그 노출에서 빠집니다.',
  'SPL-017': () => '출시일이 “곧 출시”인데 과거 날짜면 페이지가 방치된 인상을 줍니다.',
  'SPL-018': () => '언어 표를 읽지 못하면 지원 언어가 실제와 다르게 보일 수 있습니다.',
  'SPL-019': () => '트레일러가 없으면 게임의 실제 플레이를 보여 줄 수단이 스크린샷뿐입니다.',
  'SPL-020': () => '유료 게임인데 가격이 없으면 구매 버튼이 뜨지 않습니다.',
};

// 카피 리라이트 체크리스트(유료 리포트 본문) — 12항목
export const CHECKLIST = [
  { id: 'C01', title: '짧은 설명 재작성(언어별 1문장: 무엇을·어떻게·왜)', rules: ['SPL-004', 'SPL-005', 'SPL-006', 'SPL-008'] },
  { id: 'C02', title: 'About 번역 초안(영어 원문 → 대상 언어, 600자 이상)', rules: ['SPL-012', 'SPL-013'] },
  { id: 'C03', title: '지원 언어 표 정리(번역 없는 언어 체크 해제 또는 번역 추가)', rules: ['SPL-009', 'SPL-018'] },
  { id: 'C04', title: '시간성 문구 제거(“출시 기념·곧 출시·한정” 등)', rules: ['SPL-007'] },
  { id: 'C05', title: '스크린샷 5장 구성안(첫 장 후킹 · 게임플레이 · UI · 세계관)', rules: ['SPL-001', 'SPL-002', 'SPL-003'] },
  { id: 'C06', title: 'About 이미지 배치(문단 2~3개마다 1장)', rules: ['SPL-014'] },
  { id: 'C07', title: 'BBCode/HTML 태그 짝 정리', rules: ['SPL-011'] },
  { id: 'C08', title: '시스템 요구사항 표 채우기(최소/권장, OS·CPU·RAM·GPU·저장공간)', rules: ['SPL-015'] },
  { id: 'C09', title: '장르·태그 점검(추천 노출용)', rules: ['SPL-016'] },
  { id: 'C10', title: '출시일·가격 정보 확정', rules: ['SPL-017', 'SPL-020'] },
  { id: 'C11', title: '트레일러 유무 결정(30초 게임플레이 컷)', rules: ['SPL-019'] },
  { id: 'C12', title: '캡슐 문구 금지·로고 가독성·Library hero 안전영역(860×380) 수동 확인', rules: [] },
];

const RULE_TITLE = (result, id) => (result.rules.find((r) => r.id === id) || {}).title || id;

function groupByRule(issues) {
  const map = new Map();
  for (const i of issues) {
    const g = map.get(i.id) || { id: i.id, count: 0, langs: [], items: [] };
    g.count++;
    if (i.lang && !g.langs.includes(i.lang)) g.langs.push(i.lang);
    g.items.push(i);
    map.set(i.id, g);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

function langList(langs) {
  if (!langs.length) return '';
  return `(${langs.join(' · ')})`;
}

/** 무료 3줄 진단. 항상 정확히 3줄. */
export function freeDiagnosis(result) {
  const { score, summary, issues } = result;
  const groups = groupByRule(issues);
  const name = result.name || `app ${result.appid}`;
  const langCount = result.checkedLangs.length;

  if (!issues.length) {
    const uncovered = summary.skipped;
    return {
      verdict: score >= 100 ? 'clean' : 'minor',
      lines: [
        `① ${name} — 28룰 중 ${summary.rulesEvaluated}룰 자동 평가, 결함 0건 · 점수 ${score}/100`,
        `② ${langCount}개 언어(${result.checkedLangs.join(' · ')})의 짧은 설명·About·스크린샷·언어 표에서 걸리는 곳이 없습니다.`,
        `③ 자산 8룰(캡슐·hero·스크린샷 파일 규격)과 수동 4항목은 ${uncovered}룰이 건너뛰어졌어요 — 파일 폴더와 함께 점검하면 그 부분까지 확인합니다.`,
      ],
      biggest: null,
      groups,
    };
  }

  const top = groups[0];
  const topLangs = langList(top.langs);
  const topTitle = RULE_TITLE(result, top.id);
  const topWhy = (WHY[top.id] || (() => '스토어 페이지 품질 기준에 걸립니다.'))(top.count);

  const second = groups[1];
  const line1 = `① ${name} — ${summary.failed}룰 실패 · 결함 ${issues.length}건(심각 ${summary.error} · 보통 ${summary.warn} · 참고 ${summary.info}) · 점수 ${score}/100. 가장 큰 결함은 ${top.id} ${topTitle} ${top.count}건 ${topLangs}`;
  const line2 = `② ${topWhy}${second ? ` (다음은 ${second.id} ${RULE_TITLE(result, second.id)} ${second.count}건${langList(second.langs)})` : ''}`;
  const suggestion = (top.items.find((i) => i.suggestion) || {}).suggestion || '해당 언어의 번역·메타데이터를 먼저 채우면 점수가 바로 올라갑니다.';
  const line3 = `③ ${suggestion} 전체 28룰 근거·언어별 표·카피 리라이트 체크리스트는 유료 리포트에 있습니다.`;

  return { verdict: score >= 75 ? 'minor' : score >= 40 ? 'serious' : 'critical', lines: [line1, line2, line3], biggest: top.id, groups };
}

/** 잠금(유료) 리포트 미리보기 모델 — 구조만 보여 주고 값은 가린다. */
export function lockedPreview(result) {
  const groups = groupByRule(result.issues);
  const applicable = CHECKLIST.filter((c) => c.rules.length === 0 || c.rules.some((id) => groups.some((g) => g.id === id)));
  return {
    rulesTotal: result.summary.rulesTotal,
    evaluated: result.summary.rulesEvaluated,
    failedRules: result.summary.failed,
    issueCount: result.issues.length,
    ruleRows: result.rules.map((r) => ({ id: r.id, title: r.title, mode: r.mode, status: r.status, issues: r.issues })),
    langRows: Object.entries(result.langs).map(([code, l]) => ({
      code, label: l.label, fallback: l.fallback, supportedInTable: l.supportedInTable,
    })),
    checklistTotal: CHECKLIST.length,
    checklistApplicable: applicable.length,
    checklist: CHECKLIST.map((c) => ({ id: c.id, title: c.title })),
  };
}
