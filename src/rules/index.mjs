// rules/index.mjs — the rule registry: 20 remote (SPL-001…020) + 8 assets (SPL-A01…A08) = 28 rules.
import { REMOTE_RULES } from './remote.mjs';
import { ASSET_RULES } from './assets.mjs';

export const RULES = [...REMOTE_RULES, ...ASSET_RULES];
export const RULE_MAP = new Map(RULES.map((r) => [r.id, r]));
export const REMOTE_RULE_COUNT = REMOTE_RULES.length;
export const ASSET_RULE_COUNT = ASSET_RULES.length;

/** Rules that need a real browser / Steamworks back office and are NOT automated. */
export const MANUAL_ROADMAP = [
  '캡슐 이미지 문구 금지(게임 제목 외 텍스트) — 수동 확인',
  '로고 가독성 — 수동 확인',
  'Library hero safe area (860×380) — 수동 확인',
  '스크린샷 게임플레이 태그 5장 — Steamworks 전용',
];
