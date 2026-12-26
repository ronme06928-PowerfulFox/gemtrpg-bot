/**
 * Battle System Entry Point
 *
 * Phase 1: ユーティリティモジュールの読み込み
 * Phase 2: コアモジュール（Store, Socket）の初期化
 */

// --- Phase 1: Utility Modules ---
import './utils/SkillUtils.js';

// --- Phase 2: Core Modules ---
import { store } from './core/BattleStore.js';
import { eventBus } from './core/EventBus.js';
import { socketClient } from './core/SocketClient.js';
import { boardPresentationCoordinator } from './core/BoardPresentationCoordinator.js';

// --- Phase 3: UI Components ---
import { initializeOpening } from './board/opening.js';
import { initializeResolveStart } from './board/resolve_start.js';
import { actionDock } from './components/ActionDock.js';
import { visualMap } from './components/VisualMap.js';
import { replayBar } from './duel/bar.js';
import { openFilm } from './duel/film.js';
import { ResolveFlow } from './duel/flow.js';
import './prep/screen.js';

/**
 * DOM準備後に盤面の購読を開始する。Socketはログイン後に生成されるため待たない。
 */
function initializeBattleSystem() {
    console.log('🚀 Battle System: Initializing...');

    const initializeComponents = () => {
        // Socketが既にあれば登録する。未生成ならmain.jsの登録・接続処理が担う。
        socketClient.initialize();
        if (window.battleState) {
            store.initialize(window.battleState);
        }
        // Socketの有無にかかわらず購読し、遅延ログイン後の状態更新を受け取る。
        boardPresentationCoordinator.initialize();
        initializeOpening();
        initializeResolveStart();
        const visualMapInit = visualMap.initialize();
        console.log(`VisualMap initialized: ${visualMapInit}`);

        const actionDockInit = actionDock.initialize();
        console.log(`ActionDock initialized: ${actionDockInit}`);
        const flow = new ResolveFlow({ store, socket: socketClient, events: eventBus, board: boardPresentationCoordinator,
            film: openFilm, bar: replayBar,
            user: () => ({ userId: window.currentUserId, isGm: window.currentUserAttribute === 'GM' }),
            ready: () => !!document.getElementById('map-viewport') });
        flow.initialize();
        window.ResolveFlow = flow;
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeComponents, { once: true });
    } else {
        initializeComponents();
    }
}

// モジュール読み込み完了ログ
console.log('✅ Battle System Phase 1: Modules Loaded');

// Phase 2 初期化開始
initializeBattleSystem();
