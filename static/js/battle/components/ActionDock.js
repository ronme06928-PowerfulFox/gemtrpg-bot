import { store } from '../core/BattleStore.js';
import { inactive } from '../core/declare_rules.js';
import { eventBus } from '../core/EventBus.js';
import { socketClient } from '../core/SocketClient.js';

const _battleVerbose = () => (typeof window !== 'undefined' && !!window.BATTLE_DEBUG_VERBOSE);
const _battleLog = (...args) => { if (_battleVerbose()) console.log(...args); };

class ActionDock {
    constructor() {
        this._unsubscribe = null;
        this._initialized = false;
        this._resolveStartPending = false;
    }

    initialize() {
        if (this._initialized) return true;

        if (typeof window.initializeActionDock === 'function' && !window.actionDockInitialized) {
            try {
                window.initializeActionDock();
                window.actionDockInitialized = true;
            } catch (e) {
                console.warn('[ActionDock:init] legacy initialize failed (ignored)', e);
            }
        }

        this._unsubscribe = store.subscribe((state) => this._onStateChange(state));
        this._initialized = true;
        _battleLog('ActionDock Component: Initialized');
        return true;
    }

    update() {
        if (typeof window.updateActionDock === 'function') {
            try {
                window.updateActionDock();
            } catch (e) {
                console.warn('[ActionDock:update] legacy update failed (ignored)', e);
            }
        }
        this._renderResolveStart(store.state || {});
    }

    destroy() {
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        this._initialized = false;
    }

    _onStateChange(state) {
        if (state?.phase !== 'select' || state?.battleError) {
            this._resolveStartPending = false;
        }
        if (typeof window.updateActionDock === 'function') {
            try {
                window.updateActionDock();
            } catch (e) {
                console.warn('[ActionDock:onStateChange] legacy update failed (ignored)', e);
            }
        }
        this._renderResolveStart(state);
    }

    /** 手札の右端の「解決開始」。 */
    _renderResolveStart(state) {
        const button = document.getElementById('sr-resolve-confirm-btn');
        if (!button) return;
        const canStart = state.play_mode !== 'hollow' || window.HollowParty?.canProgress(state);
        button.hidden = !((state.mode || 'battle') === 'battle' && (state.combat_phase || 'active') === 'active'
            && state.phase === 'select' && canStart);
        button.disabled = !this._isResolveReadyForConfirm(state) || this._resolveStartPending;
        button.onclick = () => this._startResolve();
    }

    _startResolve() {
        if (!this._isResolveReadyForConfirm(store.state || {})) return;
        const roomName = store.get('room_name') || store.get('room_id') || null;
        // battleError is a persistent Store field. A previous, unrelated error
        // must not be mistaken for a rejection of this new resolve request.
        store.clearBattleError();
        if (!socketClient.sendResolveStart(roomName)) return;
        this._resolveStartPending = true;
        eventBus.emit('battle:resolve:start:requested', {
            room_id: store.get('room_id') || roomName,
            battle_id: store.get('battle_id') || null,
            round: Number(store.get('round') || 0)
        });
        this._renderResolveStart(store.state || {});
    }

    _isResolveReadyForConfirm(state) {
        if (!state || state.phase !== 'select') return false;
        if (state.resolveReady) return true;

        const slots = state.slots || {}, intents = state.intents || {};
        const required = Object.keys(slots).filter(id => !inactive(slots[id]));
        if (required.length === 0) return false;
        return required.every((slotId) => !!intents[slotId]?.committed);
    }
}

export const actionDock = new ActionDock();

if (typeof window !== 'undefined') {
    window.ActionDockComponent = actionDock;
}
