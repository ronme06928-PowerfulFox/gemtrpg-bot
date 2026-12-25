/** 宣言の決まり。技の候補・対象・費用・威力の見込みを求める。画面と通信は持たない。 */

import { extractRuleData, inferMassSkillType, isInstantSkillData, skillNameFromCommands, targetScopeOfSkill } from '../utils/SkillUtils.js';

const STRUGGLE = 'SYS-STRUGGLE';
const COST_ORDER = ['FP', 'MP', 'HP'];
const SCOPES = { enemy: '敵単体', ally: '味方単体', any: '単体', self: '自身' };
const STOPPED = ['inactive', 'cancelled'];

const skillOf = id => window.allSkillData?.[id];
const integer = value => Number.parseInt(value, 10) || 0;
const first = (row, keys) => keys.map(key => row?.[key]).find(value => value != null && value !== '');

// 技のデータから求める物は、技ごとに1度だけ読む。
const known = new WeakMap();
function factsOf(id) {
    const skill = skillOf(id) || {};
    if (!known.has(skill)) {
        const rule = extractRuleData(skill) || {};
        known.set(skill, { instant: isInstantSkillData(skill, rule), type: inferMassSkillType(skill, rule) || 'single_slot',
            scope: targetScopeOfSkill(skill), costs: sortCosts([skill.cost, rule.cost].find(Array.isArray) || []) });
    }
    return known.get(skill);
}

export const targetTypeOf = id => factsOf(id).type;
const isMass = id => targetTypeOf(id) !== 'single_slot';
const scopeOf = id => factsOf(id).scope;
/** 相手の速度を選ぶ技か。 */
export const needsTarget = id => !isMass(id) && scopeOf(id) !== 'self';
export const scopeName = id => (isMass(id) ? '敵全体' : SCOPES[scopeOf(id)]);

export function actorOf(state, slot) {
    const id = state.slots?.[slot]?.actor_id;
    return (state.characters || []).find(char => String(char.id) === String(id)) || null;
}

export const skillName = (actor, id) => skillNameFromCommands(actor, id) || skillOf(id)?.['デフォルト名称'] || id;

/** チャットパレットの技。即時発動とマスターに無い技を除き、1つも無ければ「もがく」にする。 */
export function candidates(actor) {
    const found = new Map();
    for (const [, id, name] of String(actor?.commands || '').matchAll(/[【[]([^ \]】]+)\s+([^】\]]+)[】\]]/g)) {
        if (skillOf(id) && !found.has(id) && !factsOf(id).instant) found.set(id, { id, name: name.trim() });
    }
    if (!found.size && skillOf(STRUGGLE)) return [{ id: STRUGGLE, name: skillName(null, STRUGGLE) }];
    return [...found.values()];
}

/** 宣言できない枠。行動しないキャラクターや行動不能で、狙われるだけの物。 */
export const inactive = slot => !!(slot.target_only || slot.source_disabled || slot.disabled || STOPPED.includes(slot.status));

/** 自分が宣言できる枠か。 */
export function canUse(state, id) {
    const slot = state.slots?.[id];
    if (!slot || inactive(slot)) return false;
    if (window.currentUserAttribute === 'GM') return true;
    return !!(state.play_mode === 'hollow' ? window.HollowParty?.canControlCharacter(slot.actor_id, state)
        : window.canControlCharacter?.(slot.actor_id));
}

/** 引き寄せで固定された相手の枠。 */
export const lockOf = (state, source) => (state.slots?.[source]?.locked_target ? state.slots[source].locked_by_slot || null : null);

/** source の技が target の枠を狙えるか。技が未定なら、誰でも先に選べる。 */
export function accepts(state, source, target, skill) {
    const from = state.slots?.[source], to = state.slots?.[target];
    if (!from || !to || to.disabled || String(from.actor_id) === String(to.actor_id)) return false;
    if (skill && !needsTarget(skill)) return false;
    const scope = skill ? scopeOf(skill) : 'any', lock = lockOf(state, source);
    if (lock && scope !== 'ally') return target === lock;
    return scope === 'any' || (scope === 'ally') === (from.team === to.team);
}

/** サーバーへ送る対象。まだ決まっていなければ null。 */
export function payload(state, source, skill, target) {
    if (!skill) return null;
    if (isMass(skill)) return { type: targetTypeOf(skill), slot_id: null };
    if (!needsTarget(skill)) return { type: 'single_slot', slot_id: source };
    return accepts(state, source, target, skill) ? { type: 'single_slot', slot_id: target } : null;
}

function readIntent(intent) {
    const skillId = intent?.skill_id || null;
    return { skillId, targetSlotId: (!skillId || needsTarget(skillId)) && intent?.target?.slot_id || null, committed: !!intent?.committed };
}

/** 選択中の枠の内容。編集中は下書き、そうでなければサーバーの宣言を読む。 */
export function declared(state) {
    const { sourceSlotId, editing, skillId, targetSlotId } = state.declare || {};
    if (state.phase !== 'select' || !state.slots?.[sourceSlotId]) return { source: null, skillId: null, targetSlotId: null, committed: false, draft: false };
    const saved = readIntent(state.intents?.[sourceSlotId]);
    const now = editing ? { skillId, targetSlotId } : saved, lock = lockOf(state, sourceSlotId);
    const held = lock && (!now.skillId || needsTarget(now.skillId) && scopeOf(now.skillId) !== 'ally');
    return { source: sourceSlotId, skillId: now.skillId, targetSlotId: held ? lock : now.targetSlotId, committed: saved.committed, draft: !!editing };
}

/** サーバーの宣言が下書きに追い付いたら、下書きをやめる。確定の後は、引き寄せで変わった対象を受け入れる。 */
export function settle(declare, intents) {
    if (!declare.editing) return declare;
    const saved = readIntent(intents?.[declare.sourceSlotId]);
    const done = saved.skillId === declare.skillId
        && (declare.sent ? saved.committed : saved.targetSlotId === declare.targetSlotId);
    return done ? { ...declare, editing: false, sent: false, skillId: null, targetSlotId: null } : declare;
}

const sortCosts = rows => rows.map(row => [String(row?.type || '').toUpperCase(), Math.trunc(Number(row?.value) || 0)])
    .filter(([type, value]) => type && value > 0)
    .sort(([a], [b]) => (COST_ORDER.indexOf(a) + 1 || 9) - (COST_ORDER.indexOf(b) + 1 || 9));

/** [種類, 量] の並び。 */
export const costs = id => factsOf(id).costs;

const stateValue = (actor, name) => (actor?.states || []).find(row => String(row?.name || '').toUpperCase() === name)?.value;
export function resource(actor, type) {
    return Number(actor?.[type.toLowerCase()] ?? actor?.[type] ?? stateValue(actor, type) ?? 0);
}

/** 今の量と、同じ人の確定済みの分とこの技を払った残り。 */
export function estimate(state, source, type, skill) {
    const now = resource(actorOf(state, source), type), actor = String(state.slots[source].actor_id);
    const price = rows => rows.find(([name]) => name === type)?.[1] || 0;
    let left = now - price(costs(skill));
    for (const [id, intent] of Object.entries(state.intents || {})) {
        if (id === source || !intent?.committed || String(state.slots[id]?.actor_id) !== actor) continue;
        left -= price(intent.effective_cost ? sortCosts(intent.effective_cost) : costs(intent.skill_id));
    }
    return { now, left };
}

/** 払えない費用。足りていれば空。 */
export function shortage(actor, skill) {
    const short = costs(skill).filter(([type, value]) => resource(actor, type) < value)
        .map(([type, value]) => `${type} ${value - resource(actor, type)}`);
    return short.length ? `不足 ${short.join('・')}` : '';
}

/** 使えない理由。使えるなら空。 */
export function blocked(state, source, skill) {
    const usable = state.usableSkillIds?.[source];
    return shortage(actorOf(state, source), skill) || (Array.isArray(usable) && !usable.includes(skill) ? '封印中' : '');
}

/** 人物の数値、状態、パラメータの順に探す。 */
function parameter(actor, name) {
    const row = [...(actor?.states || []).map(state => [state?.name, state?.value]), ...(actor?.params || []).map(param => [param?.label, param?.value])]
        .find(([label]) => String(label || '').trim() === name);
    return integer(first(actor, [name, name.toLowerCase()]) ?? row?.[1]);
}

/** 威力の見込み [最小, 最大]。能力補正は①の面数に足し、状態や効果による補正は含めない。 */
export function power(actor, id) {
    const skill = skillOf(id);
    if (!skill || (skill.tags || []).includes('非ダメージ')) return null;
    const choice = skill.power_stat_choice || extractRuleData(skill)?.power_stat_choice;
    if (choice) {
        const best = Math.max(0, ...(choice.params || []).map(name => parameter(actor, String(name).trim())));
        return [best, best];
    }
    const palette = String(first(skill, ['チャットパレット']) || '').replace(/【.*?】/g, '').split(':').at(-1).trim();
    const [, head, tail] = palette.match(/^(-?\d+)?(.*)$/);
    const formula = tail.trim() || String(skill['ダイス威力'] || ''), dice = [];
    const rest = formula.replace(/[+-]?\s*(\d+)d(\d+)/g, (_, count, faces) => { dice.push(...Array(integer(count)).fill(integer(faces))); return ''; });
    const stat = window.CatalogSkillNotes.correctionOf(skill);
    if (stat) dice[0] = (dice[0] || 0) + Math.floor(Math.max(0, parameter(actor, stat.param)) / stat.per);
    const base = integer(first(skill, ['基礎威力']) ?? head) + (rest.match(/[+-]?\d+/g) || []).reduce((sum, value) => sum + integer(value), 0);
    const faces = dice.filter(value => value > 0); // 面数0のダイスは出目0
    return [base + faces.length, base + faces.reduce((sum, value) => sum + value, 0)];
}

export const plainText = text => String(text || '').replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1');
function searchText(id) {
    const skill = skillOf(id) || {}, facts = factsOf(id);
    facts.text ??= [...['デフォルト名称', '分類', '距離', '属性', 'コスト', '発動時効果', '特記'].map(key => plainText(skill[key])), scopeName(id)].join(' ').toLowerCase();
    return facts.text;
}

/** 分類・検索・対象で絞る。target に使える技を先に、元の順のまま並べる。only なら使える技だけにする。 */
export function arrange(state, source, list, { category = '', key = '', target = null, only = false } = {}) {
    const word = key.trim().toLowerCase();
    const found = list.filter(({ id, name }) => (!category || skillOf(id)?.['分類'] === category)
        && (!word || `${id} ${name}`.toLowerCase().includes(word) || searchText(id).includes(word)));
    if (!target) return found;
    const fits = row => accepts(state, source, target, row.id);
    return [...found.filter(fits), ...(only ? [] : found.filter(row => !fits(row)))];
}
