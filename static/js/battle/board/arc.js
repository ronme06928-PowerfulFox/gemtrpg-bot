/** 矢印の形。向きによらず上に凸の弧を返す。 */

// 頂点の上限（盤面の上端から）。48pxの天幕の下に、線の太さと矢じりの余裕を足した高さ。
export const CEILING = 56;

const peak = (a, c, b) => {
    let y = Infinity;
    for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        y = Math.min(y, (1 - t) ** 3 * a + 3 * t * (1 - t) * c + t ** 3 * b);
    }
    return y;
};

/** 速度の円の中心どうしを結ぶ。radius は円の半径、onSlot が false なら終点をそのまま使う（ドラッグ中）。 */
export function arc([x, y], [u, v], radius, onSlot = true) {
    const dir = Math.sign(u - x) || 1, wide = Math.abs(u - x);
    const inset = dir * Math.min(radius * .35, wide * .25);
    const sx = x + inset, sy = y - radius * .92;
    const ex = u - inset, ey = onSlot ? v - radius * .95 : v;
    const high = Math.min(sy, ey);
    const apex = Math.max(Math.min(CEILING, high - 8), high - 26 - wide * .09);
    // 両端の高さが違っても、曲線の一番高い所が頂点に来る制御点を探す。
    let low = high - 400, cy = high;
    for (let i = 0; i < 12; i++) {
        const mid = (low + cy) / 2;
        if (peak(sy, mid, ey) > apex) cy = mid;
        else low = mid;
    }
    const ax = sx + (ex - sx) * .22, bx = sx + (ex - sx) * .78;
    return { sx, sy, ex, ey, cy, ax, bx, d: `M${sx} ${sy}C${ax} ${cy} ${bx} ${cy} ${ex} ${ey}` };
}
