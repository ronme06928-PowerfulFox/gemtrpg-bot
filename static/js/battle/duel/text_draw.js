/** 打ち合いと支援の文字の絵。数字・発動順の帯・足元の状態を描く。何をいつ出すかは text_plan.js が決める。 */

import { STATUS_CONFIG } from '../utils/Constants.js';
import { mix, sat, smooth } from './ease.js';
import { damagePosition } from './frame.js';
import { GOLD, PAPER, TEAMS } from './ink.js';
import { liftOf, pileOf } from './text_plan.js';

// 状態の色は static/images/ のアイコンと同じ。暗い帯の上で読めるよう、盤面の色より明るい。
const HUES = { 出血: '#f25450', 破裂: '#b9e61e', 亀裂: '#5f9dff', 戦慄: '#9bd8f5', 荊棘: '#3fc47a', 荊棘重絡: '#32a95c', 凝魔: '#b578e0', 蓄力: '#ff9238',
    '凝魔-血漿': '#ff4d6d', '蓄力-誘爆': '#b9e61e' };
const SOURCES = { fissure: '亀裂', thorns: '荊棘', rupture: '破裂' };
// 名前のある効果（用語図鑑のID）→ 絵と色に使う状態。
const TERMS = { 'W-01': '出血', 'W-03': '破裂', 'W-05': '亀裂', 'W-07': '戦慄', 'W-09': '荊棘', 'W-79': '凝魔', 'W-81': '蓄力' };
const UP = '#8ff6cb', DOWN = '#ff9686', BLUE = '#8fdcff', GREEN = '#7ff0b2', LOSS = '#ff7a5c';
const USE = '#8fc9ff', MATCH = '#ffd977', HIT = '#ffab5e';
const TIMINGS = { PRE_MATCH: ['使用時', USE], BEFORE_POWER_ROLL: ['威力ロール前', USE], WIN: ['マッチ勝利時', MATCH], CURB_SUCCESS: ['牽制成功時', MATCH],
    LOSE: ['マッチ敗北時', MATCH], END_MATCH: ['マッチ終了時', MATCH], UNOPPOSED: ['一方攻撃時', HIT], HIT: ['的中時', HIT], HIT_UNBROKEN: ['的中時', HIT],
    HIT_CONFIRMED: ['的中時', HIT], AFTER_DAMAGE_APPLY: ['ダメージ適用後', HIT], ON_DAMAGE: ['被弾時', HIT] };
const HURT = [['#fff8ea', '#ffc9a8', '#e2432b', '#ff8a60', '#ffe2c8'], '#2b0806'];
const SUM = [['#fffbe2', '#ffe08a', '#b8741f', '#ffd571', '#fff0b8'], '#2a1606'];
const SIZES = [56, 70, 92]; // ダメージの数字。最大HPに対する重さの3段階
const UI = '"Yu Gothic UI",Meiryo,sans-serif', MIN = '"Zen Antique","Yu Mincho",serif', NUM = 'Cinzel,Georgia,serif';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const tint = (hex, to, k) => `#${rgb(hex).map((n, i) => Math.round(mix(n, rgb(to)[i], k)).toString(16).padStart(2, '0')).join('')}`;
const metalOf = hue => [[tint(hue, '#ffffff', .88), tint(hue, '#ffffff', .4), tint(hue, '#000000', .28), hue, tint(hue, '#ffffff', .6)], tint(hue, '#04060c', .86)];
const pop = (age, big) => 1 + big * (1 - smooth(age / 7)) - .07 * Math.sin(Math.PI * sat((age - 6) / 8));

const icons = {};
const iconOf = name => {
    if (!icons[name] && STATUS_CONFIG[name]) {
        icons[name] = new Image();
        icons[name].src = `/static/images/${STATUS_CONFIG[name].icon}`;
    }
    return icons[name];
};

/** people は時間割と同じ並びの人物。 */
export function openText(ink, people) {
    const { c, paint, path, line, ellipse, bloom, diamond, star, gradient } = ink;
    Object.keys(STATUS_CONFIG).forEach(iconOf); // 初めて出る時に間に合うよう、先に読む

    function text(value, x, y, px, color, { font = UI, weight = 'bold', align = 'left', edge = '#060a14e6' } = {}) {
        c.font = `${weight} ${px}px ${font}`;
        c.textAlign = align;
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        c.strokeStyle = edge;
        c.lineWidth = Math.max(3, px / 6);
        c.strokeText(value, x, y);
        c.fillStyle = color;
        c.fillText(value, x, y);
    }
    const width = (value, px, font = UI, weight = 'bold') => {
        c.font = `${weight} ${px}px ${font}`;
        return c.measureText(value).width;
    };

    /** 金属の光沢を持つ数字。 */
    function metal(value, x, y, px, [colors, edge], { align = 'center', glow } = {}) {
        c.font = `900 ${px}px ${NUM}`;
        c.textAlign = align;
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        if (glow) {
            c.strokeStyle = `${glow}59`;
            c.lineWidth = px * .36;
            c.strokeText(value, x, y);
        }
        c.strokeStyle = edge;
        c.lineWidth = Math.max(5, px * .17);
        c.strokeText(value, x, y);
        const shine = c.createLinearGradient(0, y - px * .42, 0, y + px * .42);
        colors.forEach((color, i) => shine.addColorStop([.12, .4, .55, .66, .9][i], color));
        c.fillStyle = shine;
        c.fillText(value, x, y);
    }

    function icon(name, x, y, size) {
        const picture = iconOf(name);
        if (picture?.naturalWidth) c.drawImage(picture, x - size / 2, y - size / 2, size, size);
    }

    function shield(x, y, r, color = BLUE) {
        const points = [[0, -1], [.82, -.68], [.74, .22], [0, 1], [-.74, .22], [-.82, -.68]].map(([u, v]) => [x + u * r, y + v * r]);
        path(points, '#0b2a44', color, Math.max(1.6, r / 7));
        path([points[0], points[1], points[2], points[3]], `${color}aa`);
    }

    // 上向きはバフ、下向きはデバフ。色だけに頼らない。
    function arrow(x, y, r, up) {
        const k = up ? 1 : -1, hue = up ? UP : DOWN;
        path([[0, -1], [.9, 0], [.38, 0], [.38, .95], [-.38, .95], [-.38, 0], [-.9, 0]].map(([u, v]) => [x + u * r, y + k * v * r]), hue, '#060a14', 1.5);
    }

    /** 斜めの墨の帯。体の側が濃く、外へ消える。 */
    function band(x, y, w, h, d, hue) {
        const a = x - d * 12, b = x + d * (w + 46), lean = d * h * .22;
        path([[a + lean, y - h / 2], [b + lean, y - h / 2], [b - lean, y + h / 2], [a - lean, y + h / 2]], gradient(a, y, b, y, '#060a15f0', '#060a15d8', '#060a1500'));
        path([[a + lean, y - h / 2], [a + lean + d * 5, y - h / 2], [a - lean + d * 5, y + h / 2], [a - lean, y + h / 2]], hue);
        line(a - lean, y + h / 2, b - lean, y + h / 2, gradient(a, y, b, y, hue, `${hue}00`), 1.4);
    }

    /** 部品を並べる。d が正なら x から右へ、負なら x から左へ伸ばす。どちらでも左から右へ読む。 */
    function run(x, d, list, gap = 7) {
        const parts = list.filter(Boolean);
        const total = parts.reduce((sum, part) => sum + part.w + gap, -gap);
        let at = d > 0 ? x : x - total;
        return { total, draw() {
            for (const part of parts) {
                part.draw(at);
                at += part.w + gap;
            }
        } };
    }

    const word = (value, px, y, color = PAPER) => ({ w: width(value, px), draw: at => text(value, at, y, px, color) });

    // ---- ダメージ ----

    // 攻撃の形（斬・打・貫）を、数字の後ろに短く残す。
    function scar(form, x, y, px, d, age, hue) {
        const open = smooth(age / 5), fade = 1 - .62 * smooth((age - 10) / 22), r = px * 1.25;
        paint(fade * open, () => {
            c.translate(x, y);
            if (form === 'slash') {
                c.rotate(-.42 * d);
                path([[-r * 1.35 * open, 0], [-r * .2, -px * .3], [r * 1.35 * open, 0], [r * .1, px * .2]], `${hue}b8`);
                line(-r * 1.3 * open, 0, r * 1.3 * open, 0, '#ffe9d6', 1.6);
            } else if (form === 'strike') {
                path(Array.from({ length: 22 }, (_, i) => {
                    const a = i * Math.PI / 11, k = (i % 2 ? .52 : 1 + .22 * Math.sin(i * 2.7)) * r * .82 * open;
                    return [Math.cos(a) * k * 1.15, Math.sin(a) * k * .8];
                }), `${hue}a0`, '#ffd9bd99', 1.4);
            } else {
                path([[-r * 1.6 * open, 0], [0, -px * .24], [r * 1.6 * open, 0], [0, px * .24]], `${hue}b8`);
                for (const k of [-1, 1]) line(-r * 1.1 * open, k * px * .36, r * 1.1 * open, k * px * .36, '#ffe9d688', 1.4);
            }
        });
    }

    // 大きさは、最大HPに対する重さの3段階。
    const weightOf = ({ amount, beat }, s, side) => {
        const share = amount / (people[s.actors[side].key].max || 1), { defeat, strong } = s.match.play.beats[beat];
        return share >= .3 || defeat ? 2 : share >= .12 || strong ? 1 : 0;
    };

    function numbers(s) {
        const { f, actors, reach, marks, calm, play, match: { play: { words: { items } } } } = s;
        for (const mark of marks) {
            const { type, side, beat, age, alpha } = mark, d = side ? 1 : -1, at = damagePosition(actors[side], d, f - mark.hit, reach);
            const same = items.filter(row => row.beat === beat && row.side === side), main = same.find(row => row.type === 'hit');
            const weight = main ? weightOf(main, s, side) : 0, size = SIZES[weight], subs = same.filter(row => row.type === 'sub').length;
            at.y -= liftOf(s, side, at.y + size * .5 + (subs ? 2 + 35 * subs : 0));
            paint(alpha, () => {
                if (type === 'evade') dodge(at, d, age, side, calm);
                else if (type === 'heal') heal(at, mark, age, calm);
                else if (type === 'hit') hit(at, mark, s.match.play.beats[beat].art, weight, d, calm);
                else if (type === 'sub') sub(at.x - d * 34, at.y + size * .5 + 19 + 35 * mark.nth, mark, d, calm);
                else burst(actors[side], mark, calm);
            });
        }
        if (play.total) total(s);
    }

    function hit({ x, y }, { amount, absorbed, age }, art, weight, d, calm) {
        if (!amount && !absorbed) return;
        const px = SIZES[weight], k = calm ? 1 : pop(age, [.55, .75, 1.05][weight]);
        if (!amount) {
            // 全て防いだ時は、赤い数字を出さない。
            bloom(x, y, 96, 62, '#1d6fa866');
            shield(x - 34, y, 25 * k);
            metal(absorbed, x + 24, y, 50 * k, metalOf(BLUE));
            text('吸収', x, y + 41, 19, BLUE, { align: 'center' });
            return;
        }
        const shake = calm ? 0 : Math.sin(age * 2.6) * [0, 3, 7][weight] * (1 - sat(age / 16));
        bloom(x, y, px * 1.7, px * 1.15, '#1c0406d8');
        scar(art.form, x, y, px, d, age, art.magic ? '#7f5bff' : '#d3241c');
        if (weight === 2 && !calm) paint(1 - smooth(age / 16), () => {
            c.globalCompositeOperation = 'lighter';
            bloom(x, y, px * 2.3, px * 1.5, '#ff6a38aa');
            ellipse(x, y, px * (.6 + age * .075), px * (.42 + age * .052), null, '#ffd2a0', 2.4);
        });
        paint(1, () => {
            c.translate(x + shake, y);
            c.scale(k, k);
            metal(amount, 0, 0, px, HURT, { glow: weight === 2 ? '#ff4a24' : null });
        });
        if (absorbed) {
            shield(x - 38, y + px * .5 + 15, 11);
            text(`吸収 ${absorbed}`, x - 20, y + px * .5 + 15, 20, BLUE);
        }
    }

    // 亀裂・荊棘などの追加分。状態の絵と色で、どこから来たかを示す。
    function sub(x, y, { source, amount, absorbed, age }, d, calm) {
        const state = SOURCES[source], name = state ?? '追加', hue = HUES[state] ?? '#ffcf9c', value = amount || absorbed;
        const px = 35 * (calm ? 1 : pop(age, .4));
        const row = run(x - (calm ? 0 : d * 20 * (1 - smooth(age / 7))), d, [
            state && { w: 28, draw: at => icon(state, at + 14, y, 28) },
            word(name, 19, y + 1, tint(hue, '#ffffff', .55)),
            { w: width(value, 35, NUM, 900), draw: at => metal(value, at, y, px, metalOf(amount ? hue : BLUE), { align: 'left' }) },
            !amount && word('吸収', 15, y + 1, BLUE),
        ], 6);
        paint(smooth(age / 4), () => {
            bloom(x + d * row.total / 2, y, row.total * .75, 25, '#050811d8');
            row.draw();
        });
    }

    // 名前のある効果が起きた瞬間の光。名前と数字は帯に出す。
    function burst(target, { term, age }, calm) {
        if (calm || age >= 30) return;
        const hue = HUES[TERMS[term]] ?? GOLD, x = target.x, y = target.y - target.h * .5;
        paint(1 - smooth((age - 4) / 26), () => {
            c.globalCompositeOperation = 'lighter';
            bloom(x, y, target.h * .6, target.h * .6, `${hue}99`);
            for (const n of [0, 5]) if (age > n) ellipse(x, y, (age - n) * target.h * .021, (age - n) * target.h * .021, null, tint(hue, '#ffffff', .45), 3.5 - n * .3);
            for (let i = 0; i < 18; i++) {
                const a = i * 2.4, r = target.h * (.12 + (1 - (1 - age / 30) ** 3) * (.3 + i % 5 * .07));
                diamond(x + Math.cos(a) * r, y + Math.sin(a) * r + age * age * .035, 3 + i % 4, i % 3 ? hue : '#ffffff');
            }
        });
    }

    function heal({ x, y }, { amount }, age, calm) {
        bloom(x, y, 104, 70, '#04140ccc');
        if (!calm) for (let i = 0; i < 9; i++) {
            const t = (age - i * 3) / 34;
            if (t > 0 && t < 1) paint(Math.sin(Math.PI * t), () => star(x + Math.sin(i * 2.4) * 58, y + 34 - t * 86, 4 + i % 3 * 2, i % 2 ? GREEN : '#f2fff6'));
        }
        metal(`+${amount}`, x, y - 8 * smooth(age / 20), 58 * (calm ? 1 : pop(age, .4)), metalOf(GREEN));
    }

    function dodge({ x, y }, d, age, side, calm) {
        const slide = calm ? 0 : 60 * (1 - smooth(age / 9));
        paint(smooth(age / 5), () => {
            bloom(x + d * 26, y, 118, 44, '#050a14d8');
            for (const [n, w] of [[-1, 110], [1, 150]]) {
                line(x - d * 24, y + n * 30, x + d * w, y + n * 30, gradient(x - d * 24, y, x + d * w, y, `${TEAMS[side]}dd`, `${TEAMS[side]}00`), 2);
            }
            text('回避', x - d * (22 + slide), y, 46, tint(TEAMS[side], '#ffffff', .6), { font: MIN, weight: 400, align: d > 0 ? 'left' : 'right' });
        });
    }

    function total({ play: { total: { age, amount, absorbed } }, window, calm }) {
        paint(smooth(age / 6) * window, () => {
            bloom(600, 330, 168, 74, '#040914f0');
            for (const k of [-1, 1]) {
                line(480, 330 + k * 38, 720, 330 + k * 38, gradient(480, 0, 720, 0, `${GOLD}00`, GOLD, `${GOLD}00`), 1.6);
                star(600 + k * 104, 330, 6, GOLD);
            }
            text('合計', 600, 292, 19, GOLD, { font: MIN, weight: 400, align: 'center' });
            metal(amount || absorbed, 600, 333, 62 * (calm ? 1 : pop(age, .5)), SUM);
            if (absorbed) text(amount ? `吸収 ${absorbed}` : '全て吸収', 600, 382, 19, BLUE, { align: 'center' });
        });
    }

    // ---- 発動順の帯 ----

    /** 帯1つの部品と色。効果は「出血氾濫 13 ダメージ」、ほかは「的中時 出血 8 を付与」。 */
    function parts(chip, y, f, calm) {
        const steps = chip.steps.filter(step => step.at <= f), age = f - steps.at(-1).at, beat = calm ? 1 : pop(age, .5);
        const { type, name, term, gained = true, harmful } = chip, [timing, tone] = TIMINGS[chip.timing] ?? [];
        const sum = steps.reduce((n, step) => n + (step.amount ?? 0), 0);
        if (type === 'burst') {
            const state = TERMS[term], hue = HUES[state] ?? GOLD, value = sum || chip.absorbed;
            return { hue, list: [
                state && { w: 40, draw: at => icon(state, at + 20, y, 42 * beat) },
                { w: width(name, 27, MIN, 400), draw: at => text(name, at, y, 27, tint(hue, '#ffffff', .72), { font: MIN, weight: 400 }) },
                value && { w: width(value, 46, NUM, 900) + 10,
                    draw: at => metal(value, at + 5, y, 46 * beat, metalOf(sum ? hue : BLUE), { align: 'left', glow: sum ? hue : null }) },
                word(sum ? 'ダメージ' : value ? '吸収' : '発動', 16, y + 5),
            ] };
        }
        const hue = type === 'barrier' ? BLUE : type === 'buff' ? (harmful ? DOWN : UP) : HUES[name] ?? GOLD;
        const nod = calm ? 0 : (harmful ? -9 : 9) * (1 - smooth(age / 10));
        return { hue, list: [
            { w: 31, draw(at) {
                if (type === 'barrier') shield(at + 15, y, 15 * beat);
                else if (type === 'buff') arrow(at + 15, y + nod, 15, !harmful);
                else icon(name, at + 16, y, 32 * beat);
            } },
            timing && word(timing, 17, y + 2, tone),
            word(name, 23, y + 1, type === 'buff' ? tint(hue, '#ffffff', .6) : PAPER),
            sum > 0 && { w: width(sum, 34, NUM, 900), draw: at => metal(sum, at, y, 34 * beat, metalOf(hue), { align: 'left' }) },
            word(gained ? 'を付与' : 'を解除', 18, y + 2),
        ] };
    }

    function chips(s, side) {
        const { f, reach, calm } = s, { x, dir: d, rows } = pileOf(s, side);
        if (!rows.some(row => row.alpha > 0)) return;
        // 画面の端で切れる長さなら、体の側へ寄せる。頭を揃えるため、一番長い帯に合わせる。
        const long = Math.max(...rows.map(({ chip }) => run(0, d, parts(chip, 0, Infinity, true).list).total));
        const room = reach + 24 - long; // 盤面の幅は、置ける幅（reach）より少なくとも31広い
        const edge = Math.max(600 - room, Math.min(600 + room, x));
        for (const { chip, age, y, height, alpha } of rows) paint(alpha, () => {
            const { hue, list } = parts(chip, y, f, calm), slide = calm ? 0 : 34 * (1 - smooth(age / 8)), row = run(edge - d * slide, d, list);
            band(edge - d * slide, y, row.total, height, d, hue);
            row.draw();
            // 付いた瞬間に、帯の上を光が走る。
            if (!calm) paint(.75 * (1 - smooth(age / 11)), () => {
                c.globalCompositeOperation = 'lighter';
                bloom(edge + d * row.total * smooth(age / 11), y, 70, 22, hue);
            });
        });
    }

    /** 足元に、いま持っている状態を絵と数で並べる。変わった所だけ弾む。 */
    function feet({ f, desk, windows, calm, match }, side) {
        const d = side ? 1 : -1, tracks = match.play.words.tracks[side].filter(({ name }) => HUES[name] || name === 'FP');
        const gap = Math.min(60, 200 / Math.max(1, tracks.length - 1));
        tracks.forEach(({ name, rows }, n) => {
            const i = rows.findLastIndex(row => row.at <= f);
            if (i < 0) return;
            const { at, value } = rows[i], age = f - at, k = calm ? 1 : pop(age, .7);
            const x = 600 + d * (355 + gap * n), y = desk + 14;
            paint(windows[side] * (value ? 1 : 1 - smooth((age - 8) / 14)) * (i ? 1 : smooth(age / 5)), () => {
                bloom(x, y, 36, 27, '#020612e0');
                if (!calm && age < 20) paint(1 - age / 20, () => {
                    c.globalCompositeOperation = 'lighter';
                    ellipse(x - 6, y, 15 + age * 1.5, 15 + age * 1.5, null, HUES[name] ?? GOLD, 2.4);
                });
                if (name === 'FP') {
                    diamond(x - 8, y, 12 * k, '#6b4b16', GOLD, 14 * k);
                    text('FP', x - 8, y + 1, 11, PAPER, { align: 'center' });
                } else icon(name, x - 8, y - 1, 30 * k);
                if (value) text(value, x + 5, y + 9, 21, '#fffaf0', { font: NUM, weight: 900 });
            });
        });
    }

    /** 支援の段の、変わった値1つ。 */
    function note({ x, y, dir: d, tone, name, amount, value, gained, harmful, alpha, age }, calm) {
        const hue = tone === 'buff' ? (harmful ? DOWN : UP) : HUES[name] ?? ({ loss: LOSS, heal: GREEN, guard: BLUE }[tone] ?? (name === 'MP' ? '#8fc4ff' : GOLD));
        const px = 31 * (calm ? 1 : pop(age, .5)), number = tone === 'buff' ? amount : amount === null ? value : amount > 0 ? `+${amount}` : amount;
        const row = run(x, d, [
            { w: 28, draw(at) {
                if (tone === 'buff') arrow(at + 14, y, 13, !harmful);
                else if (tone === 'guard') shield(at + 14, y, 14);
                else if (HUES[name]) icon(name, at + 14, y, 28);
                else diamond(at + 14, y, 8, hue, PAPER, 10);
            } },
            word(name, 20, y + 1),
            number !== null && { w: width(number, 31, NUM, 900), draw: at => metal(number, at, y, px, metalOf(hue), { align: 'left' }) },
            tone === 'buff' && word(gained ? 'を付与' : 'を解除', 16, y + 2),
        ]);
        paint(alpha, () => {
            band(x, y, row.total, 33, d, hue);
            row.draw();
        });
    }

    return {
        numbers,
        /** 名前とHPの帯より手前に描く分。 */
        marks(s) {
            for (const side of [0, 1]) {
                feet(s, side);
                chips(s, side);
            }
        },
        notes: s => s.notes.forEach(row => note(row, s.calm)),
    };
}
