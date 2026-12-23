import { mix, smooth } from './scene.mjs'

// 立ち絵の相対的な大きさを保つ。接触時の間合いは既存の攻撃モーションに合わせる。
const halfGap = 193.75
const zoomFor = (positions, pair, boss) => (boss ? 320 : 267) / Math.max(...pair.map(k => positions[k][2]))
export function approachPoint(positions, pair, lead, boss = false) {
  const [x,y] = positions[pair.find(k => k !== lead)]
  const sign = lead === pair[0] ? -1 : 1
  return [lead, x + sign*2*halfGap/zoomFor(positions,pair,boss), y]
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

function between(from, to, f) {
  const t = smooth((f-from.back)/(to.depart-from.back))
  const a = view(from,from.after,1), b = view(to,to.before,0)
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
    aim = prev ? between(prev,m,f) : blend(wide,view(m,m.before,0),smooth((f-wait)/(m.depart-wait)))
  } else if (f >= m.back) {
    aim = next ? between(m,next,f) : blend(view(m,m.after,1),wide,smooth((f-m.back)/90))
  } else {
    // 前進にわずかに遅れて視線が追いつく。
    const lag = Math.sin(Math.PI*run)*.075
    aim = view(m,world,run)
    for (let i=0;i<2;i++) aim[i] -= (m.after[m.lead][i]-m.before[m.lead][i])*lag
  }
  const [cx,cy,scale] = aim
  const camera = { scale, x:600-cx*scale, y:337.5-cy*scale }
  // 攻撃・回避時の踏み込みと反動だけを、静止姿勢との差分として足す。
  const attack = smooth((f-m.contact+24)/13)*(1-smooth((f-m.back+16)/16))
  const actors = s.actors.map((pose,i) => {
    const key = order[i], [x,y,h] = world[key]
    const weight = i < 2 ? attack : 0
    const stride = key === m.lead ? Math.sin(run*Math.PI*4)**2 : 0
    const ground = y*scale + camera.y
    const lean = key === m.lead ? pose.dir*.13*Math.sin(run*Math.PI) : 0
    return { ...pose, key, ground, h:h*scale, alpha:1,
      x:x*scale + camera.x + (pose.x - (600 - (pose.dir || 0)*halfGap))*weight,
      y:ground - stride*10 + (pose.y-490)*weight,
      angle:lean + (pose.angle || 0)*weight }
  })
  return { actors, camera }
}
