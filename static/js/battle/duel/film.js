/** 1ラウンドの解決を、記録から時間割にして盤面に映す。段の順番と時計は flow.js が決める。 */

import { castOf, renderBoard } from '../board/board.js';
import { skillName } from '../core/declare_rules.js';
import { createPainter } from './draw.js';
import { sat, smooth } from './ease.js';
import { frameAt } from './frame.js';
import { openGems } from './gem.js';
import { castRow } from './script.js';
import { soundsOf } from './sounds.js';
import { openStage, screenOf, seatOf } from './stage.js';
import { buildTimeline, fellAt } from './timeline.js';

const ENTER = 7, LEAVE = 30; // 宣言の視点から演出のカメラへ移るコマ数と、戻るコマ数

const calm = () => window.Fx?.getLevel?.() === 'light';

/** steps は段（{ index, row, order }）、opening は人物ごとのラウンドの始めのHP。 */
export function openFilm(steps, opening, state) {
    renderBoard(); // 倒れた人も、ラウンドの始めの姿で盤面に出す
    const cast = castOf();
    const people = cast.people.map(p => ({ ...p, hp: opening[p.id] ?? p.hp }));
    const charOf = id => state.characters.find(char => char.id === id);
    const rows = steps.map(step => castRow(step, people, state, {
        nameOf: (id, skill) => skillName(charOf(id), skill), skillOf: id => window.allSkillData?.[id] }));
    const lane = screenOf(cast.lane), screen = screenOf(cast);
    const time = buildTimeline(rows, people, people.map(p => seatOf(p.spot, screen)), people.map(p => seatOf(p.lane, lane)),
        cast.width / 2 / screen.pixel);
    const [first] = time.matches; // 宝石の加護だけのラウンドには、舞台を出さない
    const stage = first && openStage({ ...cast, people }, key => fellAt(time, key));
    const paint = first && createPainter(stage.canvas, people, screen, stage.picture);
    const gems = openGems(cast.viewport, time.gems, id => {
        const { name = '', image } = charOf(id) ?? {};
        return { name, image, side: people.find(p => p.id === id)?.side ?? 'ally' };
    });
    return {
        ranges: time.ranges,
        reform: time.reform,
        cues: soundsOf(time),
        stale: () => cast.viewport.clientWidth !== cast.width || cast.viewport.clientHeight !== cast.height,
        draw(f) {
            gems.draw(f);
            if (!first) return;
            const s = frameAt(time, Math.max(f, first.from), { calm: calm() });
            stage.draw(s, smooth((f - first.from) / ENTER) * (1 - smooth(sat((f - time.end + LEAVE) / LEAVE))));
            paint(s, time.matches);
        },
        // 今の状態で描き直してから駒を戻し、倒れた人が一瞬見えるのを防ぐ。
        close(at) {
            gems.close();
            renderBoard();
            stage?.close(at);
        },
    };
}
