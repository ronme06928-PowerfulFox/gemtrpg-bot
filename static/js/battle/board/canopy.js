/** 天幕。盤面の上端に、左に味方・中央に予測・右に敵の技を並べる。公開されている宣言だけを読む。 */

import { MatchOdds } from '../components/MatchOdds.js';
import { socketClient } from '../core/SocketClient.js';
import { skillNameFromCommands } from '../utils/SkillUtils.js';
import { readIntents } from './arrow_graph.js';
import { crawl, stopCrawl } from './crawl.js';

const ASK = 'declare_canopy_';
const blank = text => ['', '-', '---', 'なし'].includes(String(text ?? '').trim());

/** 技の文を [見出し, 本文] に分ける。用語の記法は残す。 */
export function sections(skill) {
    if (!skill) return [];
    const read = (text, tag) => {
        if (blank(text)) return [];
        const { common, dice } = window.SkillEffectText.group(text, skill['チャットパレット']);
        return [...common.map(row => [tag === '消費' ? tag : row.name || tag, row.body]),
            ...dice.flatMap(({ die, rows }) => rows.map(row => [die + row.name, row.body]))];
    };
    const rows = [...read(skill['コスト'], '消費'), ...read(skill['発動時効果'], '効果'), ...read(skill['特記'], '特記')];
    return rows.length ? rows : [['効果', '追加効果なし']];
}

function element(tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

class Canopy {
    constructor() {
        this.odds = new MatchOdds(body => socketClient.requestMatchOdds(body), () => {
            if (this.updating) return;
            this.answered = this.odds.key;
            this.paint();
        });
        this.powers = new Map(); // 枠 → { key, id, range }
        this.asks = 0;
    }

    /** pair は pairing() の結果。null なら隠す。 */
    update(state, pair) {
        const box = document.getElementById('battle-canopy');
        if (!box) return;
        if (box !== this.box) this.build(box);
        this.state = state;
        this.pair = pair;
        box.hidden = !pair;
        this.updating = true;
        if (pair) {
            this.intents = readIntents(state);
            this.read(this.left, pair.ally);
            this.read(this.right, pair.enemy);
            this.askPowers();
            this.askOdds();
        } else {
            for (const side of [this.left, this.right]) stopCrawl(side.fx);
            this.odds.update(null);
        }
        if (!this.odds.key) this.answered = null;
        this.updating = false;
        this.paint();
    }

    build(box) {
        this.box = box;
        const resized = new ResizeObserver(rows => rows.forEach(row => crawl(row.target)));
        const side = () => {
            const el = element('div', 'canopy-skill'), parts = { el, name: element('b'), who: element('small'),
                power: element('strong'), fx: element('div', 'canopy-fx') };
            el.append(parts.name, parts.who, parts.power, parts.fx);
            resized.observe(parts.fx);
            return parts;
        };
        this.left = side();
        this.right = side();
        this.center = element('div', 'canopy-center');
        box.replaceChildren(this.left.el, this.center, this.right.el);
    }

    skillOf(slot) { return this.intents.get(slot)?.skillId || null; }
    actorOf(slot) {
        const id = this.state.slots[slot]?.actor_id;
        return this.state.characters.find(char => String(char.id) === String(id));
    }

    /** 片側の文。同じ技なら作り直さず、送っている途中の位置を保つ。 */
    read(side, slot) {
        const skill = slot && this.skillOf(slot), key = JSON.stringify([slot, skill]);
        side.slot = slot;
        if (side.key === key) return;
        side.key = key;
        side.el.hidden = !slot;
        if (!slot) return stopCrawl(side.fx);
        const actor = this.actorOf(slot), data = window.allSkillData?.[skill];
        side.name.textContent = skill ? skillNameFromCommands(actor, skill) || data?.['デフォルト名称'] || skill : '技は未定';
        side.who.textContent = `${actor?.name ?? ''}　速度 ${this.state.slots[slot].initiative ?? '―'}`;
        side.fx.replaceChildren(...sections(data).map(([tag, text]) => {
            const row = element('span'), body = element('span');
            body.innerHTML = window.formatGlossaryMarkupToHTML(text);
            row.append(element('i', '', tag), body);
            return row;
        }));
        if (!skill) side.fx.textContent = '右クリックで詳細';
        requestAnimationFrame(() => crawl(side.fx));
    }

    askPowers() {
        clearTimeout(this.timer);
        const { ally, enemy } = this.pair, waiting = [];
        for (const [slot, foe] of [[ally, enemy], [enemy, ally]]) {
            const skill = slot && this.skillOf(slot);
            if (!skill) continue;
            const actor = this.actorOf(slot), target = foe && this.actorOf(foe);
            const key = JSON.stringify([skill, actor, target, this.state.round]);
            const old = this.powers.get(slot);
            if (old?.key === key) {
                if (!old.sent) waiting.push(old);
                continue;
            }
            const ask = { key, skill, id: `${ASK}${++this.asks}`, actor: actor?.id, target: target?.id ?? null,
                range: old?.skill === skill ? old.range : null };
            this.powers.set(slot, ask);
            waiting.push(ask);
        }
        // 速度の上を通り過ぎただけの時は聞かない。
        this.timer = setTimeout(() => waiting.forEach(ask => {
            ask.sent = true;
            socketClient.declareSkill({ actor_id: ask.actor, target_id: ask.target, skill_id: ask.skill,
                modifier: 0, prefix: ask.id, commit: false, custom_skill_name: '' });
        }), 60);
    }

    receive({ prefix, min_damage: min, max_damage: max, error }) {
        const ask = [...this.powers.values()].find(row => row.id === prefix);
        if (!ask) return;
        ask.range = error || min == null || max == null ? [] : [min, max];
        this.paint();
    }

    askOdds() {
        const { state, pair, intents } = this, source = pair.attacker || pair.ally;
        const target = source === pair.ally ? pair.enemy : pair.ally;
        if (!['match', 'draft'].includes(pair.kind) || !this.skillOf(source) || !this.skillOf(target)) return this.odds.clear();
        const others = Object.fromEntries(Object.entries(state.intents || {}).filter(([slot]) => slot !== source));
        this.asked = this.skillOf(source);
        this.odds.update({ room: state.room_id || state.room_name, battle: state.battle_id, source, target,
            opponent: [this.skillOf(target), intents.get(target).targetSlotId], priority: null, skills: [this.asked],
            characters: state.characters, intents: others, slots: state.slots, timeline: state.timeline });
    }

    paint() {
        const { pair, center } = this;
        if (!pair) return;
        for (const side of [this.left, this.right]) {
            if (!side.slot) continue;
            const skill = this.skillOf(side.slot), range = this.powers.get(side.slot)?.range;
            side.power.textContent = !skill || range?.length === 0 ? '―' : range ? range.join('–') : '…';
        }
        const [title, result, grade = ''] = this.verdict();
        center.hidden = !title;
        center.dataset.kind = pair.kind;
        center.replaceChildren(element('small', '', title), element('b', '', result));
        center.lastChild.dataset.grade = grade;
    }

    /** 中央の見出しと結果。 */
    verdict() {
        const { pair } = this;
        if (pair.kind === 'solo') return ['', ''];
        const row = this.odds.rows[this.asked], waiting = this.odds.key && this.odds.key !== this.answered;
        const asking = pair.kind !== 'single' && this.odds.key;
        if (asking && row) return [row.has_excluded_effects ? '一部効果を除く' : '戦況予測', row.advantage, row.advantage];
        if (asking && waiting) return ['戦況予測', '…'];
        if (pair.kind === 'match') return ['マッチ', '予測なし'];
        const title = pair.kind === 'draft' ? '一方攻撃の見込み' : pair.attacker === pair.enemy ? '敵の狙い' : '一方攻撃';
        const aimed = this.actorOf(this.intents.get(pair.enemy)?.targetSlotId);
        return [title, aimed ? `敵 → ${aimed.name}` : ''];
    }
}

export const canopy = new Canopy();
if (typeof window !== 'undefined') window.BattleCanopy = canopy;
