/* static/js/visual/visual_globals.js */

// Global State Variables for Visual Battle

window.canControlCharacter = function (charId) {
    if (typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM') return true;
    if (typeof battleState === 'undefined' || !battleState.characters) return false;
    const char = battleState.characters.find(c => c.id === charId);
    const idMatch = (typeof currentUserId !== 'undefined' && char && char.owner_id && char.owner_id === currentUserId);
    const nameMatch = (char && char.owner === currentUsername);
    return idMatch || nameMatch;
};

// UI State
window.currentVisualLogFilter = 'all';
window._lastLogCount = 0;
window.actionDockInitialized = false;

// Socket Handler Flags
window._socketHandlersActuallyRegistered = false;
window._charStatUpdatedListenerRegistered = false;

// Constants
window.VISUAL_MAX_LOG_ITEMS = 100;

console.log('[visual_globals] Loaded.');
