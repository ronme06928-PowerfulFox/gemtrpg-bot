/** 戦闘の外でHPなどが変わった時に、駒の上へ数字を浮かべる。 */

const IN_BATTLE = ['select', 'resolve_mass', 'resolve_single', 'round_end']; // この間は、対決の再生が見せる
const rising = new Map(); // 人物 → いま浮かんでいる数。続けて変わった時は上へずらす

export function floatText(piece, diff, stat, phase) {
    if (IN_BATTLE.includes(phase)) return;
    const viewport = document.getElementById('map-viewport'), id = piece.dataset.id, down = diff < 0;
    const amount = `${down ? '-' : '+'}${Math.abs(diff)}`, nth = rising.get(id) ?? 0;
    const tone = { HP: down ? 'damage' : 'heal', MP: down ? 'mp-cost' : 'mp-heal' }[stat];
    const box = piece.getBoundingClientRect(), base = viewport.getBoundingClientRect();
    rising.set(id, nth + 1);
    window.Fx.play('float-text', { text: tone ? amount : `${stat} ${amount}`, tone: tone ?? 'state-change' }, {
        host: viewport,
        left: box.left - base.left + box.width / 2,
        top: box.top - base.top + box.height / 2 - nth * 25,
        onDone: () => rising.set(id, rising.get(id) - 1),
    });
}
