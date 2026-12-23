import { exchangeBeats } from './resolve_exchange.js';
import { collectKnockouts } from './resolve_flow_result_fx.js';

// 計画58（2026-11-02）で決めた段階の長さ（ms）。プレビューの比較では別の値を引数で渡す。
export const RESOLVE_STAGE_TIMING = Object.freeze([
  { stage: 'names', ms: 500 },
  { stage: 'power', ms: 1200 },
  { stage: 'attack', ms: 700 },
  { stage: 'outcome', ms: 2200 },
]);
// 2回目からの威力の比較と打の長さ（E02「威力の比較と攻撃の表示」）。
export const REPEAT_MS = Object.freeze({ power: 800, attack: 500 });
export const OUTCOME_EXTENSIONS = Object.freeze({ knockout: 1500 });
export const NAMES_EXTENSIONS = Object.freeze({ gemBlessing: 700 });
// 前置きは1件目の前に短い間（lead）を置き、直前の表示の終わりと重ねない。
export const GEM_BLESSING_MS = Object.freeze({ full: 1600, inline: 1200, lead: 400 });
export const RESOLVE_WAIT_MS = 600;
export const FIZZLE_WAIT_MS = 500;
export const RESOLVE_TEMPO = Object.freeze({
  ...Object.fromEntries(RESOLVE_STAGE_TIMING.map(row => [row.stage, row.ms])),
  knockout: OUTCOME_EXTENSIONS.knockout, fizzleOutcome: 900,
});
// 威力のロール（1.4秒）と攻撃（0.7秒で命中）の定義を作ったときの段階の長さ。段階に合わせて再生を速める。
export const FX_DESIGN_MS = Object.freeze({ power: 1400, attack: 700 });
export const fxPlaybackRate = (stage, ms = RESOLVE_TEMPO[stage]) => FX_DESIGN_MS[stage] / ms;

export function resolveStageTiming(step = {}, tempo = RESOLVE_TEMPO) {
  if (step.kind === 'gem_blessing_prelude') return [{ stage: 'prelude', ms: GEM_BLESSING_MS.lead + (step.gemBlessings || []).length * GEM_BLESSING_MS.full }];
  const row = stage => ({ stage, ms: tempo[stage] + (stage === 'names' && step.gemBlessingUsers?.length ? NAMES_EXTENSIONS.gemBlessing : 0) });
  if (step.kind === 'fizzle') return [row('names'), row('power'), { stage: 'outcome', ms: tempo.fizzleOutcome }];
  const extension = collectKnockouts(step).size ? tempo.knockout : 0;
  const seen = new Set();
  // 記録を持たない見本は、威力の比較1回と打1回の長さにする。
  const beats = (step.exchange ? exchangeBeats(step) : [{ stage: 'power' }, { stage: 'attack' }]).map(({ stage }) => {
    const again = seen.has(stage);
    seen.add(stage);
    return again ? { stage, ms: REPEAT_MS[stage] } : row(stage);
  });
  return [row('names'), ...beats, { stage: 'outcome', ms: tempo.outcome + extension }];
}

// いまの区切り。`index` は resolve_exchange の区切りの番号（名前は-1、結果は区切りの数）。
export function beatAt(step, elapsedMs, tempo = RESOLVE_TEMPO) {
  const rows = resolveStageTiming(step, tempo);
  let start = 0, order = 0;
  while (order < rows.length - 1 && elapsedMs >= start + rows[order].ms) start += rows[order++].ms;
  return { stage: rows[order].stage, order, index: order - 1, start, ms: rows[order].ms,
    progress: Math.max(0, Math.min(1, (elapsedMs - start) / rows[order].ms)) };
}

export const resolveWaitMs = (step = {}, normalWaitMs = RESOLVE_WAIT_MS) =>
  step.kind === 'fizzle' ? FIZZLE_WAIT_MS : normalWaitMs;

export const resolveOutcomeWindow = (step = {}, normalWaitMs = RESOLVE_WAIT_MS, tempo = RESOLVE_TEMPO) =>
  (resolveStageTiming(step, tempo).find(row => row.stage === 'outcome').ms + resolveWaitMs(step, normalWaitMs)) / 1000;

// 秒の開始時刻。同期時計・舞台・見本の間で段階の境界を複製しない。
export function resolveStageStarts(step = {}, tempo = RESOLVE_TEMPO) {
  let ms = 0;
  const starts = {};
  for (const row of resolveStageTiming(step, tempo)) {
    starts[row.stage] ??= ms / 1000;
    ms += row.ms;
  }
  // 使用時効果で倒れた段には、威力と攻撃がない。
  return { power: starts.outcome, attack: starts.outcome, ...starts, wait: ms / 1000 };
}
