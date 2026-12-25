/**
 * BoardPresentationCoordinator
 *
 * サーバー状態は常に BattleStore に反映しつつ、演出中だけ盤面へ渡す
 * 表示用スナップショットを固定する。これにより、状態遷移の途中で
 * スロットバッジと矢印の描画先だけが一時的に失われることを防ぐ。
 */

import { store } from './BattleStore.js';
import { eventBus } from './EventBus.js';

function boardDigest(state = {}) {
    const characters = Array.isArray(state.characters) ? state.characters : [];
    const slots = state.slots && typeof state.slots === 'object' ? state.slots : {};
    const intents = state.intents && typeof state.intents === 'object' ? state.intents : {};
    const slotView = Object.keys(slots).sort().map((id) => {
        const slot = slots[id] || {};
        return [id, slot.actor_id, slot.actor_char_id, slot.initiative, slot.index_in_actor, slot.disabled];
    });
    const intentView = Object.keys(intents).sort().map((id) => {
        const intent = intents[id] || {};
        return [id, intent.skill_id, intent.target, !!intent.committed];
    });
    return JSON.stringify({
        battle_id: state.battle_id,
        round: state.round,
        is_round_ended: state.is_round_ended,
        phase: state.phase,
        declare: state.declare,
        usable_skill_ids: state.usableSkillIds,
        // 駒の表示項目が増えても、個別の比較項目の追加漏れで更新を落とさない。
        characters,
        slots: slotView,
        intents: intentView,
        redirects: state.redirects || [],
        background_image: state.battle_map_data?.background_image || null
    });
}

export class BoardPresentationCoordinator {
    constructor({ battleStore = store, events = eventBus } = {}) {
        this._store = battleStore;
        this._events = events;
        this._state = battleStore.state;
        this._digest = boardDigest(this._state);
        this._pendingState = null;
        this._locks = new Set();
        this._listeners = new Set();
        this._unsubscribers = [];
        this._initialized = false;
    }

    get state() {
        return this._state;
    }

    subscribe(listener) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    initialize() {
        if (this._initialized) return true;
        this._state = this._store.state;
        this._digest = boardDigest(this._state);
        this._unsubscribers.push(this._store.subscribe((state) => this._onStoreChange(state)));
        this._unsubscribers.push(this._events.on('battle:resolve:start:requested', () => this.freeze('resolve-opening')));
        this._unsubscribers.push(this._events.on('battle:phase:will-change', (payload) => {
            const phase = String((payload || {}).to || '');
            if (phase === 'resolve_mass' || phase === 'resolve_single') this.freeze('resolve-flow');
        }));
        this._unsubscribers.push(this._events.on('battle:resolve:flow:completed', () => {
            this.release('resolve-opening');
            this.release('resolve-flow');
        }));
        this._unsubscribers.push(this._events.on('battle:error', () => this.release('resolve-opening')));
        this._initialized = true;
        return true;
    }

    // 別のルームに入る時、前のルームの演出の固定と保留を捨てる。
    resetForRoom() {
        this._locks.clear();
        this._pendingState = null;
        this._mark();
        this._events.emit('battle:room:changed');
    }

    // 解決の間は、固定した盤面から手札・矢印・天幕だけを消す（battle_hand.css）。
    _mark() {
        const resolving = [...this._locks].some(reason => reason.startsWith('resolve-'));
        globalThis.document?.getElementById?.('map-viewport')?.classList?.toggle('is-resolving', resolving);
        if (resolving) globalThis.window?.BattleDetail?.close();
    }

    get frozen() {
        return this._locks.size > 0;
    }

    // 固定中に手元の状態だけが変わった時、固定を解いたら描き直す。
    hold() {
        if (this.frozen) this._pendingState = this._store.state;
    }

    /**
     * 固定中の盤面を、ラウンドの始めの姿へ戻す。届いている状態は変えない。
     * hp は人物ごとの始めのHP、faces は記録された見た目。倒れて並びから外れた人は番号を戻し、もういない人は見た目ごと足す。
     */
    rewind(hp, faces = {}) {
        const people = this._state.characters || [], here = new Set(people.map(char => String(char.id)));
        const guests = Object.values(faces).filter(({ id }) => !here.has(String(id)));
        const characters = [...people, ...guests].map(char => ({ ...char, post: char.post ?? faces[char.id]?.post, hp: hp[char.id] ?? char.hp }));
        this.hold();
        this._publish({ ...this._state, characters });
    }

    freeze(reason) {
        if (reason) this._locks.add(reason);
        this._mark();
    }

    release(reason) {
        if (reason) this._locks.delete(reason);
        this._mark();
        if (this._locks.size === 0 && this._pendingState) {
            const pending = this._pendingState;
            this._pendingState = null;
            this._onStoreChange(pending);
        }
    }

    _onStoreChange(state) {
        const nextDigest = boardDigest(state);
        if (this._locks.size > 0) {
            // 固定前と同じ内容へ戻る更新も、途中の状態を上書きする必要がある。
            this._pendingState = state;
            return;
        }
        if (nextDigest === this._digest) {
            this._state = state;
            return;
        }
        this._publish(state, nextDigest);
    }

    _publish(state, digest = boardDigest(state)) {
        this._state = state;
        this._digest = digest;
        this._listeners.forEach((listener) => {
            try {
                listener(state);
            } catch (error) {
                console.error('BoardPresentationCoordinator: listener failed', error);
            }
        });
    }

    destroy() {
        this._unsubscribers.forEach((unsubscribe) => unsubscribe());
        this._unsubscribers = [];
        this._initialized = false;
    }
}

export const boardPresentationCoordinator = new BoardPresentationCoordinator();

if (typeof window !== 'undefined') {
    window.BoardPresentationCoordinator = boardPresentationCoordinator;
}
