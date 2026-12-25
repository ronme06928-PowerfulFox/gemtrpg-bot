import { mix, smooth } from './scene.mjs'
import { flightOf } from './arts.mjs'

// 立ち絵の相対的な大きさを保つ。接触時の間合いは既存の攻撃モーションに合わせる。
const halfGap = 193.75
const zoomFor = (positions, pair, boss) => (boss ? 320 : 267) / Math.max(...pair.map(k => positions[k][2]))
export function approachPoint(positions, pair, lead, boss = false) {
  const [x,y] = positions[pair.find(k => k !== lead)]
  const sign = lead === pair[0] ? -1 : 1
  return [lead, x + sign*2*halfGap/zoomFor(positions,pair,boss), y]
}

// 遠隔が動かずに撃てる間合いか。近すぎる時と、弾が立って見える時は立ち位置を取り直す。
export function clearShot(positions, pair, shooter, boss = false) {
  const target = pair.find(k => k !== shooter)
  const dx = (positions[target][0]-positions[shooter][0])*(shooter === pair[0] ? 1 : -1)
  return dx >= 2*halfGap/zoomFor(positions,pair,boss)*.95 && Math.abs(positions[target][1]-positions[shooter][1]) <= dx*.45
}

// 撃つ側から標的へ向かう線。x・y は当たる所、span は計画72の座標での二人の間。
export function aimAt(actors, side) {
  const from = actors[side], to = actors[1-side], dir = from.dir
  const [sx,sy] = from.home, [tx,ty,h] = to.home
  const size = Math.min(1.05,Math.max(.55,h/300))
  const x = tx-dir*40*size, y = ty-Math.min(156*size,h*.6)
  const dx = Math.abs(tx-sx), dy = y-(sy-156*size)
  const span = Math.hypot(dx,dy)/size
  return {x,y,dir,size,angle:Math.atan2(dy,Math.max(1,dx)),span,reach:640-span}
}

const wide = [600,337.5,1]
const blend = (a,b,t) => a.map((n,i) => mix(n,b[i],t))
function view(m, positions, progress) {
  const [x,y] = positions[m.lead]
  // 小さい仕掛け手を捉えてから、獣王の耳と頭上の宝石が離れるまで視野を広げる。
  const end = zoomFor(positions,m.pair,m.boss)
  const start = m.boss ? Math.max(end,196/positions[m.lead][2]) : end
  const scale = mix(start,end,smooth(progress))
  const facing = m.lead === m.pair[0] ? 1 : -1
  // 走り出す側を中央近くに捉え、接近につれて相手の入る余白を広げる。
  const ahead = mix(65,halfGap,progress)
  return [x + facing*ahead/scale, y - (490-337.5)/scale, scale]
}

// 遠隔の画。二人を収める・撃つ側に寄る・標的に寄るの3つを、弾に合わせてつなぐ。
function shots(m) {
  if (m.shots) return m.shots
  const at = m.before, d = m.play, near = zoomFor(at,m.pair,m.boss)
  const [a,b] = m.pair.map(k => at[k])
  const scale = Math.min(near,Math.max(1,820/Math.abs(b[0]-a[0])))
  const both = [(a[0]+b[0])/2,(a[1]+b[1])/2-(482-337.5)/scale,scale]
  const on = (side,gap,zoom) => {
    const [x,y] = at[m.pair[side]]
    return [x+(side ? -1 : 1)*gap/zoom,y-(490-337.5)/zoom,zoom]
  }
  const first = d.beats[0]
  let now = first.type === 'clash' ? both : on(first.side,215,mix(scale,near,.5))
  const keys = [[-Infinity,now]]
  const go = (from,to,next) => {
    if (next === now) return
    keys.push([Math.max(from,keys.at(-1)[0]),now],[to,next])
    now = next
  }
  for (const beat of d.beats) {
    if (beat !== first && now !== both) go(beat.start,beat.start+30,both)
    if (beat.type === 'clash') continue
    go(beat.hit-flightOf(beat.art)-10,beat.hit+3,beat.follow ? both : on(1-beat.side,halfGap,near))
  }
  return m.shots = keys
}
function shotAt(m, f) {
  const keys = shots(m), i = keys.findLastIndex(k => k[0] <= f)
  if (i+1 === keys.length || i <= 0) return keys[Math.max(0,i)][1]
  return blend(keys[i][1],keys[i+1][1],smooth((f-keys[i][0])/(keys[i+1][0]-keys[i][0])))
}
const opening = m => m.far ? shotAt(m,-1) : view(m,m.before,0)
const closing = m => m.far ? shotAt(m,Infinity) : view(m,m.after,1)

function between(from, to, f) {
  const t = smooth((f-from.back)/(to.depart-from.back))
  const a = closing(from), b = opening(to)
  const result = blend(a,b,t)
  const distance = Math.hypot(a[0]-b[0],a[1]-b[1])
  const pullback = to.quickCamera ? .2 : .64
  result[2] -= Math.min(1,distance/530)*(result[2]-1)*pullback*Math.sin(Math.PI*t)
  return result
}

export function trackField(t,s,order,world,run) {
  const { match:m, f, index } = s
  const prev = t.matches[index-1], next = t.matches[index+1]
  let aim
  if (f < m.depart) {
    const wait = m.quickCamera ? 0 : 12
    aim = prev ? between(prev,m,f) : blend(wide,opening(m),smooth((f-wait)/(m.depart-wait)))
  } else if (f >= m.back) {
    aim = next ? between(m,next,f) : blend(closing(m),wide,smooth((f-m.back)/90))
  } else if (m.far) aim = shotAt(m,f)
  else {
    // 前進にわずかに遅れて視線が追いつく。
    const lag = Math.sin(Math.PI*run)*.075
    aim = view(m,world,run)
    for (let i=0;i<2;i++) aim[i] -= (m.after[m.lead][i]-m.before[m.lead][i])*lag
  }
  const [cx,cy,scale] = aim
  const camera = { scale, x:600-cx*scale, y:337.5-cy*scale }
  // 攻撃・回避時の踏み込みと反動だけを、静止姿勢との差分として足す。
  const attack = smooth((f-m.contact+24)/13)*(1-smooth((f-m.back+16)/16))
  // 引いた画面では、足運びの幅も同じだけ縮める。
  const ratio = m.far ? scale/zoomFor(m.before,m.pair,m.boss) : 1
  const actors = s.actors.map((pose,i) => {
    const key = order[i], [x,y,h] = world[key]
    const weight = i < 2 ? attack : 0
    const moving = key === m.lead && !m.far
    const stride = moving ? Math.sin(run*Math.PI*4)**2 : 0
    const ground = y*scale + camera.y
    const lean = moving ? pose.dir*.13*Math.sin(run*Math.PI) : 0
    return { ...pose, key, ground, h:h*scale, alpha:1, home:[x*scale + camera.x,ground,h*scale],
      x:x*scale + camera.x + (pose.x - (600 - (pose.dir || 0)*halfGap))*weight*ratio,
      y:ground - stride*10 + (pose.y-490)*weight*ratio,
      angle:lean + (pose.angle || 0)*weight }
  })
  return { actors, camera }
}
