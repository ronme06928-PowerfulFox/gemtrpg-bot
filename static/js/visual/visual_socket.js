/* static/js/visual/visual_socket.js */

/**
 * Sets up all Socket.IO event handlers for the Visual Battle tab.
 * Should be called once during initialization.
 */
window.setupVisualSocketHandlers = function () {
    if (window._socketHandlersActuallyRegistered) return;
    window._socketHandlersActuallyRegistered = true;

    const _battleVerbose = () => (typeof window !== 'undefined' && !!window.BATTLE_DEBUG_VERBOSE);
    const _battleLog = (...args) => { if (_battleVerbose()) console.log(...args); };
    const _battleInfo = (...args) => { if (_battleVerbose()) console.info(...args); };

    _battleLog('[visual_socket] Registering socket handlers...');

    const hasCoreStoreListeners = () => !!(
        window.BattleStore
        && window.SocketClient
        && window.SocketClient._initialized
    );

    const applyBattleStore = (fnName, payload) => {
        if (hasCoreStoreListeners()) {
            return 'core';
        }
        if (window.BattleStore && typeof window.BattleStore[fnName] === 'function') {
            window.BattleStore[fnName](payload);
            return 'local';
        }
        return '';
    };

    const registerSocketHandler = (eventName, handler, options = {}) => {
        if (
            window.SocketClient
            && typeof window.SocketClient.on === 'function'
            && window.SocketClient.on(eventName, handler, options)
        ) {
            return true;
        }
        if (options.replace && typeof socket.off === 'function') {
            socket.off(eventName);
        }
        socket.on(eventName, handler);
        return true;
    };

  let denied = {message: '', at: -Infinity};
  registerSocketHandler('character_operation_denied', ({message}) => {
    const repeated = message === denied.message && Date.now() - denied.at < 3000;
    denied = {message, at: Date.now()};
    if (!repeated) window.showAppNotice(message, {kind: 'error'});
  });
  registerSocketHandler('exploration_check_rolled', window.ExplorationCheck.receive);
  registerSocketHandler('posts_changed', ({message}) => window.showAppNotice(message, {kind: 'success'}));

    const renderVisualBattleUi = (options = {}) => {
        const {
            map = false,
            actionDock = false,
        } = options;

        if (map && typeof renderVisualMap === 'function') renderVisualMap();
        if (actionDock && typeof updateActionDock === 'function') updateActionDock();
    };

    // 解決の間は、再生より先に結果が読めないよう、会話以外の記録を溜めておく。
    const heldLogs = [];
    const isResolving = () => ['resolve_mass', 'resolve_single'].includes(window.BattleStore?.state?.phase) || !!window.ResolveFlow?.playing;
    const writeLog = window.logToBattleLog;
    window.logToBattleLog = (log) => {
        if (window.ExplorationCheck.hold(log, writeLog)) return;
        if (log.type === 'chat' || !isResolving()) writeLog(log);
        else heldLogs.push(log);
    };
    // before より前の段の記録を出す。段の印がない記録は、次の段の記録と一緒に出す。
    const releaseLogs = (before = Infinity) => {
        const next = heldLogs.findIndex(({ resolve_step_index: step }) => step !== undefined && step >= before);
        let end = next < 0 ? heldLogs.length : next;
        if (before < Infinity) while (end && heldLogs[end - 1].resolve_step_index === undefined) end -= 1;
        heldLogs.splice(0, end).forEach(writeLog);
    };
    window.EventBus.on('battle:resolve:flow:step', ({ index }) => releaseLogs(index));
    window.EventBus.on('battle:resolve:flow:completed', () => releaseLogs());

    const _countSpentEntries = (stateLike) => {
        if (!stateLike) return 0;
        const tl = Array.isArray(stateLike.timeline) ? stateLike.timeline : [];
        if (tl.length === 0) return 0;

        // Room timeline entries carry their own acted flag.
        if (typeof tl[0] === 'object' && tl[0] !== null) {
            return tl.filter((e) => !!(e?.acted || e?.spent || e?.consumed || e?.done)).length;
        }

        // Slot timeline entries: [slot_id, ...], infer from slots.
        const slots = stateLike.slots || {};
        return tl.filter((slotId) => {
            const s = slots?.[slotId];
            return !!(s?.disabled || s?.spent || s?.consumed || s?.done);
        }).length;
    };

    const syncVisualBattleStateFromStore = () => {
        if (typeof battleState === 'undefined') return;
        if (!window.BattleStore || !window.BattleStore.state) return;
        const s = window.BattleStore.state;
        if (s.characters !== undefined) battleState.characters = s.characters;
        if (s.phase !== undefined) battleState.phase = s.phase;
        if (s.round !== undefined) battleState.round = s.round;
        if (s.timeline !== undefined) battleState.timeline = s.timeline;
        if (s.slots !== undefined) battleState.slots = s.slots;
        if (s.intents !== undefined) battleState.intents = s.intents;
        if (s.redirects !== undefined) battleState.redirects = s.redirects;
        if (s.resolveTrace !== undefined) battleState.resolveTrace = s.resolveTrace;
        if (s.battleError !== undefined) battleState.battleError = s.battleError;
    };

    const applyBattlePayloadToVisualState = (payload) => {
        if (typeof battleState === 'undefined' || !payload) return;
        const prevRound = Number(battleState.round ?? 0);
        const nextRound = (payload.round !== undefined) ? Number(payload.round ?? prevRound) : prevRound;
        const roundChanged = Number.isFinite(nextRound) && nextRound !== prevRound;
        const nextPhase = payload.phase !== undefined ? String(payload.phase || '') : String(battleState.phase || '');
        if (roundChanged || nextPhase === 'select') {
            battleState.resolveTrace = [];
        }
        if (payload.room_id !== undefined) battleState.room_id = payload.room_id;
        if (payload.battle_id !== undefined) battleState.battle_id = payload.battle_id;
        if (payload.round !== undefined) battleState.round = payload.round;
        if (payload.phase !== undefined) battleState.phase = payload.phase;
        if (payload.slots !== undefined) battleState.slots = payload.slots || {};
        if (payload.timeline !== undefined) battleState.timeline = payload.timeline || [];
        if (payload.intents !== undefined) battleState.intents = payload.intents || {};
        if (payload.redirects !== undefined) battleState.redirects = payload.redirects || [];
        if (payload.resolve_ready !== undefined) battleState.resolveReady = !!payload.resolve_ready;
        if (payload.resolve_ready_info !== undefined) battleState.resolveReadyInfo = payload.resolve_ready_info || null;
        if (payload.battle_error !== undefined) battleState.battleError = payload.battle_error || null;
        if (payload.trace !== undefined) {
            const current = Array.isArray(battleState.resolveTrace) ? battleState.resolveTrace : [];
            const append = Array.isArray(payload.trace) ? payload.trace : [];
            battleState.resolveTrace = current.concat(append);
        }
    };

    // --- State Update ---
    registerSocketHandler('state_updated', (state) => {
        // Debug: Log incoming state details
        const timelineLen = state.timeline ? state.timeline.length : 'undefined';
        const charsLen = state.characters ? state.characters.length : 'undefined';
        _battleLog(`[state_updated] timeline=${timelineLen}, chars=${charsLen}`, state);

        // Create a flag to track if we handled this via Store
        const storeMode = hasCoreStoreListeners() ? 'core' : (window.BattleStore ? 'local' : '');

        if (storeMode === 'local') {
            // Let Store handle state management and sync to global battleState
            // This allows Store guards to protect against invalid data
            window.BattleStore.setState(state);
        }

        if (!storeMode && typeof battleState !== 'undefined') {
            battleState = state;
        }
        syncVisualBattleStateFromStore();
        if (typeof window.renderCombatSessionControls === 'function') {
            window.renderCombatSessionControls(state);
        }

        if (document.getElementById('visual-battle-container')) {
            const mode = state.mode || 'battle';
            setBattleView(mode);
            if (mode === 'exploration') {
                if (window.ExplorationView && typeof window.ExplorationView.render === 'function') {
                    window.ExplorationView.render(state);
                }
            } else if (!storeMode) {
                renderVisualMap();
            }

            const newLogCount = (state.logs && Array.isArray(state.logs)) ? state.logs.length : 0;
            if (newLogCount !== window._lastLogCount) {
                if (isResolving()) {
                    // Resolve中のstate反映では再描画せず、件数だけ追従して再掲を防ぐ。
                    window._lastLogCount = newLogCount;
                } else if (typeof renderVisualLogHistory === 'function') {
                    const prevLogCount = Number(window._lastLogCount || 0);
                    const canAppendOnly = (
                        typeof window.appendVisualLogBatch === 'function'
                        && prevLogCount > 0
                        && newLogCount > prevLogCount
                        && (newLogCount - prevLogCount) <= 20
                        && Array.isArray(state.logs)
                    );
                    if (canAppendOnly) {
                        window.appendVisualLogBatch(state.logs.slice(prevLogCount));
                    } else {
                        renderVisualLogHistory(state.logs);
                    }
                    window._lastLogCount = newLogCount;
                }
            }

            if (!storeMode && !window.actionDockInitialized && typeof initializeActionDock === 'function') {
                initializeActionDock();
                window.actionDockInitialized = true;
            } else if (!storeMode && typeof updateActionDock === 'function') {
                try { updateActionDock(); } catch (e) { console.error(e); }
            }

        }
    });

    // --- Select/Resolve New Flow Events ---
    registerSocketHandler('battle_round_started', (payload) => {
        _battleLog('[visual_socket] battle_round_started', payload);
        const handled = applyBattleStore('setRoundStarted', payload || {});
        if (handled) {
            syncVisualBattleStateFromStore();
            if (handled !== 'core') {
                renderVisualBattleUi({ map: true, actionDock: true });
            }
        }
        else {
            applyBattlePayloadToVisualState(payload || {});
            renderVisualBattleUi({ map: true, actionDock: true });
        }
    });

    registerSocketHandler('battle_state_updated', (payload) => {
        const slotsLen = payload?.slots ? Object.keys(payload.slots).length : 0;
        const intentsLen = payload?.intents ? Object.keys(payload.intents).length : 0;
        _battleLog(`[visual_socket] battle_state_updated phase=${payload?.phase} slots=${slotsLen} intents=${intentsLen}`);
        const handled = applyBattleStore('applyBattleState', payload || {});
        if (handled) syncVisualBattleStateFromStore();
        else {
            applyBattlePayloadToVisualState(payload || {});
            renderVisualBattleUi({ map: true, actionDock: true });
        }
        if (!isResolving()) releaseLogs();

        // Observation log for select/resolve correctness checks.
        const observed = (window.BattleStore && window.BattleStore.state) ? window.BattleStore.state : battleState;
        const tlLen = Array.isArray(observed?.timeline) ? observed.timeline.length : 0;
        const spent = _countSpentEntries(observed);
        _battleInfo(
            `[OBS] phase=${observed?.phase || payload?.phase || 'n/a'} tl=${tlLen} slots=${Object.keys(observed?.slots || {}).length} intents=${Object.keys(observed?.intents || {}).length} spent=${spent}`
        );

    });

    registerSocketHandler('battle_resolve_ready', (payload) => {
        _battleLog('[visual_socket] battle_resolve_ready', payload);
        const handled = applyBattleStore('setResolveReady', payload || { ready: true });
        if (handled) syncVisualBattleStateFromStore();
        else {
            applyBattlePayloadToVisualState({ resolve_ready: true, resolve_ready_info: payload || {} });
            renderVisualBattleUi({ actionDock: true });
        }
    });

    registerSocketHandler('battle_phase_changed', (payload) => {
        _battleLog('[visual_socket] battle_phase_changed', payload);
        const handled = applyBattleStore('setPhase', (payload || {}).to);
        if (handled) syncVisualBattleStateFromStore();
        else {
            applyBattlePayloadToVisualState({ phase: (payload || {}).to });
            renderVisualBattleUi({ map: true, actionDock: true });
        }
        if (!isResolving()) releaseLogs();
    });

    registerSocketHandler('battle_resolve_trace_appended', (payload) => {
        const trace = (payload && payload.trace) || [];
        _battleLog(`[visual_socket] battle_resolve_trace_appended +${trace.length}`);
        const handled = applyBattleStore('appendResolveTrace', trace);
        if (handled) syncVisualBattleStateFromStore();
        else applyBattlePayloadToVisualState({ trace });
    });

    registerSocketHandler('battle_round_finished', (payload) => {
        _battleLog('[visual_socket] battle_round_finished', payload);
        _battleInfo('[OBS] round_finished payload_keys=', Object.keys(payload || {}));
        const handled = applyBattleStore('setRoundFinished', (payload || {}).round);
        if (handled) syncVisualBattleStateFromStore();
        else {
            applyBattlePayloadToVisualState({ round: (payload || {}).round, phase: 'round_end' });
            renderVisualBattleUi({ actionDock: true });
        }
        if (!isResolving()) releaseLogs();
    });

    registerSocketHandler('battle_error', (payload) => {
        const message = payload?.message || 'Battle error';
        console.warn('[visual_socket] battle_error', payload);
        if (!applyBattleStore('setBattleError', message) && typeof battleState !== 'undefined') {
            battleState.battleError = message;
        }
        if (window.EventBus && typeof window.EventBus.emit === 'function') {
            window.EventBus.emit('battle:error', payload || { message });
        }
        if (!(window.BattleStore && typeof window.BattleStore.setBattleError === 'function')) {
            renderVisualBattleUi({ actionDock: true });
        }
    });

    // --- Differential Stat Updates ---
    if (typeof window.EventBus !== 'undefined' && !window._charStatUpdatedListenerRegistered) {
        window._charStatUpdatedListenerRegistered = true;
        window.EventBus.on('char:stat:updated', (data) => {
            updateCharacterTokenVisuals(data);
        });
    }

    // --- Skill Declaration Results ---
    registerSocketHandler('skill_declaration_result', (data) => {
        if (!data.prefix) return;

        if (String(data.prefix).startsWith('declare_canopy_')) {
            window.BattleCanopy?.receive(data);
            return;
        }

        if (data.prefix && (data.prefix.startsWith('immediate_') || data.prefix.startsWith('gem_'))) {
            if (data.error) {
                window.showAppNotice(data.final_command || "\u30a8\u30e9\u30fc\u304c\u767a\u751f\u3057\u307e\u3057\u305f", {kind: 'error'});
            }
            return;
        }

    }, { replace: true });

    _battleLog('[visual_socket] Socket handlers registered.');
}
