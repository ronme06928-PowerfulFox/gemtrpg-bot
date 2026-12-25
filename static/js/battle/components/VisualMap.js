/**
 * VisualMap Component
 *
 * マップ描画コンポーネント。
 * Store を購読し、状態変更時に盤面を描き直します。
 */

import { boardPresentationCoordinator } from '../core/BoardPresentationCoordinator.js';
import { renderBoard } from '../board/board.js';

class VisualMap {
    constructor() {
        this._unsubscribe = null;
        this._resizeObserver = null;
        this._initialized = false;
        this._lastRenderTime = 0;
        this._renderDebounceMs = 16; // ~60fps
        this._pendingRenderTimer = null;
    }

    /**
     * コンポーネントを初期化
     */
    initialize() {
        // 盤面の大きさが変わったら（隠れていた盤面が出た時も）、陣形を計算し直す。
        // 戦闘画面はルームに入るたびに差し替わるので、毎回いまの枠を見張る。
        this._resizeObserver?.disconnect();
        const viewport = document.getElementById('map-viewport');
        this._resizeObserver = viewport && new ResizeObserver(() => this._debouncedRender());
        this._resizeObserver?.observe(viewport);

        if (this._initialized) {
            return true;
        }

        // 演出中に固定される盤面用スナップショットを購読する。
        this._unsubscribe = boardPresentationCoordinator.subscribe((state) => {
            this._onStateChange(state);
        });

        this._initialized = true;
        console.log('✅ VisualMap Component: Initialized');
        return true;
    }

    /**
     * BattleStore 状態変更時のハンドラ
     * @param {Object} state - BattleStore の状態
     */
    _onStateChange(state) {
        this._debouncedRender();
    }

    /**
     * デバウンス付きレンダリング
     */
    _debouncedRender() {
        const now = Date.now();
        const elapsed = now - this._lastRenderTime;
        if (elapsed < this._renderDebounceMs) {
            if (this._pendingRenderTimer) {
                clearTimeout(this._pendingRenderTimer);
            }
            const delay = Math.max(0, this._renderDebounceMs - elapsed);
            this._pendingRenderTimer = setTimeout(() => {
                this._pendingRenderTimer = null;
                this._lastRenderTime = Date.now();
                this.render();
            }, delay);
            return;
        }
        if (this._pendingRenderTimer) {
            clearTimeout(this._pendingRenderTimer);
            this._pendingRenderTimer = null;
        }
        this._lastRenderTime = now;
        this.render();
    }

    /**
     * マップを描画
     */
    render() {
        try {
            renderBoard();
        } catch (e) {
            console.error('VisualMap: Error rendering', e);
        }
    }
}

// シングルトンインスタンス
export const visualMap = new VisualMap();

// 後方互換性のためグローバルにも公開
if (typeof window !== 'undefined') {
    window.VisualMapComponent = visualMap;
}
