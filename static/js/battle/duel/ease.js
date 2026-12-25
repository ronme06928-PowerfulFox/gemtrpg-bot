/** 動きの基本。時計・乱数・画面を読まない。 */

export const sat = v => Math.min(1, Math.max(0, v));
export const smooth = v => sat(v) ** 2 * (3 - 2 * sat(v));
export const mix = (a, b, v) => a + (b - a) * v;
export const blend = (a, b, v) => a.map((n, i) => mix(n, b[i], v));
