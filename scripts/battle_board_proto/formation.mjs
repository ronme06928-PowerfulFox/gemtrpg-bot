// 計画73 段階2の陣形。端末内の表示座標だけを返し、共有の x/y には使わない。
// tier は第8回の段差（人物の外枠を重ねない）、depth は第9回の奥行き（立ち絵だけを重ねる）。
export const GAP = 12
const SLOT = 38, TOP = 44, BOTTOM = 8, SIDE = 12
const FACE = .42, PIPS = 76, NEAR = .92, LIFT = .18
const SCALE = { tier: .88, depth: .8 }
// 前列の立ち絵の上限（盤面の高さに対する割合）。極小は拡大して見る前提の第12回の標準、大は第9回と同じ。
export const SIZES = { tiny: .2, small: .26, medium: .32, large: Infinity }
// 足元の情報。plain は第11回の枠のない情報、card は第10回の小さな札、band は第9回の人物の幅いっぱいの帯。
export const INFOS = { plain: { w: 112, h: 44 }, card: { w: 136, h: 52 }, band: { w: 0, h: 70 } }

function spots(n, style) {
  const front = n <= 3 ? n : Math.ceil(n/2)
  return Array.from({ length: n }, (_,i) => i < front ?
    { row: 0, pos: i, depth: style === 'depth' && n <= 3 && i % 2 ? .3 : 0 } :
    { row: 1, pos: i - front + .5, depth: 1 })
}

// 速度・情報・立ち絵・顔の矩形。どの陣形でも速度は頭のすぐ上、情報は足元。
export function parts({ x, y, w, portrait: p, info }) {
  const cx = x + w/2, top = y + SLOT
  const iw = info.w || w
  return {
    slots: { x: cx - (info.boss ? 80 : PIPS/2), y, w: info.boss ? 160 : PIPS, h: SLOT },
    info: { x: cx - iw/2, y: top + p, w: iw, h: info.h },
    portrait: { x, y: top, w, h: p },
    face: { x: cx - .28*p, y: top, w: .56*p, h: FACE*p },
    body: { x: cx - .36*p, y: top, w: .72*p, h: p }
  }
}

const apart = (a, b, gap) => a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y

// 情報と速度は互いに離れて盤面に収まり、他人の立ち絵（体）にかからない。顔は他人の情報・速度・手前の立ち絵に隠れない。
function clear(places, height) {
  const all = places.map(p => ({ p, r: parts(p) }))
  for (const { p, r } of all) {
    if (r.slots.y < TOP || r.info.y + r.info.h > height - BOTTOM) return false
    for (const o of all) {
      if (o.p === p) continue
      if (o.p.index > p.index && ![r.slots, r.info].every(a => apart(a, o.r.slots, GAP) && apart(a, o.r.info, GAP))) return false
      if (!apart(r.slots, o.r.body, 0) || !apart(r.info, o.r.body, 0)) return false
      if (!apart(r.face, o.r.slots, 0) || !apart(r.face, o.r.info, 0)) return false
      if (o.p.depth < p.depth && !apart(r.face, o.r.body, 0)) return false
    }
  }
  return true
}

// 第30回。中央の通路を空け、比較欄の下から手札までを使う。
function encounter(allies, enemies, width, height, boss) {
  const info = INFOS.plain, places = []
  const feet = height - 76
  const small = Math.floor(Math.min(150, height*.22, width*.105))
  function stand(side, index, cx, ground, portrait, row, stats = info) {
    const w = Math.max(stats.w, Math.ceil(portrait*.85))
    places.push({ side,index,row,depth:row,scale:portrait/small,portrait,info:stats,
      x:Math.round(cx-w/2), y:Math.round(ground-portrait-SLOT), w,h:SLOT+portrait+stats.h })
  }
  for (let i=0; i<allies; i++) {
    const back = i%2
    const x = (boss ? .413 : .37) - i*(boss ? .107 : .096)
    stand('ally',i,width*x,feet - (back ? small*.95 : 0) - (i<2 ? 0 : small*.23),
      Math.floor(small*(back ? .85 : 1)),back)
  }
  if (boss) {
    const big = Math.floor(Math.min(small*1.95,feet-145))
    stand('enemy',0,width*(enemies>1 ? .73 : .76),feet-12,big,0,{...info,w:190,boss:true})
    for (let i=1; i<enemies; i++) {
      stand('enemy',i,width*(i===1 ? .558 : .914),feet-(i===1 ? 0 : small*.98),
        Math.floor(small*.86),i===1 ? 0 : 1)
    }
  } else {
    const cols = Math.ceil(enemies/2), pitch = width*.55/cols
    const h = Math.floor(Math.min(small,(feet-94)/2-SLOT-info.h/2-6))
    for (let i=0; i<enemies; i++) {
      const row = Math.floor(i/cols)
      stand('enemy',i,width*.44 + (i%cols+.5)*pitch,feet-row*(h+SLOT+info.h+10),h,row,
        {...info,w:Math.min(info.w,Math.floor(pitch-5))})
    }
  }
  return { unit:{width:info.w,portrait:small,slot:SLOT,info},places }
}

export function formation({ allies, enemies, width, height, style = 'depth', size = 'tiny', info: kind = 'plain', boss = false }) {
  if (boss || enemies > 6) return encounter(allies,enemies,width,height,boss)
  const info = INFOS[kind]
  const n = Math.max(allies, enemies, 1)
  const rows = n <= 3 ? 1 : 2
  const list = spots(n, style)
  const span = Math.max(...list.map(s => s.pos))
  const back = SCALE[style]
  const center = Math.max(40, width*.04)
  const side = (width - center)/2 - SIDE
  // 同じ列の人物が重ならない最大の幅。立ち絵が小さければ、その分だけ詰めて中央へ固める。
  const room = Math.floor(Math.min(230, span ? (side - GAP*span)/(span + 1) : side))
  const largest = Math.floor(Math.min(room*1.25, 280, SIZES[size]*height))
  // 人物の幅は立ち絵の大きさに合わせ、前列の間隔は後列の情報が前列の人物どうしの間に収まる幅まで広げる。
  const widthOf = portrait => Math.min(room, Math.max(info.w, Math.ceil(portrait*.8)))
  const pitchOf = (portrait, w) => span ? Math.min((side - w)/span, Math.max(w*1.45, .72*portrait + (info.w || w) + GAP)) : 0
  const feet = height - BOTTOM - info.h
  const scaleOf = ({ row, depth }) => row ? back : depth ? NEAR : 1
  // 足元の高さ（立ち絵の下端）から人物を並べる。
  const build = (team, count, portrait, ground) => list.slice(0, count).map((s, index) => {
    const p = Math.floor(portrait*scaleOf(s)), w = widthOf(portrait)
    const cx = width/2 + (team === 'ally' ? -1 : 1)*(center/2 + w/2 + s.pos*pitchOf(portrait, w))
    return { side: team, index, row: s.row, depth: style === 'depth' ? s.depth : s.row, scale: scaleOf(s), portrait: p, info,
      w, h: SLOT + p + info.h, x: Math.round(cx - w/2), y: ground(s, p, portrait) - p - SLOT }
  })
  let portrait = largest, ground
  if (style === 'tier') {
    portrait = Math.floor(Math.min(portrait, (height - TOP - BOTTOM - rows*(SLOT + info.h) - (rows - 1)*GAP)/(1 + (rows - 1)*back)))
    ground = (s, p, P) => s.row ? feet - P - SLOT - GAP - info.h : feet
  } else if (rows === 1) {
    portrait = Math.floor(Math.min(portrait, (feet - SLOT - TOP)/(n > 1 ? NEAR + LIFT : 1)))
    ground = (s, p, P) => s.depth ? feet - Math.round(LIFT*P) : feet
  } else {
    // 奥行きの2列：前列の頭が後列の脚に重なる形の中で立ち絵を最大にし、次に後列をできるだけ前列へ寄せる。
    // 後列は立ち絵の25%以上奥に立たせる。重なる形が作れない盤面だけ、後列を前列の上へ離す。
    search: for (const overlap of [true, false]) {
      for (portrait = largest - largest % 2; portrait > 60; portrait -= 2) {
        const most = overlap ? .6*portrait : feet - TOP - SLOT - Math.floor(portrait*back)
        for (let lift = Math.ceil(.25*portrait); lift <= most; lift += 2) {
          const g = s => s.row ? feet - lift : feet
          if (clear(build('ally', n, portrait, g), height)) { ground = g; break search }
        }
      }
    }
  }
  const places = [...build('ally', allies, portrait, ground), ...build('enemy', enemies, portrait, ground)]
  // 余った高さは上に6割・下に4割。陣形を上下の中ほど（やや下）に置く。
  const shift = Math.floor((Math.min(...places.map(p => p.y)) - TOP)*.4)
  for (const p of places) p.y -= shift
  return { unit: { width: widthOf(portrait), portrait, slot: SLOT, info }, places }
}
