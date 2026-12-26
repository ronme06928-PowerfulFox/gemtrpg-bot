/** 宣言する枠・技・対象の選択。確定・取消・下書きをサーバーへ送る。 */

import { store } from '../core/BattleStore.js';
import { socketClient } from '../core/SocketClient.js';
import { eventBus } from '../core/EventBus.js';
import { accepts, actorOf, blocked, canUse, declared, lockOf, needsTarget, payload } from '../core/declare_rules.js';
import { sound } from '../duel/sounds.js';

const NONE = { type: 'none', slot_id: null };

export class Declaration {
    /** heard は操作の音。1回の操作に1つ、操作した本人の画面だけで鳴らす。 */
    constructor(battleStore = store, socket = socketClient, heard = sound) {
        Object.assign(this, { store: battleStore, socket, sound: heard });
        this.opened = null; // 自動で開いた戦闘とラウンド
        eventBus.on('battle:connection:lost', () => battleStore.setDeclare({ sent: false }));
    }

    current() { return declared(this.store.state); }
    get notice() { return this.store.state.declare.notice; }

    refuse(notice) {
        this.store.setDeclare({ notice });
        this.sound('deny');
    }

    /** まだ宣言していない自分の枠を、速い順に返す。 */
    waiting() {
        const { slots = {}, intents = {} } = this.store.state;
        return Object.keys(slots).filter(id => canUse(this.store.state, id) && !intents[id]?.committed)
            .sort((a, b) => slots[b].initiative - slots[a].initiative);
    }

    /** ラウンドの始めに、一番速い枠を選んでおく。GMは全員を動かせるので選ばない。 */
    open() {
        const { phase, battle_id: battle, round } = this.store.state, key = `${battle}/${round}`;
        if (phase !== 'select' || key === this.opened || window.currentUserAttribute === 'GM') return;
        const [slot] = this.waiting();
        if (!slot) return;
        this.opened = key;
        if (!this.current().source) this.select(slot);
    }

    select(slot) {
        if (this.store.state.phase !== 'select' || !canUse(this.store.state, slot)) return;
        this.store.setDeclare({ sourceSlotId: slot, editing: false, sent: false, skillId: null, targetSlotId: null, notice: '' });
    }

    /** 盤面の速度を押した時。使う枠を替えるか、選択中の枠の対象にする。 */
    press(slot) {
        const { slots, phase } = this.store.state, { source, skillId, committed, draft } = this.current();
        if (phase !== 'select' || slot === source) return;
        const own = canUse(this.store.state, slot);
        if (!source) return this.select(slot);
        if (own && committed && !draft) return this.select(slot);
        const fits = skillId ? accepts(this.store.state, source, slot, skillId) : slots[slot]?.team !== slots[source].team;
        if (own && !fits) return this.select(slot);
        this.aim(slot);
    }

    aim(target) {
        const { state } = this.store, { source, skillId } = this.current();
        if (!source) return;
        if (skillId && accepts(state, source, target, skillId)) return this.change('aim', skillId, target);
        const lock = lockOf(state, source);
        if (accepts(state, source, target, null)) this.change('aim', null, target, skillId ? '対象が変わったため、技を解除しました' : '');
        else if (lock) this.refuse(`対象は ${actorOf(state, lock)?.name} に固定されています`);
    }

    choose(skill) {
        const { state } = this.store, { source, skillId, targetSlotId, committed } = this.current();
        if (!source) return;
        const reason = blocked(state, source, skill);
        if (reason) return this.refuse(`この技は使えません：${reason}`);
        if (skill === skillId && committed) return;
        this.change('pick', skill, needsTarget(skill) && accepts(state, source, targetSlotId, skill) ? targetSlotId : null);
    }

    /** 技か対象を替える。そろえば確定まで進み、音もそちらだけになる。 */
    change(name, skillId, targetSlotId, notice = '') {
        const { source, committed } = this.current();
        const complete = payload(this.store.state, source, skillId, targetSlotId);
        this.store.setDeclare({ editing: true, sent: false, skillId, targetSlotId, notice });
        if (committed) return this.sound(name); // 確定済みの内容は、もう一度確定するまで変えない
        // 引き寄せで固定された相手は、技を選んだ時点で決まっている。
        if (complete || payload(this.store.state, source, skillId, this.current().targetSlotId)) return this.commit();
        this.preview(skillId, targetSlotId ? { type: 'single_slot', slot_id: targetSlotId } : NONE);
        this.sound(name);
    }

    commit() {
        const { source, skillId, targetSlotId } = this.current();
        const target = source && payload(this.store.state, source, skillId, targetSlotId);
        if (!target) return;
        const reason = blocked(this.store.state, source, skillId);
        if (reason) return this.refuse(`この技は使えません：${reason}`);
        this.store.setDeclare({ editing: true, sent: true, skillId, targetSlotId, notice: '' });
        this.socket.sendIntentCommit(...this.battle(), source, skillId, target);
        this.sound('commit');
    }

    uncommit() {
        const { source, committed } = this.current();
        if (!committed) return;
        this.socket.sendIntentUncommit(...this.battle(), source);
        this.sound('cancel');
    }

    /** 下書きを捨てる。まだ確定していなければ、ほかの人に見せていた狙いも消す。 */
    cancel() {
        const { committed } = this.current();
        this.store.setDeclare({ editing: !committed, sent: false, skillId: null, targetSlotId: null, notice: '' });
        if (!committed) this.preview(null, NONE);
        this.sound('cancel');
    }

    /** 今出す操作。commit と cancel はボタンの文言。 */
    actions() {
        const { source, skillId, targetSlotId, committed, draft } = this.current();
        const open = !!source && !this.store.state.declare.sent && (draft || !committed);
        const ready = open && !!payload(this.store.state, source, skillId, targetSlotId);
        const chosen = skillId || (targetSlotId && targetSlotId !== lockOf(this.store.state, source));
        return {
            commit: ready ? (committed ? '変更を確定' : '宣言を確定') : '',
            cancel: !open ? '' : committed ? '編集を中止' : chosen ? '選択を解除' : '',
            uncommit: committed && !draft,
            next: this.waiting().find(id => id !== source) || null,
        };
    }

    preview(skillId, target) {
        this.socket.sendIntentPreview(...this.battle(), this.current().source, skillId, target);
    }

    battle() {
        const { room_id: room, room_name: name, battle_id: battle } = this.store.state;
        return [room || name, battle];
    }
}

export const declaration = new Declaration();
