/** 天幕で見比べる2つの技を決める。触れている速度を優先し、無ければ選択中の宣言を読む。 */

import { targetScopeOfSkill } from '../utils/SkillUtils.js';
import { computeArrowGraph, readIntents } from './arrow_graph.js';

/**
 * 返り値の ally・enemy は枠の id。kind は次のどれか。
 *   match  互いに狙い合っている
 *   single attacker だけが相手を狙っている
 *   draft  選択中の技を attacker から相手へ向けた場合。対決になるかはサーバーの予測で決まる
 *   solo   相手のいない技
 */
export function pairing(state, hover, arrows = computeArrowGraph(state)) {
    const slots = state.slots || {}, intents = readIntents(state);
    const side = id => (slots[id]?.team === 'enemy' ? 'enemy' : 'ally');
    const foes = (a, b) => !!slots[a] && !!slots[b] && side(a) !== side(b);
    const pair = (id, other, rest) => (side(id) === 'ally'
        ? { ally: id, enemy: other, ...rest } : { ally: other, enemy: id, ...rest });

    const source = state.declare?.sourceSlotId;
    const own = intents.get(source)?.isLocalOverlay && intents.get(source).skillId ? intents.get(source) : null;
    if (own) {
        const aimed = own.targetSlotId;
        if (!hover || hover === source) {
            return foes(source, aimed) ? pair(source, aimed, { kind: 'draft', attacker: source }) : pair(source, null, { kind: 'solo' });
        }
        const free = own.targetType === 'single_slot' && (hover === aimed || !slots[source]?.locked_target)
            && ['enemy', 'any'].includes(targetScopeOfSkill(window.allSkillData?.[own.skillId]));
        if (free && foes(source, hover)) return pair(source, hover, { kind: 'draft', attacker: source });
    }

    const id = hover || (intents.get(source)?.skillId && source);
    if (!slots[id]) return null;
    const match = arrows.find(arrow => arrow.kind === 'match' && [arrow.fromSlotId, arrow.meta.matchedBySlot].includes(id));
    if (match) {
        const other = match.fromSlotId === id ? match.meta.matchedBySlot : match.fromSlotId;
        return pair(id, other, { kind: 'match' });
    }
    const aim = arrows.find(arrow => arrow.fromSlotId === id && !arrow.meta.massType && foes(id, arrow.toSlotId));
    if (aim) return pair(id, aim.toSlotId, { kind: 'single', attacker: id });
    // 何人にも狙われている時は、技の決まっている相手を先に読む。
    const aimed = arrows.filter(arrow => arrow.toSlotId === id && foes(id, arrow.fromSlotId));
    const incoming = aimed.find(arrow => intents.get(arrow.fromSlotId)?.skillId) || aimed[0];
    if (incoming) return pair(id, incoming.fromSlotId, { kind: 'single', attacker: incoming.fromSlotId });
    return intents.get(id)?.skillId ? pair(id, null, { kind: 'solo' }) : null;
}
