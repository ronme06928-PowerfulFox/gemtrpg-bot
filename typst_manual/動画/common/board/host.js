/**
 * 動画の中で動かす、アプリ本番の盤面（iframe の中身）。
 * 記録した1ラウンドを入れ、渡されたコマの絵を描くだけ。通信・進行役・音・時計は使わない。
 */

import { renderBoard, setupBoard } from '../../../../static/js/battle/board/board.js';
import { boardPresentationCoordinator as board } from '../../../../static/js/battle/core/BoardPresentationCoordinator.js';
import { store } from '../../../../static/js/battle/core/BattleStore.js';
import { openFilm } from '../../../../static/js/battle/duel/film.js';
import { facesOf, openingHp, playlist } from '../../../../static/js/battle/duel/record.js';

const { before, after, skills } = window.ROUND;
const FONTS = ['900 20px Cinzel', '20px "Zen Antique"'];

const frame = () => new Promise(done => requestAnimationFrame(done));
const loaded = img => (img.complete ? img.decode() : new Promise((done, fail) => Object.assign(img, { onload: done, onerror: fail })));

/** 立ち絵の切り抜き・背景・字体は後から届く。全部そろうまで待つ。 */
async function settle() {
    await Promise.all(FONTS.map(font => document.fonts.load(font, '基本の一太刀 ROUND 0123456789')));
    const missing = () => [...document.querySelectorAll('.map-token .piece-portrait')].some(el => !el.querySelector('img, .piece-initial'));
    while (missing()) await frame();
    await Promise.all([...document.querySelectorAll('.map-token img')].map(loaded));
    await loaded(Object.assign(new Image(), { src: window.RUIN }));
    await frame();
    await frame();
}

let film = null;

/** 解決の始まりの姿で盤面を固定し、1ラウンドの映像を用意する。 */
function openDuel() {
    const steps = playlist(after.resolveTrace), opening = openingHp(steps);
    board.freeze('resolve-flow');
    board.rewind(opening, facesOf(steps));
    film = openFilm(steps, opening, store.state);
}

async function open() {
    window.allSkillData = skills;
    store.initialize({ ...before, resolvePresentation: null });
    board.initialize();
    setupBoard();
    renderBoard();
    await settle();
    openDuel();
    // 開いた直後は、駒の絵が仮の細かさで残ることがある。一度動かして描き直させる。
    for (const f of [100, 0]) {
        film.draw(f);
        await frame();
        await frame();
    }
}

window.Board = {
    ready: open(),
    /** ラウンドの最後のコマ。 */
    get end() { return Math.max(...[...film.ranges.values()].map(([, end]) => end)); },
    /** 鳴らす音。{ name, at（コマ）, gain, pan, take } の並び。 */
    get cues() { return [...film.cues.values()].flat(); },
    draw(f) { film.draw(f); },
};
