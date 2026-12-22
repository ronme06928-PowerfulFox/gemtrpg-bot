import { resolveWaitMs, RESOLVE_WAIT_MS, RESOLVE_TEMPO, resolveStageStarts, GEM_BLESSING_MS } from '../../static/js/battle/components/resolve_stage_timing.js';
import { isOneSided } from '../../static/js/battle/components/resolve_exchange.js';
import { resolveStageTiming, planStageFx } from '../../static/js/battle/components/resolve_flow_fx.js';
import { ResolveFlowPanel } from '../../static/js/battle/components/ResolveFlowPanel.js';

export const kindNames = { clash: 'マッチ', one_sided: '一方攻撃',
  mass_individual: '広域-個別', mass_summation: '広域-合算', fizzle: '不発' };
export const phaseNames = { prelude: '宝石の加護', names: '名前', power: '威力', attack: '攻撃', outcome: '勝敗', wait: '待ち' };
export function phaseAt(timeline, time) {
  return timeline.marks.filter(mark => time >= mark.at).at(-1)?.stage || 'names';
}
export function createTimeline(sample, fx, level = 'normal', waitSeconds = RESOLVE_WAIT_MS / 1000, tempo = RESOLVE_TEMPO) {
  const { step, skills } = sample;
  const character = id => sample.state.characters.find(c => c.id === id);
  const stages = resolveStageTiming(step, tempo);
  let elapsed = 0;
  const marks = stages.map(row => {
    const mark = { stage: row.stage, at: elapsed / 1000 };
    elapsed += row.ms;
    return mark;
  });
  const waitStart = elapsed / 1000;
  marks.push({ stage: 'wait', at: waitStart });
  const outcomeStart = marks.find(row => row.stage === 'outcome').at;
  const wait = resolveWaitMs(step, Math.round(Math.max(0.5, Math.min(2, waitSeconds)) * 10) * 100) / 1000;
  const duration = waitStart + wait;
  const result = { tempo, marks, starts: resolveStageStarts(step, tempo), waitStart, wait, duration, outcomeStart,
    outcomeWindow: duration - outcomeStart, events: [] };
  const add = (name, at, params, extra = {}) => result.events.push({ name, at, params, rate: 1, ...extra });
  for (const user of step.gemBlessingUsers || []) add('gem-blessing', 0, { mode: 'band' }, { side: user.side, targetId: user.actor_id });
  if (step.kind === 'fizzle') return result;
  result.winner = isOneSided(step) ? 'attacker' : { attacker_win: 'attacker', defender_win: 'defender' }[step.outcome];
  // 区切りごとの演出は、本番と同じ計画をそのまま並べる。
  const flow = new ResolveFlowPanel();
  flow._autoAdvanceDelayMs = wait * 1000;
  flow._skillById = id => ({ 属性: Object.values(skills).find(skill => skill?.id === id)?.attribute });
  const previousFx = window.Fx;
  try {
    window.Fx = fx;
    stages.forEach((_, order) => {
      const { events, plan } = planStageFx(flow, step, order, sample.state, level, tempo);
      for (const event of events) add(event.name, marks[order].at + event.at, event.params,
        { side: event.side, rate: event.rate, targetId: event.params.targetId });
      if (plan) result.plan = plan;
    });
  } finally {
    window.Fx = previousFx;
  }
  // 本番と同じく、効果が多くて枠に入らないときは勝敗の表示が終わるまで延ばす。
  result.duration = Math.max(result.duration, outcomeStart + result.plan.endSeconds);
  if (sample.preludeStep) {
    const prelude = resolveStageTiming(sample.preludeStep)[0].ms / 1000;
    const offset = prelude + resolveWaitMs(sample.preludeStep) / 1000;
    result.preludeEnd = offset;
    for (const event of result.events) event.at += offset;
    result.marks = [{ stage: 'prelude', at: 0 }, { stage: 'wait', at: prelude }, ...result.marks.map(m => ({ ...m, at: m.at + offset }))];
    for (const key of ['duration', 'outcomeStart', 'waitStart']) result[key] += offset;
    result.starts = Object.fromEntries(Object.entries(result.starts).map(([key, value]) => [key, value + offset]));
    for (const [i, row] of sample.preludeStep.gemBlessings.entries()) {
      const actor = character(row.actor_id);
      add('gem-blessing', i * GEM_BLESSING_MS.full / 1000, { mode: 'full', actorName: actor.name, skillName: row.skill_name, image: actor.image, team: actor.type });
    }
  }
  return result;
}
