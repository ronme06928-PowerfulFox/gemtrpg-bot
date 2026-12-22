import { resolveOutcomeWindow } from '../../static/js/battle/components/resolve_flow_fx.js';
import recorded from '../../tests/fixtures/multi_dice/samples.json' with { type: 'json' };
import { exchangeOf } from './exchange.mjs';

const koDuration = resolveOutcomeWindow({ selfDestructed: ['sample'] });
// 正規化済みtraceはPR4のテストと同じ形。見本の値はこのファイルに集約する。
const sample = (id, effect, label, params = {}, anchor = '[data-anchor="damage:defender"]' ) =>
  ({ id, effect, label, params, anchor, level: 'normal' });

export const effectSamples = [
  ...['full', 'band', 'missing', 'long'].map(mode => sample(`gem-${mode}`, 'gem-blessing',
    `宝石の加護 / ${mode}`, { mode: mode === 'band' ? 'band' : 'full', actorName: mode === 'long' ? '星々の記憶を受け継ぐ永遠なる旅人'.repeat(3) : '加護を受ける者',
      skillName: mode === 'long' ? '夜明けまで続く宝石の永遠の祈り'.repeat(3) : '宝石に宿る祈り',
      ...(mode === 'missing' ? {} : { image: '/static/images/characters/女冒険者.png' }) }, '.theatre')),
  ...['victory', 'defeat'].map(outcome => sample(`conclusion-${outcome}`, 'combat-conclusion', `戦闘終結 / ${outcome}`, { outcome }, '.theatre')),
  sample('float-damage', 'float-text', 'HP −9', { text: '−9', tone: 'damage' }),
  sample('float-heal', 'float-text', 'HP +12', { text: '+12', tone: 'heal' }),
  sample('round', 'round-banner', 'ROUND 3', { text: 'ROUND 3' }, '.theatre'),
  sample('power', 'power-roll', '威力 12 / 2d6+3（5〜15）', { text: '12', range: { min: 5, max: 15 } }, '.power-number.attacker'),
  sample('power-unknown', 'power-roll', '合算 23 / 幅不明', { text: '23' }, '.power-number.attacker'),
  sample('clash', 'clash-flash', '打ち合い', {}, '.clash-point'),
  sample('shade-win', 'clash-shade', '勝った側', { winner: true }, '.combatant.attacker'),
  sample('shade-lose', 'clash-shade', '負けた側', { winner: false }, '.combatant.defender'),
  ...['flash', 'slash', 'strike', 'pierce'].flatMap(kind =>
    ['small', 'medium', 'large'].flatMap(tier => [1, -1].flatMap(direction =>
      ['hit', 'draw'].map(mode => sample(
        `${kind}-${tier}-${direction}-${mode}`, `attack-${kind}`,
        `${tier} / ${direction === 1 ? '左→右' : '右→左'} / ${mode}`,
        { tier, direction, mode, tone: mode === 'draw' ? 'neutral' : direction === 1 ? 'enemy' : 'ally' },
        mode === 'draw' ? '.clash-point'
          : `.combatant.${direction === 1 ? 'defender' : 'attacker'}`,
      ))))),
  sample('impact', 'impact-flash', '大の一撃（派手で表示）', {}, '.theatre'),
  ...['ally', 'enemy'].map(tone => sample(`damage-${tone}`, 'resolve-damage', `${tone} / 本体`, { amount: 15, tone })),
  ...[1, -1].map(direction => sample(`react-${direction}`, 'hit-react', `命中の反応 / ${direction === 1 ? '左→右' : '右→左'}`,
    { direction, side: direction === 1 ? 'defender' : 'attacker', targetIds: [direction === 1 ? 'd' : 'a'] }, '.portrait')),
  ...['normal', 'rich'].flatMap(level => ['medium', 'large', 'small'].map(tier => ({
    ...sample(`shake-${level}-${tier}`, 'hit-shake', `${level} / ${tier}`,
      { side: 'defender', tier, targetIds: ['d'] }, '.combatant.defender'), level,
  }))),
  // 追加ダメージは受けた側の色のまま小さく出す（計画58 §5.4）。
  ...['ally', 'enemy'].map(tone => sample(`damage-${tone}-effect`, 'resolve-damage', `${tone} / 追加`, {
    amount: 5, tone, kind: 'effect', label: '出血', icon: '/static/images/bleed.png',
  })),
  ...Object.entries({ 出血: 'bleed', 破裂: 'rupture', 亀裂: 'fissure', 荊棘: 'thorns', 戦慄: 'fear', 蓄力: 'chikuryoku', 凝魔: 'gyoma' })
    .map(([label, icon]) => sample(`damage-${icon}`, 'resolve-damage', `${label}のアイコン`, {
      amount: 5, tone: 'enemy', kind: 'effect', label, icon: `/static/images/${icon}.png`,
    })),
  ...['enemy', 'ally', 'self'].map(tone => sample(`effect-${tone}`, 'effect-band', `戦慄殺到 / ${tone}`, {
    duration: 4.5, groups: [{ lines: [
      { kind: 'title', text: '戦慄殺到', tone },
      { kind: 'result', text: 'MP', delta: -5, tone },
      { kind: 'result', text: '混乱', delta: null, tone },
    ] }],
  })),
  sample('band-heights', 'effect-band', '付与 → 戦慄殺到 → 破裂爆発 · まとまりで流す', {
    duration: 4.6, groups: [
      { lines: [{ kind: 'result', text: '破裂', delta: 3, icon: '/static/images/rupture.png', tone: 'enemy' },
        { kind: 'result', text: '出血', delta: 2, icon: '/static/images/bleed.png', tone: 'enemy' }] },
      { lines: [{ kind: 'title', text: '戦慄殺到', tone: 'ally' }, { kind: 'result', text: 'MP', delta: -5, tone: 'ally' },
        { kind: 'result', text: '混乱', delta: null, tone: 'ally' }] },
      { lines: [{ kind: 'title', text: '破裂爆発', tone: 'enemy' }] },
      { lines: [{ kind: 'title', text: '再使用', tone: 'self' }] },
    ],
  }),
  sample('confusion', 'effect-band', '混乱（結果なし）', { duration: 4.5,
    groups: [{ lines: [{ kind: 'title', text: '混乱', tone: 'ally' }] }] }),
  sample('ko-hit', 'ko-shatter', '戦闘不能', { mode: 'hit', duration: koDuration }, '.combatant.defender'),
  ...['light', 'rich'].map(level => ({ ...sample(`ko-hit-${level}`, 'ko-shatter', `背景全体のガラス / ${level === 'light' ? '軽め' : '派手'}`,
    { mode: 'hit', duration: koDuration }, '.combatant.defender'), level })),
  ...[{ id: 'ko-wide', label: '横長の背景 590×400', width: 590, height: 400 },
    { id: 'ko-tall', label: '縦長の背景 330×420', width: 330, height: 420 }].map(size => ({
      ...sample(size.id, 'ko-shatter', size.label, { mode: 'hit', duration: koDuration }, '.combatant.defender'),
      previewSize: { width: size.width, height: size.height },
    })),
  // 割れ方はキャラのIDを種にした疑似乱数で決まる。種を変えると割れ方が変わる（E01 PR4.5c追加3）。
  ...['人狼型シュラーカー', '小人型シュラーカー', '女冒険者'].map((targetId, i) =>
    sample(`ko-seed-${i + 1}`, 'ko-shatter', `割れ方の違い ${i + 1}（${targetId}）`,
      { mode: 'hit', duration: koDuration, targetId }, '.combatant.defender')),
  sample('chat', 'chat-dice', '2d6+5 → 13', {
    text: '13', range: { min: 7, max: 17 },
  }, '.chat-total'),
  sample('chat-unknown', 'chat-dice', '合計 18 / 式不明', { text: '18' }, '.chat-total'),
];

export const characters = [
  { id: 'a', name: 'リオ', type: 'ally', image: '/static/images/characters/女冒険者.png' },
  { id: 'd', name: '人狼型シュラーカー', type: 'enemy', image: '/static/images/characters/人狼型シュラーカー.png' },
  { id: 'e', name: '小人型シュラーカー', type: 'enemy', image: '/static/images/characters/小人型シュラーカー.png' },
  { id: 'f', name: 'カイ', type: 'ally', image: '/static/images/characters/男冒険者.png' },
];
const state = { characters, slots: Object.fromEntries(characters.map(c => [`s${c.id}`, { actor_id: c.id }])) };
export const stackRows = entries => entries.map(([status, value, name = status]) => ({ status, value, name }));
const attackerStacks = stackRows([['出血', 2], ['蓄力', 12]]);
const defenderStacks = stackRows([['出血', 5], ['破裂', 4], ['亀裂', 1], ['戦慄', 6], ['凝魔', 8, '凝魔-血漿']]);
// `record` は exchangeOf の引数。ダメージは記録（exchange）の側だけに持たせる。
const step = ({ record = {}, ...overrides } = {}) => ({
  kind: 'clash', outcome: 'attacker_win', attackerActorId: 'a', defenderActorId: 'd',
  attackerSlotId: 'sa', defenderSlotId: 'sd', attackerSkillId: 'S-01', defenderSkillId: 'S-12',
  // 本物の解決パネルで描くので、スキル名も本番の記録と同じ項目で持たせる。
  attackerSkillNameHint: '烈風の一閃', defenderSkillNameHint: '鉄壁の構え',
  exchange: exchangeOf(record), selfDestructed: [],
  stacks: { a: { before: attackerStacks, after: attackerStacks }, d: { before: defenderStacks, after: defenderStacks } },
  applied: { fired_effects: [], statuses: [] }, ...overrides,
});
const grant = (status, delta, target_id = 'd', name = status) =>
  ({ kind: 'grant', actor_id: 'a', target_id, name, status, delta });
export const sceneSamples = [
  { id: 'grant-consume', label: '付与 → 同じ状態を消費 · 破裂 +3 → 破裂爆発', level: 'normal', state,
    step: step({ record: { damage: [{ target_id: 'd', hp: 3, hp_after: 27, source: 'rupture' }] }, applied: { statuses: [],
      fired_effects: [grant('破裂', 3), { kind: 'effect', term_id: 'W-03', name: '破裂爆発',
        actor_id: 'a', target_id: 'd', results: [{ name: '破裂', delta: -3 }] }] } }) },
  { id: 'grant-effect-grant', label: '付与 → 効果 → 付与 · 3つのまとまり', level: 'normal', state,
    step: step({ applied: { statuses: [], fired_effects: [grant('破裂', 3),
      { kind: 'effect', term_id: 'W-03', name: '破裂爆発', actor_id: 'a', target_id: 'd', results: [{ name: '破裂', delta: -3 }] },
      grant('出血', 2)] } }) },
  { id: 'self-charge', label: '自分への蓄力 · 紫の付与', level: 'normal', state,
    step: step({ applied: { statuses: [], fired_effects: [grant('蓄力', 4, 'a')] } }) },
  { id: 'variant-grant', label: '蓄力-誘爆の付与 · 元の蓄力アイコン', level: 'normal', state,
    step: step({ applied: { statuses: [], fired_effects: [grant('蓄力', 3, 'a', '蓄力-誘爆')] } }) },
  { id: 'many-lines', label: '付与 → 4効果のまとまり · 連続流し', level: 'normal', state,
    step: step({ record: { damage: [{ target_id: 'd', hp: 9, hp_after: 21, source: 'dice' },
      { target_id: 'd', hp: 6, hp_after: 15, source: 'rupture' },
      { target_id: 'd', hp: 2, hp_after: 13, source: 'fissure' }] }, applied: { statuses: [],
      fired_effects: [
        grant('破裂', 3), grant('出血', 2),
        { kind: 'effect', term_id: 'W-07', name: '戦慄殺到', results: [{ name: '戦慄', delta: -5 }, { name: 'MP', delta: -5 }] },
        { kind: 'effect', term_id: 'W-03', name: '破裂爆発', results: [{ name: '破裂', delta: -3 }] },
        { kind: 'effect', term_id: 'W-05', name: '亀裂崩壊', results: [{ name: '亀裂', delta: -1 }] },
        { kind: 'effect', term_id: 'W-58', name: '再使用', results: [] },
      ].map(effect => ({ ...effect, actor_id: 'a', target_id: 'd' })),
    } }) },
  { id: 'fear-ko', label: '打ち合い · 戦慄殺到 → 混乱 → 戦闘不能', level: 'normal', state,
    step: step({ record: { damage: [{ target_id: 'd', hp: 9, hp_after: 0, source: 'dice' }] }, applied: {
      fired_effects: [{ kind: 'effect', term_id: 'W-07', name: '戦慄殺到', actor_id: 'a', target_id: 'd', results: [{ name: '戦慄', delta: -5 }, { name: 'MP', delta: -5 }, { name: 'buff:混乱(戦慄殺到)', delta: 1 }] }],
      statuses: [],
    } }) },
  { id: 'rupture', label: '一方攻撃 · 破裂爆発 → 追加ダメージ', level: 'normal', state,
    step: step({ kind: 'one_sided', record: { powers: [9, null],
      damage: [{ target_id: 'd', hp: 9, hp_after: 21, source: 'dice' }, { target_id: 'd', hp: 6, hp_after: 15, source: 'rupture' }] }, applied: {
      fired_effects: [{ kind: 'effect', term_id: 'W-03', name: '破裂爆発', actor_id: 'a', target_id: 'd', results: [{ name: 'HP', delta: -6 }, { name: '破裂', delta: -3 }] }], statuses: [],
    } }) },
  { id: 'summation', label: '広域-合算 · 1人分の段', level: 'normal', state,
    step: step({ kind: 'mass_summation', record: { powers: [23, 5], ranges: [[14, 28], [2, 8]],
      damage: [{ target_id: 'd', hp: 23, hp_after: 12, source: 'dice' }] } }) },
  { id: 'eight-effects', label: '8効果のまとまり · 連続移動と減速 · 戦闘不能', level: 'normal', state,
    step: step({ record: { powers: [23, 5], ranges: [[14, 28], [2, 8]], damage: [{ target_id: 'd', hp: 23, hp_after: 0, source: 'dice' }] },
      applied: { statuses: [], fired_effects: Array.from({ length: 8 }, (_, i) => ({
        ...[
          { kind: 'effect', term_id: 'W-07', name: '戦慄殺到', results: [{ name: '戦慄', delta: -5 }, { name: 'MP', delta: -5 }] },
          { kind: 'effect', term_id: 'W-03', name: '破裂爆発', results: [{ name: '破裂', delta: -3 }] },
          { kind: 'effect', term_id: 'W-05', name: '亀裂崩壊', results: [{ name: '亀裂', delta: -1 }] },
          { kind: 'effect', term_id: 'W-58', name: '再使用', results: [] },
        ][i % 4], actor_id: 'a', target_id: 'd',
      })) },
    }) },
  { id: 'self-destruct', label: '自滅 · 攻撃者の戦闘不能', level: 'normal', state,
    step: step({ kind: 'one_sided', selfDestructed: ['a'],
      record: { powers: [2, null], ranges: [[1, 6], [2, 8]], damage: [{ target_id: 'd', hp: 2, hp_after: 28, source: 'dice' }] },
    }) },
  // 複数ダイスは、計算部分が書き出した見本をそのまま使う。
  ...['clash_basic', 'clash_longest', 'triple_free', 'draw', 'guard_win', 'evade_break', 'hard_restored', 'hard_loser', 'reuse', 'defeat_midway'].map(id => {
    const { title, steps: [{ kind, exchange }] } = recorded.find(row => row.id === id);
    const winner = exchange.events.find(event => event.type === 'decision')?.winner;
    return { id: id.replaceAll('_', '-'), label: `複数ダイス · ${title}`, level: 'normal', state,
      step: step({ kind, exchange: JSON.parse(JSON.stringify(exchange).replaceAll('"b"', '"d"')),
        outcome: winner === null ? 'draw' : winner === 'defender' ? 'defender_win' : 'attacker_win' }) };
  }),
];

// 段の前後は記録として持つ。再生側で効果の増減から作らない。
for (const scene of sceneSamples) {
  scene.step.stacks = JSON.parse(JSON.stringify(scene.step.stacks));
}
sceneSamples.find(scene => scene.id === 'grant-effect-grant').step.stacks.d.after =
  stackRows([['出血', 7], ['破裂', 4], ['亀裂', 1], ['戦慄', 6], ['凝魔', 8, '凝魔-血漿']]);
sceneSamples.find(scene => scene.id === 'self-charge').step.stacks.a.after = stackRows([['出血', 2], ['蓄力', 16]]);
sceneSamples.find(scene => scene.id === 'variant-grant').step.stacks.a.after = stackRows([['出血', 2], ['蓄力', 15, '蓄力-誘爆']]);
sceneSamples.find(scene => scene.id === 'many-lines').step.stacks.d.after =
  stackRows([['出血', 7], ['破裂', 4], ['戦慄', 1], ['凝魔', 8, '凝魔-血漿']]);
sceneSamples.find(scene => scene.id === 'fear-ko').step.stacks.d.after =
  stackRows([['出血', 5], ['破裂', 4], ['亀裂', 1], ['戦慄', 1], ['凝魔', 8, '凝魔-血漿']]);
sceneSamples.find(scene => scene.id === 'rupture').step.stacks.d.after =
  stackRows([['出血', 5], ['破裂', 1], ['亀裂', 1], ['戦慄', 6], ['凝魔', 8, '凝魔-血漿']]);
