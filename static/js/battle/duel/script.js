/** 記録の1段を、時間割に渡す形（見せ方・人物・技名・速度・攻撃の種類）へそろえる。 */

import { artOf } from './pace.js';
import { pairOf, sceneOf } from './record.js';

const ROLES = { attack: '反撃', guard: '防御', evade: '回避' };
const TITLES = { clash: 'マッチ', one_sided: '一方攻撃', mass_individual: '広域', mass_summation: '広域' };
const BUFF = 'buff:';

/** people は盤面の人物、state は宣言と速度の枠。nameOf(人物のID, 技のID) は技名、skillOf(技のID) は技のデータ。 */
export function castRow({ index: step, row, order }, people, { intents = {}, slots: seats = {} }, { nameOf, skillOf }) {
    const keyOf = Object.fromEntries(people.map((p, key) => [p.id, key]));
    const scene = sceneOf(row, Object.fromEntries(people.map(p => [p.id, p.side])));
    if (scene === 'gem') {
        return { step, scene, gems: row.gem_blessings.map(({ actor_id: id, skill_name: name }) => ({ id, name })) };
    }
    const { exchange } = row, ids = pairOf(exchange), keys = list => [...new Set(list)].map(id => keyOf[id]).filter(key => key !== undefined);
    const wait = exchange.events.find(e => e.type === 'wait' && e.slot);
    const slots = [row.attacker_slot_id, row.defender_slot_id ?? wait?.slot];
    const skills = [row.outcome_payload?.skill_id, row.defender_skill_id].map((id, i) => id ?? intents[slots[i]]?.skill_id);
    const names = skills.map((id, i) => (id ? nameOf(ids[i], id) : null)), speeds = slots.map(slot => seats[slot]?.initiative);
    const base = { step, scene, order, exchange, gems: (row.gem_blessing_users ?? []).map(user => user.side) };
    if (scene === 'aid') {
        const [me, foe] = ids, sideOf = id => people[keyOf[id]]?.side;
        const buffs = (row.applied?.statuses ?? []).filter(({ name }) => name.startsWith(BUFF))
            .map(({ target_id: target, name, before, after }) => ({ target, name: name.slice(BUFF.length), gained: after > before }));
        return { ...base, title: foe && sideOf(me) !== sideOf(foe) ? TITLES[row.kind] : '支援', name: names[0] ?? '', slot: speeds[0], buffs,
            pair: keys([me, foe, ...[...exchange.opening.events, ...exchange.events].map(e => e.target), ...buffs.map(b => b.target)]) };
    }
    const role = exchange.defender?.role ?? exchange.events.find(e => e.type === 'wait')?.skill.role;
    const waiting = slot => (intents[slot]?.skill_id ? nameOf(seats[slot]?.actor_id, intents[slot].skill_id) : null);
    return { ...base, title: TITLES[row.kind], pair: keys(ids), slots: speeds, nameOf: waiting,
        names: names.map((name, i) => name ?? ROLES[i ? role : 'attack']), arts: skills.map(id => artOf(skillOf(id))) };
}
