// A案の寸法と演出用の箱の正。CSS・DOM・配置の検査はこの同じ値を使う。
const wide = {
  width: 1180, arenaHeight: 420, cardHeight: 546,
  portraitHeight: 365, portraitWidth: 330, portraitInset: 34, portraitBottom: 26,
  plaqueWidth: 420, plaqueInset: 34, plaqueTop: 24, plaqueHeight: 61, plaqueFont: 27,
  gemSize: 112, gemNumber: 58, gemOffset: 32, gemTop: 6, nameSize: 21,
  powerNumberTop: 11, powerNumberHeight: 70,
  copyHeight: 160, copyLines: 5, minCopyHeight: 100,
  damage: { x: 436, y: 132, width: 132, height: 244 },
  band: { x: 24, y: 134, width: 230, height: 180 },
  stackSize: 32, stackGap: 4, stackBottom: 40, stackDamageGap: 8,
};
const narrow = {
  width: 660, arenaHeight: 374, cardHeight: 500,
  portraitHeight: 320, portraitWidth: 220, portraitInset: 6, portraitBottom: 26,
  plaqueWidth: 244, plaqueInset: 14, plaqueTop: 24, plaqueHeight: 55, plaqueFont: 21,
  gemSize: 96, gemNumber: 50, gemOffset: 4, gemTop: 6, nameSize: 17,
  powerNumberTop: 8, powerNumberHeight: 60,
  copyHeight: 145, copyLines: 4, minCopyHeight: 128,
  damage: { x: 210, y: 130, width: 110, height: 204 },
  band: { x: 10, y: 128, width: 170, height: 180 },
  stackSize: 26, stackGap: 4, stackBottom: 34, stackDamageGap: 8,
};
export function getLayout(width) {
  const layout = { 1180: wide, 660: narrow }[width];
  if (!layout) throw new Error(`未対応の舞台幅: ${width}`);
  return layout;
}
export function applyLayout(canvas, layout) {
  canvas.style.setProperty('--stack-width', `${layout.damage.x - layout.band.x - layout.stackDamageGap}px`);
  canvas.style.setProperty('--stack-inset', `${layout.band.x}px`);
  const unitless = new Set(['copyLines']);
  for (const [name, value] of Object.entries(layout)) {
    if (typeof value !== 'number' || name === 'width') continue;
    canvas.style.setProperty(`--${name.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}`, `${value}${unitless.has(name) ? '' : 'px'}`);
  }
  canvas.style.width = `${layout.width}px`;
}
export function sideBox(layout, box, side) {
  return { ...box, x: side === 'attacker' ? box.x : layout.width - box.x - box.width };
}
export function damageBase(layout, side) {
  const box = sideBox(layout, layout.damage, side);
  return { x: box.x + box.width / 2, y: box.y + box.height - 42 };
}

// 数字が昇ってよい高さ：数字の枠の上の端で字が切れる手前まで。
export function damageCeiling(layout, base, kind) {
  return base.y - layout.damage.y - (kind === 'dice' ? 46 : 30) / 2;
}

// 文章は設計寸法で残りを割り当て、足りなくても本文2行の欄（minCopyHeight）は残す。最後に舞台全体へ縮小率を一度だけ適用する。
export function fitStage(layout, availableWidth, viewportHeight) {
  const limit = Math.max(1, viewportHeight - 108);
  const room = Math.min(layout.copyHeight, limit - layout.cardHeight - 14);
  const copyHeight = Math.max(room, Math.min(layout.copyHeight, layout.minCopyHeight));
  const height = layout.cardHeight + (copyHeight ? 14 + copyHeight : 0);
  return { copyHeight, height, scale: Math.min(1, availableWidth / layout.width, limit / height) };
}

// 1180 / 660の組のうち、実際に出る札の文字（plaqueFont×縮小率）が大きい方（同じなら1180）。
export function pickStageLayout(availableWidth, viewportHeight) {
  const font = layout => layout.plaqueFont * fitStage(layout, availableWidth, viewportHeight).scale;
  return font(narrow) > font(wide) ? narrow : wide;
}

// 演出の座標はすべて未縮小の舞台座標。画面上の矩形を測って逆算しない。
// kindは数字の種類、攻撃ではmode（hit / draw）。攻撃のleft / topは命中の点。
export function stageFxPlacement(layout, name, side, kind) {
  const half = { x: side === 'attacker' ? 0 : layout.width / 2, y: 0, width: layout.width / 2, height: layout.arenaHeight };
  if (name === 'gem-blessing') return { anchor: 'arena', left: half.x, top: 0, width: half.width, height: half.height,
    target: { x: side === 'attacker' ? layout.portraitInset + layout.portraitWidth / 2
      : half.width - layout.portraitInset - layout.portraitWidth / 2,
    y: layout.arenaHeight - layout.portraitBottom - layout.portraitHeight * .45 } };
  if (name === 'power-roll') return { anchor: `power:${side}`, width: layout.gemSize * 0.8, height: layout.powerNumberHeight,
    left: layout.gemSize / 2, top: layout.powerNumberTop + layout.powerNumberHeight / 2 };
  if (name === 'resolve-damage') {
    const box = sideBox(layout, layout.damage, side), base = damageBase(layout, side);
    return { anchor: `damage:${side}`, left: base.x - box.x, top: base.y - box.y, width: box.width, height: box.height,
      ceiling: damageCeiling(layout, base, kind) };
  }
  if (name === 'effect-band') return { anchor: `band:${side}`, left: side === 'attacker' ? 0 : layout.band.width,
    top: layout.band.height, width: layout.band.width * 2, height: layout.band.height };
  if (name.startsWith('attack-') && kind !== 'draw') {
    // 受けた側の立ち絵の胸（上から45%）。地面へ広がる打撃だけ腰（70%）。
    const below = name === 'attack-strike' ? 0.3 : 0.55;
    const x = layout.portraitInset + layout.portraitWidth / 2;
    return { anchor: 'arena', left: side === 'attacker' ? x : layout.width - x,
      top: layout.arenaHeight - layout.portraitBottom - layout.portraitHeight * below,
      width: layout.portraitWidth * 1.5, height: layout.portraitHeight };
  }
  if (name === 'ko-shatter' || name === 'clash-shade') return { anchor: 'arena',
    left: half.x + half.width / 2, top: half.height / 2, width: half.width, height: half.height,
    classes: name === 'ko-shatter' ? `half-ko ${side}` : '' };
  return { anchor: 'arena', left: layout.width / 2, top: layout.arenaHeight * (name === 'impact-flash' ? 0.5 : 0.48),
    width: name === 'impact-flash' ? layout.width : half.width, height: layout.arenaHeight };
}
