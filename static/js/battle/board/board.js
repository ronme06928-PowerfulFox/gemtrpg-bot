/**
 * 盤面の駒の生成・配置・更新。
 */

import { store } from '../core/BattleStore.js';
import { boardPresentationCoordinator } from '../core/BoardPresentationCoordinator.js';
import { announce, enterPiece, leavePiece } from './arrivals.js';
import { bindBackdrop, drawBackdrop } from './backdrop.js';
import { boardState, legacyState, sideOf } from './board_state.js';
import { bindCamera, currentView, fitView, FOCUS_INFO, lookAt, lookBack, project } from './camera.js';
import { detailId, openDetail, renderDetail, setupDetail, toggleStates } from './detail.js';
import { floatText } from './float_text.js';
import { formation } from './formation.js';
import { handSpace, renderHand, setupHand } from './hand.js';
import { createPiece, normalizeStateName, pieceAt, pieceView, placePiece, updatePiece } from './piece.js';
import { bindPrep, canPrepare, renderPrep } from './prep.js';
import { bindOverlay, drawOverlay } from './overlay.js';
import { renderSlots } from './slots.js';

// 盤面に出さない項目。続けて届く state_updated で反映する。
const INTERNAL_STATS = ['hidden_skills', 'gmOnly', 'color', 'image', 'imageOriginal', 'owner', 'commands', 'params'];

let placed = []; // 盤面にいる駒と、陣形の場所

const pieceLayer = () => document.getElementById('map-token-layer');

function draw(el, char, state) {
    updatePiece(el, pieceView(char, sideOf(char), !!window.HiddenPassiveFx?.newThisRound(char, state)));
}

// 駒を置ける範囲。手札に重なる下端を除く。
function field(viewport) {
    return { width: viewport.clientWidth, height: viewport.clientHeight - handSpace() };
}

// 視点が動く範囲。キャラ詳細の間は手札をたたむので、下端まで使う。
const sight = viewport => (viewport.classList.contains('is-detailed')
    ? { width: viewport.clientWidth, height: viewport.clientHeight } : field(viewport));

// 人物の場所と、絵が立て札か。
function spotOf(id) {
    const [el, spot] = placed.find(([piece]) => piece.dataset.id === String(id)) || [];
    return spot && { ...spot, framed: el.querySelector('.piece-portrait').dataset.kind !== 'cutout' };
}

// 視点に合わせて、背景と駒を置き直す。
function arrange() {
    const { s, x, y } = currentView();
    document.getElementById('game-map').style.transform = `translate(${x}px, ${y}px)`;
    document.getElementById('map-backdrop').style.transform = `scale(${s})`;
    document.getElementById('map-viewport').classList.toggle('is-zoomed', s > 1);
    for (const [el, spot] of placed) placePiece(el, project(spot, s));
}

// 陣営と番号ごとの場所。倒れた人の枠も数えて、戦闘中に陣形の形を変えない。
function lineup(state, { width, height }) {
    const count = { ally: 0, enemy: 0, ...state.post_counts };
    for (const char of state.characters) {
        if (window.isPlacedCharacter(char)) count[sideOf(char)] = Math.max(count[sideOf(char)], char.post + 1);
    }
    // ボスの枠。戦闘中はボスが倒れても残す。
    const boss = !!state.boss_id && (!!state.post_counts
        || state.characters.some(char => char.id === state.boss_id && window.isPlacedCharacter(char)));
    if (boss) count.enemy = Math.max(count.enemy, 1);
    if (!width || !height) return []; // 隠れている間。表示された時に描き直す
    return formation({ allies: count.ally, enemies: count.enemy, width, height, boss });
}

export function renderBoard() {
    const layer = pieceLayer(), state = boardState();
    if (!layer || !Array.isArray(state?.characters)) return;
    window.updateBattleRound(state);
    renderHand(state); // 段の高さで、駒を置ける範囲が決まる

    const viewport = document.getElementById('map-viewport');
    const places = lineup(state, field(viewport));
    const spots = new Map(places.map(place => [`${place.side}${place.post}`, place]));
    fitView(sight(viewport));
    drawBackdrop({ width: viewport.clientWidth, height: viewport.clientHeight, places, image: state.battle_map_data?.background_image });
    placed = [];
    const pieces = new Map([...layer.querySelectorAll('.map-token[data-id]')].map(el => [el.dataset.id, el]));
    // 解決の再生は、出入りを自分で見せる。準備中・ルームを開いた時・隠れている間は動かさない。
    const lively = !!state.post_counts && pieces.size > 0 && spots.size > 0 && !boardPresentationCoordinator.frozen && !viewport.classList.contains('is-dueling');
    const arrived = [];
    for (const char of state.characters) {
        const spot = window.isPlacedCharacter(char) && char.hp > 0 && spots.get(`${sideOf(char)}${char.post}`);
        if (!spot) continue;
        const id = String(char.id);
        let el = pieces.get(id);
        if (!el) {
            el = createPiece(id);
            bindPrep(el, id);
            layer.appendChild(el);
            if (lively) arrived.push([el, { summoned: !!char.is_summoned, side: spot.side }]);
        }
        pieces.delete(id);
        placed.push([el, spot]);
        draw(el, char, state);
    }
    pieces.forEach(el => (lively ? leavePiece(el) : el.remove()));
    arrange();
    arrived.forEach(([el, how]) => enterPiece(el, how));
    if (lively) announce(arrived.length, pieces.size);
    renderPrep(state);

    renderSlots(state);
    renderDetail(state, spotOf(detailId()) ?? null);
    drawOverlay(state); // 速度の位置を使うので最後に描く
}

const LANE = { width: 1280, height: 640, hand: 160 }; // 対決の長さを決める盤面の大きさ。端末によらず同じにする

/** 対決の舞台に使う、盤面の人物と場所。lanes は決まった大きさの盤面に並べた時の場所。 */
export function castOf() {
    const viewport = document.getElementById('map-viewport'), state = boardState();
    const { clientWidth: width, clientHeight: height } = viewport;
    const lanes = lineup(state, { width: LANE.width, height: LANE.height - LANE.hand });
    const people = placed.map(([el, spot]) => {
        const char = state.characters.find(row => String(row.id) === el.dataset.id);
        return { el, spot, lane: lanes.find(({ side, post }) => side === spot.side && post === spot.post),
            id: char.id, name: String(char.name || ''), side: spot.side, max: Number(char.maxHp) || 1, hp: Number(char.hp), boss: !!spot.boss };
    });
    return { viewport, width, height, people, lane: LANE, places: placed.map(([, spot]) => spot) };
}

// 駒を押すとキャラ詳細を開く。寄っている人物の足元は、状態の一覧の開け閉め。
function press(event) {
    if (event.target.closest('.slot-badge') || !event.target.closest('.map-token')) return;
    const piece = pieceAt(event.clientX, event.clientY);
    if (!piece) return;
    if (piece.dataset.id === detailId() && event.target.closest('.piece-info')) toggleStates();
    else openDetail(piece.dataset.id);
}

function bindDetail(viewport) {
    const layer = pieceLayer(), preparing = () => canPrepare(boardState(), !!window.PracticeRoom?.active);
    layer.addEventListener('click', event => { if (!preparing()) press(event); });
    layer.addEventListener('dblclick', event => { if (preparing()) press(event); });
    layer.addEventListener('contextmenu', event => {
        const badge = event.target.closest('.slot-badge'), piece = badge ? badge.closest('.map-token') : pieceAt(event.clientX, event.clientY);
        if (!piece) return;
        event.preventDefault();
        openDetail(piece.dataset.id, badge?.dataset.slotId);
    });
    layer.addEventListener('piece-drawn', ({ target }) => { // 絵が届いて、立て札かどうかが決まった
        const { id } = target.closest('.map-token').dataset;
        if (id === detailId()) renderDetail(undefined, spotOf(id));
    });
    setupDetail({ spotOf, look: (spot, side, at) => lookAt(spot, sight(viewport), side, at), leave: lookBack });
}

/** ルームに入るたびに差し替わる盤面へ、視点と触れた時の操作を付ける。 */
export function setupBoard() {
    const viewport = document.getElementById('map-viewport');
    if (!viewport) return;
    bindCamera(viewport, () => sight(viewport), () => { arrange(); drawOverlay(); });
    viewport.style.setProperty('--focus-info', FOCUS_INFO);
    bindOverlay(viewport);
    bindBackdrop();
    bindDetail(viewport);
    setupHand();
}

function setStat(char, stat, value) {
    if (stat === 'HP') char.hp = value;
    else if (stat === 'MP') char.mp = value;
    else {
        const name = normalizeStateName(stat);
        char.states = (char.states || []).filter(state => normalizeStateName(state?.name) !== name);
        if (!(Number(value) <= 0)) char.states.push({ name, value });
    }
}

// char_stat_updated。人物1人の数値だけが変わった時に、その駒だけを直す。
export function applyStat({ char_id, stat, new_value, old_value } = {}) {
    if (!char_id || INTERNAL_STATS.includes(stat)) return;
    const id = String(char_id);
    const copies = new Set([store.state, legacyState()].flatMap(
        state => (state?.characters || []).filter(char => String(char.id) === id)));
    copies.forEach(char => setStat(char, stat, new_value));

    const el = [...(pieceLayer()?.querySelectorAll('.map-token') || [])].find(row => row.dataset.id === id);
    if (!el) return;
    // 固定中は、解決の再生より先に結果を見せない。
    if (boardPresentationCoordinator.frozen) return boardPresentationCoordinator.hold();
    const state = boardState();
    const char = state?.characters?.find(row => String(row.id) === id);
    if (char) draw(el, char, state);
    renderDetail();
    if (old_value !== undefined && old_value !== new_value) floatText(el, new_value - old_value, stat, state?.phase);
}

window.setupBoard = setupBoard;
window.renderVisualMap = renderBoard;
window.updateCharacterTokenVisuals = applyStat;
