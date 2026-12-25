// 計画73 段階2の陣形。端末内の表示座標だけを返し、共有の x/y には使わない。
const SLOT = 44, TOP = 84, FOOT = 26, BODY = .84
const info = { w:112, h:46 }
const PIPS = 76

// 速度・情報・立ち絵・顔の矩形。どの陣形でも速度は頭のすぐ上、情報は足元。
export function parts({ x, y, w, portrait: p, info }) {
  const cx = x + w/2, top = y + SLOT
  const iw = info.w || w
  return {
    slots: { x: cx - (info.boss ? 80 : PIPS/2), y, w: info.boss ? 160 : PIPS, h: SLOT },
    info: { x: cx - iw/2, y: top + p, w: iw, h: info.h },
    portrait: { x, y: top, w, h: p },
    face: { x: cx - .28*p, y: top, w: .56*p, h: .42*p },
    body: { x: cx - BODY*p/2, y: top, w: BODY*p, h: p }
  }
}

// 第30回。中央の通路を空け、比較欄の下から手札までを使う。
function encounter(allies, enemies, width, height, boss) {
  const places = []
  const feet = height - 76
  const small = Math.floor(Math.min(150, height*.22, width*.105))
  function stand(side, index, cx, ground, portrait, row, stats = info) {
    const w = Math.max(stats.w, Math.ceil(portrait*.85))
    places.push({ side,index,row,depth:row,scale:portrait/small,portrait,info:stats,
      x:Math.round(cx-w/2), y:Math.round(ground-portrait-SLOT), w,h:SLOT+portrait+stats.h })
  }
  for (let i=0; i<allies; i++) {
    const back = i%2
    const x = width*(boss ? .413 : .37) - i*Math.max(100,width*(boss ? .107 : .096))
    stand('ally',i,x,feet - (back ? small*.95 : 0) - (i<2 ? 0 : small*.23),
      Math.floor(small*(back ? .85 : 1)),back)
  }
  if (boss) {
    const big = Math.floor(Math.min(small*1.95,feet-TOP-SLOT-12))
    stand('enemy',0,width*(enemies>1 ? .73 : .76),feet-12,big,0,{...info,w:190,boss:true})
    for (let i=1; i<enemies; i++) {
      stand('enemy',i,width*(i===1 ? .558 : .914),feet-(i===1 ? 0 : small*.98),
        Math.floor(small*.86),i===1 ? 0 : 1)
    }
  } else {
    const cols = Math.ceil(enemies/2), pitch = width*.55/cols
    const h = Math.floor(Math.min(small,(feet-TOP)/2-SLOT-info.h/2-6))
    for (let i=0; i<enemies; i++) {
      const row = Math.floor(i/cols)
      stand('enemy',i,width*.44 + (i%cols+.5)*pitch,feet-row*(h+SLOT+info.h+10),h,row,
        {...info,w:Math.min(info.w,Math.floor(pitch-5))})
    }
  }
  return { unit:{width:info.w,portrait:small,slot:SLOT,info},places }
}

export function formation({ allies, enemies, width, height, boss = false }) {
  if (boss || enemies > 6) return encounter(allies,enemies,width,height,boss)
  const spots = c => {
    if (c <= 3) return [{ x: 0, r: 0 }, { x: .5, r: 1 }, { x: 1, r: 0 }].slice(0, c)
    return [{ x: 0, r: 0 }, { x: 1, r: 0 }, { x: .5, r: 1 }, { x: 1.5, r: 1 }, { x: 0, r: 2 }, { x: 1, r: 2 }].slice(0, c)
  }
  const size = [1, .92, .85], n = Math.max(allies, enemies), list = spots(n)
  const last = Math.max(...list.map(s => s.x)), rows = Math.max(...list.map(s => s.r))
  let p = Math.floor(Math.min(n <= 3 ? 150 : n === 4 ? 124 : 112, height*(n <= 3 ? .29 : .25))), pitch, w, lift
  for (; p > 0; p--) {
    w = Math.max(info.w, Math.ceil(p*BODY))
    // 小画面では、斜めに隣り合う速度と足元の幅も確保する。
    pitch = Math.max(BODY*p + info.w + 8, PIPS + info.w + 6)
    // 同じ縦の並び（1列目と3列目）だけは、足元の情報と速度のぶんを離す。
    lift = rows === 2 ? (p + SLOT + info.h + 14)/2 : p*(n <= 3 ? .42 : .5)
    if (p <= 60 || (last*pitch + w <= width/2 - 30 && TOP + SLOT + size[rows]*p + rows*lift + info.h + FOOT <= height)) break
  }
  // 余りは、1列目と3列目の間（16pxまで）と、中央に150pxを残した列の間（34pxまで）へ回す。
  if (rows === 2) lift += Math.min(8, Math.max(0, height - FOOT - info.h - rows*lift - size[rows]*p - SLOT - TOP)/2)
  if (n > 3) pitch += Math.min(34, Math.max(0, width - 2*(last*pitch + w) - 150)/(2*last))
  const rest = width - 2*(last*pitch + w), mid = Math.max(24, Math.min(rest*.42, width*.2)), feet = height - FOOT - info.h
  const put = (team, c) => spots(c).map((s, index) => {
    const q = Math.floor(p*size[s.r]), cx = width/2 + (team === 'ally' ? -1 : 1)*(mid/2 + w/2 + s.x*pitch), y = feet - s.r*lift
    return { side: team, index, row: s.r, depth: s.r, scale: size[s.r], portrait: q, info, w, h: SLOT + q + info.h, x: Math.round(cx - w/2), y: Math.round(y - q - SLOT) }
  })
  const places = [...put('ally', allies), ...put('enemy', enemies)]
  const shift = Math.max(0, Math.floor((Math.min(...places.map(q => q.y)) - TOP)*.5))
  for (const q of places) q.y -= shift
  return { unit: { width: w, portrait: p, slot: SLOT, info }, places }
}
