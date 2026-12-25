/** 盤面に描く状態と、人物の陣営。 */

import { store } from '../core/BattleStore.js';
import { boardPresentationCoordinator } from '../core/BoardPresentationCoordinator.js';

const count = state => (Array.isArray(state?.characters) ? state.characters.length : -1);

export const legacyState = () => (typeof battleState !== 'undefined' && battleState) ? battleState : null;

/**
 * 演出中に固定された表示用の状態があれば、それを使う。固定していない時（表示用と最新が同じ物）は、
 * 0人（完全リセットの後など）でも最新を使い、古い battleState に戻らない。
 */
export function pickState(shown, live, legacy) {
    if (count(shown) > 0) return shown;
    if (shown && shown === live && count(live) >= 0) return live;
    if (count(live) > 0) return live;
    return legacy || shown || live;
}

export const boardState = () => pickState(boardPresentationCoordinator.state, store.state, legacyState());

export const sideOf = char => (char.type === 'enemy' ? 'enemy' : 'ally');
