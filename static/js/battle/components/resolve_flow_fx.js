import { stageFxPlacement } from './resolve_stage_layout.js';
import { currentStageLayout } from './resolve_stage.js';
// 解決パネルへの接続。演出の定義自体は fx_effects.js に置く。
import { blowAt, blowDamage, exchangeAt, exchangeBeats, isOneSided, knockedOut, landedDamage, outcomeDamage } from './resolve_exchange.js';
import { planResolveOutcome } from './resolve_flow_result_fx.js';
import { resolveStageTiming, resolveOutcomeWindow, fxPlaybackRate, GEM_BLESSING_MS } from './resolve_stage_timing.js';
export { RESOLVE_STAGE_TIMING, OUTCOME_EXTENSIONS, resolveStageTiming, resolveOutcomeWindow } from './resolve_stage_timing.js';

const ATTACK_EFFECTS = Object.freeze({ 斬撃: 'attack-slash', 打撃: 'attack-strike', 貫通: 'attack-pierce' });
export const ATTACK_TIERS = Object.freeze({ medium: 8, large: 15 });

export function attackEffect(attribute) {
  return ATTACK_EFFECTS[attribute] || 'attack-flash';
}

export function attackTier(damage) {
  return damage >= ATTACK_TIERS.large ? 'large' : damage >= ATTACK_TIERS.medium ? 'medium' : 'small';
}

// 1打の強さ。その打で受けた側が倒れたら、量によらず大きくする。
export function attackTierFor(rows, targetId, knockout) {
  return knockout ? 'large' : attackTier(rows.filter(row => row.targetId === targetId).reduce((sum, row) => sum + row.amount, 0));
}

// 本番と比較見本で同じ対象・時刻・段階を使う。ここではDOMを持たない。`side` は受けた側。
export function planHitResponse(rows, side, targetId, tier, level) {
  if (level === 'light' || !rows.some(row => row.targetId === targetId)) return [];
  const params = { side, targetIds: [targetId], tier, direction: side === 'defender' ? 1 : -1 };
  return [{ name: 'hit-react', at: 0, params },
    ...(tier === 'small' ? [] : [{ name: 'hit-shake', at: 0.08, params }])];
}

// mountの時だけ対象を解決する。反応と揺れは別の要素を所有し、入場transformを保つ。
export function bindHitTargets(scope, name, params) {
  if (name === 'hit-react') return { ...params, targets: params.targetIds.map(id =>
    scope.querySelector(`[data-anchor="portrait:${String(id).replace(/["\\]/g, '\\$&')}"]`)).filter(Boolean) };
  if (name !== 'hit-shake') return params;
  return { ...params, targets: [
    scope.querySelector(`.combatant.${params.side}`),
    scope.querySelector(`[data-anchor="damage:${params.side}"]`),
    ...scope.querySelectorAll?.('.fx-root.event-attack-slash, .fx-root.event-attack-strike, .fx-root.event-attack-pierce, .fx-root.event-attack-flash') || [],
  ].filter(Boolean), cardTarget: scope.querySelector('.theatre') };
}

const actorIds = (flow, step, state) => ({
  attacker: String(flow._slotActorId(step.attackerSlotId, state) || step.attackerActorId || ''),
  defender: String(flow._slotActorId(step.defenderSlotId, state) || step.defenderActorId || step.targetActorId || ''),
});

export function resolveOutcomePlan(flow, step, state, tempo) {
  const wait = flow._autoAdvanceDelayMs, saved = flow._outcomePlan;
  if (saved?.step === step && saved.wait === wait && saved.tempo === tempo) return saved.plan;
  const ids = actorIds(flow, step, state);
  const plan = planResolveOutcome(step, outcomeDamage(step), resolveOutcomeWindow(step, wait, tempo),
    window.Fx, id => ['attacker', 'defender'].find(side => ids[side] === id) || null);
  flow._outcomePlan = { step, wait, tempo, plan };
  return plan;
}

// 区切り1つ分の演出。`order` は段階の番号、`at` は区切りの始まりからの秒。DOMを持たず、見本もこれを使う。
export function planStageFx(flow, step, order, state, level, tempo) {
  const row = resolveStageTiming(step, tempo)[order], events = [];
  if (!row || step.kind === 'fizzle' || !step.exchange) return { events, plan: null };
  const { stage, ms } = row, beat = order - 1;
  // 威力と攻撃は区切りの長さに合わせて速める（数字・効果・戦闘不能は等倍）。
  const add = (name, params, side = 'attacker', at = 0) => events.push({ name, params, side, at,
    rate: name === 'power-roll' || name.startsWith('attack-') ? fxPlaybackRate(stage, ms) : 1 });
  const oneSided = isOneSided(step), ids = actorIds(flow, step, state);
  const sideOf = id => ['attacker', 'defender'].find(side => ids[side] === id);
  const toneForId = (id) => {
    const char = flow._characterById(id, state);
    const enemy = typeof window.resolveTokenSide === 'function'
      ? window.resolveTokenSide(char) === 'enemy' : char?.type === 'enemy';
    return enemy ? 'enemy' : 'ally';
  };
  const skillEffect = (side) => attackEffect(flow._skillById(step[`${side}SkillId`])?.['属性']);
  const beats = exchangeBeats(step), down = knockedOut(step);
  // 打つ側・受ける側・強さ。倒れるのは、いつもその段の最後の打。
  const hitOf = index => {
    const blow = blowAt(step, index);
    if (!blow) return null;
    const target = blow.side === 'attacker' ? 'defender' : 'attacker', damage = blowDamage(step, index);
    return { ...blow, target, damage, tier: attackTierFor(damage, ids[target], index === beats.length - 1 && down.has(ids[target])) };
  };
  // 打が当たった反応。次の打か結果が始まる時に出す。
  const land = hit => {
    if (!hit || hit.evaded) return;
    const response = planHitResponse(hit.damage, hit.target, ids[hit.target], hit.tier, level);
    for (const event of response) add(event.name, event.params, hit.target, event.at);
    if (response.length && level === 'rich' && hit.tier === 'large') add('impact-flash', {});
  };
  if (stage === 'power') {
    const frame = exchangeAt(step, beat);
    for (const side of ['attacker', 'defender']) {
      if (frame[side].power !== null) add('power-roll', { text: String(frame[side].power), range: frame[side].range }, side);
    }
  }
  if (stage === 'attack') {
    const hit = hitOf(beat);
    land(hitOf(beat - 1));
    for (const row of landedDamage(step, beat - 1)) {
      const side = sideOf(row.targetId);
      // 次の数字と重ならないよう、この区切りの間に消す。
      if (side) add('resolve-damage', { ...popupStyle(row, toneForId), side, mode: 'hit', duration: ms / 1000, leaveAt: ms / 1000 - 0.3 }, side);
    }
    if (hit) add(skillEffect(hit.side), {
      tier: hit.evaded ? 'small' : hit.tier, direction: hit.side === 'attacker' ? 1 : -1,
      tone: hit.evaded ? 'neutral' : toneForId(ids[hit.target]), mode: hit.evaded ? 'draw' : 'hit',
    }, hit.target);
    else for (const side of ['attacker', 'defender']) {
      add(skillEffect(side), { tier: 'small', mode: 'draw', tone: 'neutral', direction: side === 'attacker' ? 1 : -1 }, side);
    }
  }
  if (stage !== 'outcome') return { events, plan: null };
  const winner = oneSided ? 'attacker' : { attacker_win: 'attacker', defender_win: 'defender' }[step.outcome];
  if (!oneSided) add('clash-flash', {});
  if (winner) for (const side of oneSided ? ['defender'] : ['attacker', 'defender']) {
    add('clash-shade', { winner: side === winner }, side);
  }
  land(hitOf(beat - 1));
  const plan = resolveOutcomePlan(flow, step, state, tempo);
  for (const event of plan.events) {
    const side = sideOf(event.targetId);
    if (!side) continue;
    const groups = event.name === 'effect-band' ? event.params.groups.map(group => ({ ...group,
      lines: group.lines.map(line => ({ ...line,
        tone: group.self ? 'self' : toneForId(group.targetId),
        icon: statusIcon(line.status),
      })),
    })) : undefined;
    add(event.name, { ...event.params, ...popupStyle({ ...event.params, targetId: event.targetId }, toneForId), side,
      ...(groups ? { groups } : {}), mode: 'hit' }, side, event.at);
  }
  return { events, plan };
}

export function playResolveStageFx(flow, payload, state) {
  const fx = window.Fx;
  const step = flow._activeStep;
  if (!fx || !step) return;
  state = { ...state, stepActorVisuals: step.actorVisuals };
  if (step.kind === 'gem_blessing_prelude') {
    // フィールドの四隅に合わせて出す。
    const host = document.getElementById('map-viewport');
    if (!host) return;
    flow._fxHosts ||= new Set(); flow._fxHosts.add(host);
    const width = host.clientWidth, height = host.clientHeight;
    for (const [index, row] of (step.gemBlessings || []).entries()) {
      const actor = flow._characterById(row.actor_id, state) || {};
      fx.play('gem-blessing', { mode: 'full', width, height, actorName: actor.name || row.actor_id,
        skillName: row.skill_name, portrait: flow._readyGemPortrait(row.actor_id, state), team: actor.type || 'ally' },
      { host, elapsedSeconds: Math.max(0, Date.now() - flow._stepStartedAt) / 1000,
        delaySeconds: (GEM_BLESSING_MS.lead + index * GEM_BLESSING_MS.full) / 1000,
        silent: !payload.liveGemPrelude });
    }
    return;
  }
  if (payload.stage === 'names') {
    const panel = document.getElementById(flow._panelId);
    if (panel) for (const user of step.gemBlessingUsers || []) {
      const place = stageFxPlacement(currentStageLayout(panel), 'gem-blessing', user.side);
      const host = panel.querySelector('[data-anchor="arena"]');
      if (!host || !place) continue;
      flow._fxHosts ||= new Set(); flow._fxHosts.add(host);
      fx.play('gem-blessing', { mode: 'band', width: place.width, height: place.height, target: place.target },
      { host, left: place.left, top: place.top, elapsedSeconds: Math.max(0, Date.now() - flow._stepStartedAt) / 1000 });
    }
  }
  if (step.kind === 'fizzle' || !step.exchange) return;
  const panel = document.getElementById(flow._panelId);
  if (!panel) return;
  const rows = resolveStageTiming(step), order = payload.order ?? rows.findLastIndex(row => row.stage === payload.stage);
  const stageStart = rows.slice(0, order).reduce((sum, row) => sum + row.ms, 0);
  const elapsedSeconds = Math.max(0, Date.now() - flow._stepStartedAt - stageStart) / 1000;
  const layout = currentStageLayout(panel);
  const { events, plan } = planStageFx(flow, step, order, state, fx.getLevel());
  for (const { name, params, side, at, rate } of events) {
    const place = stageFxPlacement(layout, name, side, params.kind ?? params.mode);
    const anchor = panel.querySelector(`[data-anchor="${flow._escape(place.anchor)}"]`);
    if (!anchor) continue;
    const number = name === 'power-roll' ? anchor : null;
    const host = number ? anchor.parentElement : anchor;
    flow._fxHosts ||= new Set();
    flow._fxHosts.add(host);
    if (number) number.style.visibility = 'hidden';
    const item = fx.play(name, { ...bindHitTargets(panel, name, params), width: place.width, height: place.height,
      ...(place.ceiling !== undefined ? { ceiling: place.ceiling } : {}),
    }, { host, elapsedSeconds, delaySeconds: at, left: place.left, top: place.top, rate,
      className: `event-${name} ${place.classes || ''}`,
      onDone: () => { if (number) number.style.visibility = ''; } });
    if (item?.root) for (const cls of [`event-${name}`, ...(place.classes || '').split(' ').filter(Boolean)]) item.root.classList.add(cls);
  }
  if (!plan) return;
  flow._outcomeFxDeadline = { step, atMs: flow._stepStartedAt + stageStart + plan.endSeconds * 1000 };
  return plan;
}

function statusIcon(status) {
  const icon = status && window.STATUS_CONFIG?.[status]?.icon;
  return icon ? `/static/images/${icon}` : null;
}

function popupStyle(row, toneFor) {
  return { ...row, tone: row.self ? 'self' : toneFor(row.targetId), icon: statusIcon(row.status), label: row.status };
}
