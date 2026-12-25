/**
 * BattleStore - 状態管理シングルトン
 *
 * すべてのバトル関連データを集中管理し、Observerパターンで
 * UIコンポーネントに状態変更を通知します。
 *
 * クラシックスクリプトも window.battleState を参照します。
 */
import { settle } from './declare_rules.js';

const _battleVerbose = () => (typeof window !== 'undefined' && !!window.BATTLE_DEBUG_VERBOSE);
const _battleLog = (...args) => { if (_battleVerbose()) console.log(...args); };
const _battleDebug = (...args) => { if (_battleVerbose()) console.debug(...args); };

// 宣言の選択。editing の間だけ skillId・targetSlotId を下書きとして使う。sent は確定の返事待ち。
function createDeclare() {
    return { sourceSlotId: null, editing: false, sent: false, skillId: null, targetSlotId: null, notice: '' };
}

// 初期状態（ルームに入るたびにここから作り直す）
function createInitialState() {
    return {
        characters: [],
        timeline: [],
        logs: [],
        round: 0,
        room_name: null,
        phase: 'select',
        slots: {},
        intents: {},
        redirects: [],
        resolveTrace: [],
        resolveReady: false,
        resolveReadyInfo: null,
        resolvePresentation: null,
        room_id: null,
        battle_id: null,
        battleError: null,
        usableSkillIds: {},
        declare: createDeclare()
    };
}

class BattleStore {
    constructor() {
        this._state = createInitialState();
        this._listeners = new Set();
        this._initialized = false;
        this._debugLastLogAt = 0;
    }

    /**
     * 状態の取得（読み取り専用）
     */
    get state() {
        return this._state;
    }

    /**
     * 初期化済みかどうか
     */
    get initialized() {
        return this._initialized;
    }

    /**
     * 初期化
     * @param {Object} initialState - サーバーから受信した初期状態
     */
    initialize(initialState) {
        if (initialState) {
            this._state = { ...this._state, ...initialState };
        }
        this._initialized = true;
        this._publishWindowState();
        this._notify();
        _battleLog('📦 BattleStore: Initialized');
    }

    /**
     * 別のルームに入る時、前のルームの状態を残さずに作り直す。
     * @param {Object} roomState - 新しいルームの状態
     */
    resetForRoom(roomState) {
        this._state = createInitialState();
        this.initialize(roomState);
    }

    /**
     * 状態の更新
     * @param {Object} newState - 更新する状態のサブセット
     */
    setState(newState) {
        // Debug: Log Store Update
        const newtl = newState.timeline ? newState.timeline.length : 'undef';
        const newch = newState.characters ? newState.characters.length : 'undef';
        const oldtl = this._state.timeline ? this._state.timeline.length : 'undef';
        _battleLog(`📦 Store.setState: New(tl=${newtl}, ch=${newch}) vs Old(tl=${oldtl})`);

        // Guard: while select/resolve is active and slots exist, ignore empty timeline overwrite.
        const phase = newState.phase ?? this._state.phase;
        const guardPhases = new Set(['select', 'resolve_mass', 'resolve_single', 'round_end']);
        const nextSlots = (newState.slots !== undefined) ? (newState.slots || {}) : (this._state.slots || {});
        const slotsCount = Array.isArray(nextSlots) ? nextSlots.length : Object.keys(nextSlots || {}).length;
        const hasOldTimeline = Array.isArray(this._state.timeline) && this._state.timeline.length > 0;
        const incomingTimelineEmpty = Array.isArray(newState.timeline) && newState.timeline.length === 0;
        const hasOldSlots = (() => {
            const oldSlots = this._state.slots || {};
            return Array.isArray(oldSlots) ? oldSlots.length > 0 : Object.keys(oldSlots).length > 0;
        })();
        const incomingSlotsEmpty = (() => {
            if (newState.slots === undefined) return false;
            const incoming = newState.slots || {};
            return Array.isArray(incoming) ? incoming.length === 0 : Object.keys(incoming).length === 0;
        })();

        const hasIncomingRound = Object.prototype.hasOwnProperty.call(newState, 'round');
        const nextRound = hasIncomingRound ? (newState.round ?? this._state.round) : this._state.round;
        const roundChanged = Number(nextRound) !== Number(this._state.round);

        // 同じラウンド内で一時的に空の配信が届いても行動枠を消さない（ちらつき防止）。
        if (!roundChanged && incomingTimelineEmpty && hasOldTimeline && guardPhases.has(phase) && slotsCount > 0) {
            delete newState.timeline;
            _battleDebug(`[BattleStore] guarded timeline overwrite phase=${phase} slots=${slotsCount}`);
        }
        if (!roundChanged && incomingSlotsEmpty && hasOldSlots && guardPhases.has(phase)) {
            delete newState.slots;
            _battleDebug(`[BattleStore] guarded slots overwrite phase=${phase}`);
        }

        if (roundChanged) {
            // 前ラウンドの行動枠は新しいラウンド（戦闘終結でのRound 0を含む）では無効。
            // 新ラウンドの行動枠はスロット情報の配信で届くため、ここでは前ラウンド分だけを捨てる。
            for (const key of ['slots', 'intents']) {
                if (!Object.prototype.hasOwnProperty.call(newState, key)) newState[key] = {};
            }
            if (!Object.prototype.hasOwnProperty.call(newState, 'timeline')) newState.timeline = [];
            if (!Object.prototype.hasOwnProperty.call(newState, 'resolveTrace')) newState.resolveTrace = [];
        }

        this._state = { ...this._state, ...newState };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('setState');
    }

    setRoundStarted(payload) {
        const has = (key) => Object.prototype.hasOwnProperty.call(payload || {}, key);
        this._state = {
            ...this._state,
            room_id: payload.room_id || this._state.room_id,
            play_mode: payload.play_mode || this._state.play_mode,
            battle_id: payload.battle_id || this._state.battle_id,
            room_name: payload.room_id || this._state.room_name,
            round: payload.round ?? this._state.round,
            phase: payload.phase || this._state.phase,
            slots: payload.slots || {},
            timeline: payload.timeline || [],
            intents: has('intents') ? (payload.intents || {}) : (this._state.intents || {}),
            redirects: has('redirects') ? (payload.redirects || []) : (this._state.redirects || []),
            resolveTrace: has('trace') ? (payload.trace || []) : [],
            resolveReady: has('resolve_ready') ? !!payload.resolve_ready : false,
            resolveReadyInfo: has('resolve_ready_info') ? (payload.resolve_ready_info || null) : null,
            resolvePresentation: has('presentation')
                ? (payload.presentation || null)
                : this._state.resolvePresentation,
            usableSkillIds: has('usable_skill_ids')
                ? (payload.usable_skill_ids || {})
                : this._state.usableSkillIds,
            battleError: null,
            declare: createDeclare()
        };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_round_started');
    }

    applyBattleState(payload) {
        const guardPhases = new Set(['select', 'resolve_mass', 'resolve_single', 'round_end']);
        const phase = payload.phase || this._state.phase;
        const incomingSlots = payload.slots;
        const incomingTimeline = payload.timeline;
        const oldSlots = this._state.slots || {};
        const oldTimeline = this._state.timeline || [];
        const oldSlotsCount = Array.isArray(oldSlots) ? oldSlots.length : Object.keys(oldSlots).length;
        const incomingSlotsCount = incomingSlots === undefined
            ? null
            : (Array.isArray(incomingSlots) ? incomingSlots.length : Object.keys(incomingSlots || {}).length);
        const hasIncomingRound = Object.prototype.hasOwnProperty.call(payload, 'round');
        const nextRound = hasIncomingRound ? (payload.round ?? this._state.round) : this._state.round;
        const roundChanged = Number(nextRound) !== Number(this._state.round);

        // 同じラウンド内で一時的に空の配信が届いても行動枠を消さない（ちらつき防止）。
        // ラウンドが変わった配信（戦闘終結でのRound 0など）は前ラウンドの行動枠を保持しない。
        const preserveSlots = !roundChanged && guardPhases.has(phase) && oldSlotsCount > 0 && incomingSlotsCount === 0;
        const preserveTimeline = !roundChanged && guardPhases.has(phase)
            && Array.isArray(oldTimeline) && oldTimeline.length > 0
            && Array.isArray(incomingTimeline) && incomingTimeline.length === 0;

        const hasTraceSnapshot = payload.trace_is_snapshot === true && Array.isArray(payload.trace);
        const traceSnapshot = hasTraceSnapshot
            ? payload.trace.filter((entry, idx, allEntries) => {
                if (entry?.step_index === undefined || entry?.step_index === null) return true;
                return allEntries.findIndex((candidate) => (
                    candidate?.step_index !== undefined
                    && candidate?.step_index !== null
                    && Number(candidate.step_index) === Number(entry.step_index)
                )) === idx;
            })
            : null;
        const baseResolveTrace = traceSnapshot || (roundChanged ? [] : (this._state.resolveTrace || []));

        this._state = {
            ...this._state,
            room_id: payload.room_id || this._state.room_id,
            battle_id: payload.battle_id || this._state.battle_id,
            room_name: payload.room_id || this._state.room_name,
            round: payload.round ?? this._state.round,
            phase,
            slots: preserveSlots ? this._state.slots : (payload.slots || {}),
            timeline: preserveTimeline ? this._state.timeline : (payload.timeline ?? this._state.timeline),
            intents: payload.intents || {},
            redirects: payload.redirects || [],
            resolveTrace: baseResolveTrace,
            resolveReady: payload.resolve_ready !== undefined ? !!payload.resolve_ready : this._state.resolveReady,
            resolveReadyInfo: payload.resolve_ready_info !== undefined ? (payload.resolve_ready_info || null) : this._state.resolveReadyInfo,
            resolvePresentation: payload.presentation !== undefined
                ? (payload.presentation || null)
                : this._state.resolvePresentation,
            battleError: payload.battle_error || null,
            usableSkillIds: payload.usable_skill_ids !== undefined ? (payload.usable_skill_ids || {}) : this._state.usableSkillIds
        };
        this._state.declare = settle(this._state.declare, this._state.intents);
        if (!hasTraceSnapshot && Array.isArray(payload.trace) && payload.trace.length > 0) {
            this._state = { ...this._state, resolveTrace: [...baseResolveTrace, ...payload.trace] };
        }
        if (preserveSlots) {
            _battleDebug(`[BattleStore] guarded slots overwrite phase=${phase}`);
        }
        if (preserveTimeline) {
            _battleDebug(`[BattleStore] guarded timeline overwrite phase=${phase}`);
        }
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_state_updated');
    }

    setPhase(phase) {
        const nextPhase = phase || this._state.phase;
        const resetResolveForSelect = nextPhase === 'select';
        this._state = {
            ...this._state,
            phase: nextPhase,
            resolveTrace: resetResolveForSelect ? [] : (this._state.resolveTrace || []),
            resolveReady: nextPhase === 'select' ? this._state.resolveReady : false,
            resolveReadyInfo: nextPhase === 'select' ? this._state.resolveReadyInfo : null
        };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_phase_changed');
    }

    appendResolveTrace(traceEntries) {
        const nextEntries = Array.isArray(traceEntries) ? traceEntries : [];
        this._state = {
            ...this._state,
            resolveTrace: [...(this._state.resolveTrace || []), ...nextEntries]
        };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_resolve_trace_appended');
    }

    setRoundFinished(round) {
        this._state = {
            ...this._state,
            round: round ?? this._state.round,
            phase: 'round_end',
            resolveReady: false,
            resolveReadyInfo: null,
            declare: createDeclare()
        };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_round_finished');
    }

    setBattleError(message) {
        this._state = {
            ...this._state,
            battleError: message || null,
            declare: { ...this._state.declare, sent: false, notice: message || '' }
        };
        this._publishWindowState();
        this._notify();
    }

    setResolveReady(payload) {
        const info = payload || {};
        this._state = {
            ...this._state,
            resolveReady: (info.ready !== undefined) ? !!info.ready : true,
            resolveReadyInfo: info
        };
        this._publishWindowState();
        this._notify();
        this._debugLogSelectResolveSummary('battle_resolve_ready');
    }

    setResolvePresentation(payload) {
        const data = payload || {};
        const presentation = data.presentation || data;
        if (data.room_id && this._state.room_id && String(data.room_id) !== String(this._state.room_id)) return;
        if (data.battle_id && this._state.battle_id && String(data.battle_id) !== String(this._state.battle_id)) return;
        if (data.round !== undefined && Number(data.round) !== Number(this._state.round)) return;
        const currentRevision = Number(this._state.resolvePresentation?.revision ?? -1);
        const incomingRevision = Number(presentation?.revision ?? -1);
        if (Number.isFinite(currentRevision) && Number.isFinite(incomingRevision) && incomingRevision < currentRevision) return;
        this._state = {
            ...this._state,
            resolvePresentation: presentation || null
        };
        this._publishWindowState();
        this._notify();
    }

    clearBattleError() {
        if (!this._state.battleError) return;
        this._state = {
            ...this._state,
            battleError: null
        };
        this._publishWindowState();
        this._notify();
    }

    setDeclare(patch) {
        this._state = {
            ...this._state,
            declare: settle({ ...this._state.declare, ...patch }, this._state.intents)
        };
        this._publishWindowState();
        this._notify();
    }

    /**
     * 状態の一部を取得
     * @param {string} key - 取得するキー
     */
    get(key) {
        return this._state[key];
    }

    /**
     * 購読（Subscribe）
     * @param {Function} listener - 状態変更時に呼び出されるコールバック
     * @returns {Function} 購読解除用の関数
     */
    subscribe(listener) {
        this._listeners.add(listener);
        // 購読解除用関数を返す
        return () => this._listeners.delete(listener);
    }

    /**
     * クラシックスクリプトが読む window.battleState を更新する。
     */
    _publishWindowState() {
        if (typeof window !== 'undefined') {
            window.battleState = this._state;
        }
    }

    /**
     * リスナーへの通知
     */
    _notify() {
        this._listeners.forEach(listener => {
            try {
                listener(this._state);
            } catch (e) {
                console.error('BattleStore: Listener error', e);
            }
        });
    }

    _debugLogSelectResolveSummary(source) {
        if (!_battleVerbose()) return;
        const now = Date.now();
        if (now - this._debugLastLogAt < 200) {
            return;
        }
        this._debugLastLogAt = now;

        const slotsCount = Object.keys(this._state.slots || {}).length;
        const intentsCount = Object.keys(this._state.intents || {}).length;
        const traceLen = (this._state.resolveTrace || []).length;
        const resolveReady = !!this._state.resolveReady;
        _battleLog(
            `[BattleStore:${source}] phase=${this._state.phase} slots=${slotsCount} intents=${intentsCount} trace=${traceLen} resolveReady=${resolveReady}`
        );
    }
}

// シングルトンインスタンス
export const store = new BattleStore();

// クラシックスクリプトのイベント処理から参照する。
if (typeof window !== 'undefined') {
    window.BattleStore = store;
}
