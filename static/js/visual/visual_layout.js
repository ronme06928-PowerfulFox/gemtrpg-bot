/* static/js/visual/visual_layout.js */

// 探索と戦闘の配分。戦闘の画面では右の列を畳み、「チャット」で盤面の右に重ねて開く。

const battleRoot = () => document.getElementById('visual-battle-container');

function showBattleChat(open) {
    const button = document.getElementById('battle-chat-btn');
    battleRoot().classList.toggle('is-chat-open', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) delete button.dataset.unread;
}

// mode は battle か exploration。出す部品はCSSで決める。
window.setBattleView = function (mode) {
    const root = battleRoot();
    if (root) root.dataset.view = mode === 'exploration' ? 'exploration' : 'battle';
};

window.setupChatDrawer = function () {
    const button = document.getElementById('battle-chat-btn');
    if (!button) return;
    showBattleChat(false);
    button.onclick = () => showBattleChat(!battleRoot().classList.contains('is-chat-open'));
};

// 届いた会話の印。ダイスとシステムの記録、読めない秘密の発言では付けない。
window.noticeBattleChat = function (log) {
    const root = battleRoot(), button = document.getElementById('battle-chat-btn');
    if (!button || log.type !== 'chat' || root.dataset.view !== 'battle' || root.classList.contains('is-chat-open')) return;
    if (log.secret && currentUserAttribute !== 'GM' && log.user !== currentUsername) return;
    button.dataset.unread = '';
};

// 戦闘準備中・戦闘中（ラウンドの前）・ROUND N。
window.updateBattleRound = function (state) {
    const label = document.getElementById('battle-round');
    if (label) label.textContent = state.combat_phase === 'ready' ? '戦闘準備中' : state.round ? `ROUND ${state.round}` : '戦闘中';
};
