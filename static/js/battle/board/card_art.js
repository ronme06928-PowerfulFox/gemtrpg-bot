/** 札の紋章。防御は盾、回避は月、魔法は炎、補助は葉、物理は剣（打撃は双剣）。 */

const blade = '<path d="M0 -47 7 -27 4 17 20 11 17 19 4 23 3 37 7 42 0 47 -7 42 -3 37 -4 23 -17 19 -20 11 -4 17 -7 -27Z"/><path d="M0 -41V18L4 -26Z" fill="#6289a5" stroke="none"/><path d="M0 12 5 19 0 25 -5 19Z" fill="#39c5ec"/>';
const emblems = {
    剣: ['#278dbc','<g transform="rotate(37)">' + blade + '</g>'],
    月: ['#825bc4','<path d="M19 -39A42 42 0 1 0 38 19A36 36 0 0 1 19 -39Z"/><path d="M18 -29 22 -13 37 -9 22 -4 18 13 14 -4 -2 -9 14 -13Z"/>'],
    双剣: ['#b75a38','<g transform="rotate(46)">' + blade + '</g><g transform="rotate(-46)">' + blade + '</g>'],
    盾: ['#3565b4','<path d="M0 -42Q17 -28 35 -30L31 9Q27 25 0 43Q-27 25 -31 9L-35 -30Q-17 -28 0 -42"/><path fill="#27446d" d="M0 -35 28 -24 24 7 0 35 -24 7 -28 -24Z"/><path d="M0 -30 6 -7 23 -4 6 2 0 28 -6 2 -23 -4 -6 -7Z"/>'],
    炎: ['#d74221','<path d="M-14 41C-48 26 -28 -9 -21 -17Q-23 -1 -13 1C4 -19 -11 -31 -7 -46Q13 -36 18 -4L28 -16Q47 28 13 41Q29 18 4 0Q4 14 -9 23Q-16 29 -14 41Z"/><path d="M3 15Q23 43 0 44Q-10 39 3 15Z"/>'],
    葉: ['#289e81','<path d="M-29 30Q-33 -12 6 -20Q29 -24 37 -39Q39 25 -17 28L24 -19Z"/><path d="M-27 10Q-46 -9 -29 -34Q-25 -25 -10 -18Z"/><path d="M22 5 26 20 40 24 26 28 22 42 18 28 4 24 18 20Z"/>'],
};
const KINDS = { 防御: '盾', 回避: '月', 魔法: '炎', 補助: '葉' };

export function cardArt(skill) {
    const [tint, glyph] = emblems[KINDS[skill?.['分類']] || (skill?.['属性'] === '打撃' ? '双剣' : '剣')];
    const rays = Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15})" d="M0 -39V-${i % 3 ? 45 : 90}"/>`).join('');
    return `<span class="card-art" style="--tint:${tint}"><svg viewBox="-80 -50 160 100" aria-hidden="true">`
        + `<g class="card-art-frame"><circle r="38"/><circle r="41"/>${rays}`
        + '<path d="M-78 -29V-47H-55L-78 -29M78 -29V-47H55L78 -29M-78 29V47H-55L-78 29M78 29V47H55L78 29"/></g>'
        + `<g class="card-art-glyph">${glyph}</g></svg></span>`;
}
