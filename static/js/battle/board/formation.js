/**
 * 戦闘の陣形。並びの人数と盤面の大きさから、番号ごとの場所と大きさを返す。
 * 座標は端末の中だけで使い、保存も配信もしない。
 */

const TOP = 84;    // 上の空き
const FOOT = 26;   // 下の空き
export const SLOT = 44;   // 頭上の速度の段
const PIPS = 76;   // 速度の円2つの幅
export const BODY = .84;  // 立ち絵の体の幅（高さに対する割合）
export const INFO = { w: 112, h: 46 };
const BOSS = { grow: 1.95, info: 190, pips: 160 }; // ほかの前列に対する背の倍率と、広げた幅
const SMALL = [1, .92, .85]; // 奥の列ほど小さくする

const spot = (side, post, row, cx, y, portrait, w, infoWidth) => (
    { side, post, row, portrait, w, infoWidth, x: Math.round(cx - w / 2), y: Math.round(y) });

// 1〜3人は三角、4〜6人は千鳥の3列。x は中央からの列、r は奥への段。
function steps(count) {
    if (count <= 3) return [{ x: 0, r: 0 }, { x: .5, r: 1 }, { x: 1, r: 0 }].slice(0, count);
    return [{ x: 0, r: 0 }, { x: 1, r: 0 }, { x: .5, r: 1 }, { x: 1.5, r: 1 }, { x: 0, r: 2 }, { x: 1, r: 2 }].slice(0, count);
}

function staggered(allies, enemies, width, height) {
    const most = Math.max(allies, enemies), all = steps(most);
    const last = Math.max(...all.map(s => s.x)), rows = Math.max(...all.map(s => s.r));
    const wide = Math.min(most <= 3 ? 150 : most === 4 ? 124 : 112, height * (most <= 3 ? .29 : .25));
    const half = width / 2 - 30;
    // 狭い盤面では、速度の円の間を保ったまま足元の情報の幅を縮める。
    const infoWidth = Math.min(INFO.w, Math.floor((half - last * (PIPS + 6)) / (last + 1)));
    let p = Math.floor(wide), pitch, w, lift;
    for (; ; p--) {
        w = Math.max(infoWidth, Math.ceil(p * BODY));
        // 斜めに隣り合う人の、速度と足元の情報の幅も空ける。
        pitch = Math.max(BODY * p + infoWidth + 8, PIPS + infoWidth + 6);
        // 1列目と3列目は縦に重なるので、情報と速度の高さを空ける。
        // 2列までの時も、情報どうしは縦に離す。
        lift = rows === 2 ? (p + SLOT + INFO.h + 14) / 2 : Math.max(INFO.h + 2, p * (most <= 3 ? .42 : .5));
        const fits = last * pitch + w <= half
            && TOP + SLOT + SMALL[rows] * p + rows * lift + INFO.h + FOOT <= height;
        if (fits || p <= 60) break;
    }
    // 余りは、段の間（16pxまで）と列の間（34pxまで）へ回す。
    if (rows === 2) lift += Math.min(8, Math.max(0, height - FOOT - INFO.h - 2 * lift - SMALL[2] * p - SLOT - TOP) / 2);
    if (most > 3) pitch += Math.min(34, Math.max(0, width - 2 * (last * pitch + w) - 150) / (2 * last));

    const middle = Math.max(24, Math.min((width - 2 * (last * pitch + w)) * .42, width * .2));
    const feet = height - FOOT - INFO.h;
    const put = (side, count) => steps(count).map(({ x, r }, post) => {
        const portrait = Math.floor(p * SMALL[r]);
        const cx = width / 2 + (side === 'ally' ? -1 : 1) * (middle / 2 + w / 2 + x * pitch);
        return spot(side, post, r, cx, feet - r * lift - portrait - SLOT, portrait, w, infoWidth);
    });
    const places = [...put('ally', allies), ...put('enemy', enemies)];
    const up = Math.max(0, Math.floor((Math.min(...places.map(place => place.y)) - TOP) / 2));
    places.forEach(place => { place.y -= up; });
    return places;
}

// 獣王戦の並び。味方4人・ボスと護衛2体まで。
function encounter(allies, enemies, width, height) {
    const small = Math.min(150, height * .22, width * .105), feet = height - 76;
    const put = (side, post, row, cx, foot, size, info = INFO.w) => {
        const portrait = Math.floor(size), w = Math.max(info, Math.ceil(portrait * BODY));
        return spot(side, post, row, cx, foot - portrait - SLOT, portrait, w, info);
    };
    const party = Array.from({ length: allies }, (_, post) => {
        const back = post % 2, foot = feet - back * small * .95 - (post < 2 ? 0 : small * .23);
        return put('ally', post, back, width * .413 - post * Math.max(100, width * .107), foot, small * (back ? .85 : 1));
    });
    const tall = Math.min(small * BOSS.grow, feet - 12 - TOP - SLOT);
    return [...party,
        { ...put('enemy', 0, 0, width * (enemies > 1 ? .73 : .76), feet - 12, tall, BOSS.info), boss: true },
        put('enemy', 1, 0, width * .558, feet, small * .86),
        put('enemy', 2, 1, width * .914, feet - small * .98, small * .86),
    ].slice(0, allies + enemies);
}

// どちらかが7人以上なら、両陣営とも前後2列。列の幅は人数で分け合い、ボスには中央の2列分を渡す。
function ranked(allies, enemies, width, height, boss) {
    const middle = 44, edge = 8, feet = height - 76, wide = boss ? 2 : 0;
    const left = Math.ceil(allies / 2), right = Math.ceil((enemies - (boss ? 1 : 0)) / 2);
    const pitch = Math.min(170, (width - middle - 2 * edge) / (left + wide + right));
    const portrait = Math.floor(Math.min(150, height * .22, pitch / .86, (feet - TOP) / 2 - SLOT - INFO.h / 2 - 6));
    const infoWidth = Math.min(INFO.w, Math.floor(pitch - 5));
    const w = Math.max(infoWidth, Math.ceil(portrait * .85));
    const center = width / 2 + (left - wide - right) * pitch / 2;
    const put = (side, count, columns, skip = 0) => Array.from({ length: count }, (_, i) => {
        const row = Math.floor(i / columns);
        const cx = center + (side === 'ally' ? -1 : 1) * (middle / 2 + (skip + i % columns + .5) * pitch);
        return spot(side, i + (skip ? 1 : 0), row, cx, feet - row * (portrait + SLOT + INFO.h + 10) - portrait - SLOT, portrait, w, infoWidth);
    });
    const foes = put('enemy', enemies - (boss ? 1 : 0), right, wide);
    if (boss) {
        const tall = Math.floor(Math.min(portrait * BOSS.grow, feet - TOP - SLOT)), space = Math.floor(wide * pitch - 5);
        const info = Math.min(BOSS.info, space);
        foes.unshift({ ...spot('enemy', 0, 0, center + middle / 2 + pitch, feet - tall - SLOT, tall,
            Math.max(info, Math.ceil(tall * BODY)), info), boss: true });
    }
    return [...put('ally', allies, left), ...foes];
}

/** 並びの番号ごとの場所。x・y は速度の段の左上、w は立ち絵の枠の幅。boss なら敵の番号0を大きい枠にする。 */
export function formation({ allies, enemies, width, height, boss = false }) {
    if (!allies && !enemies) return [];
    if (boss && allies <= 4 && enemies <= 3 && width >= 960) return encounter(allies, enemies, width, height);
    return (boss || Math.max(allies, enemies) > 6 ? ranked : staggered)(allies, enemies, width, height, boss);
}

/** 1人分の、速度・立ち絵・足元の情報の範囲。 */
export function parts({ x, y, w, portrait, infoWidth, boss }) {
    const cx = x + w / 2, top = y + SLOT;
    const pips = Math.min(boss ? BOSS.pips : PIPS, infoWidth);
    return {
        slots: { x: cx - pips / 2, y, w: pips, h: SLOT },
        portrait: { x, y: top, w, h: portrait },
        body: { x: cx - BODY * portrait / 2, y: top, w: BODY * portrait, h: portrait },
        info: { x: cx - infoWidth / 2, y: top + portrait, w: infoWidth, h: INFO.h },
    };
}
