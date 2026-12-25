/* static/js/visual/visual_main.js */

/**
 * Main Entry Point for Visual Battle Tab
 */
window.setupVisualBattleTab = async function () {
    console.log("🚀 Initializing Visual Battle Tab (Modularized)...");

    // 1. Initialize Components (Legacy & New)
    if (window.ActionDockComponent && typeof window.ActionDockComponent.initialize === 'function') {
        window.ActionDockComponent.initialize();
    }
    if (window.VisualMapComponent && typeof window.VisualMapComponent.initialize === 'function') {
        window.VisualMapComponent.initialize();
    }

    // 2. Setup Controls & UI
    window.setupBoard?.();
    setupChatDrawer();
    if (typeof setupVisualSidebarControls === 'function') setupVisualSidebarControls();
    if (typeof setupCombatSessionUi === 'function') setupCombatSessionUi();

    // 3. Register Socket Handlers
    if (typeof setupVisualSocketHandlers === 'function') setupVisualSocketHandlers();
    if (window.socket && (typeof currentRoomName !== 'undefined') && currentRoomName) {
        window.socket.emit('request_select_resolve_sync', { room: currentRoomName });
    }

    // 4. Initial Render (if state exists)
    if (typeof battleState !== 'undefined') {
        const mode = battleState.mode || 'battle';
        console.log(`[VisualMain] Initial Render. Mode: ${mode}`);

        setBattleView(mode);
        if (mode === 'exploration') {
            if (window.ExplorationView && typeof window.ExplorationView.render === 'function') {
                // Optimization: Setup once
                if (typeof window.ExplorationView.setup === 'function') window.ExplorationView.setup();
                window.ExplorationView.render(battleState);
            }
        } else {
            if (typeof renderVisualMap === 'function') renderVisualMap();
        }

        // 解決の途中で入った時は、盤面ができてから再生に加わる。
        if (window.ResolveFlow) window.ResolveFlow.sync(window.BattleStore.state);
        if (battleState.logs && typeof renderVisualLogHistory === 'function') {
            renderVisualLogHistory(battleState.logs);
        }
        if (typeof renderCombatSessionControls === 'function') {
            renderCombatSessionControls(battleState);
        }
        window.HollowMap?.sync(battleState);
    }

    // 5. Action Dock Lazy Init
    if (!window.actionDockInitialized) {
        if (battleState && battleState.mode === 'exploration') {
            if (typeof updateActionDock === 'function') setTimeout(updateActionDock, 100);
        } else if (typeof initializeActionDock === 'function') {
            initializeActionDock();
        }
        window.actionDockInitialized = true;
    }

    console.log("✅ Visual Battle Tab Initialized.");
}

// Auto-init if DOM is ready and we are not waiting for tab switch
// However, main.js usually calls setupVisualBattleTab() when tab is clicked.
// So we just define it here.
