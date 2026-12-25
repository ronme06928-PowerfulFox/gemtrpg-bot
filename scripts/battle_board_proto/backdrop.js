// 計画73 第9回の層の背景。遠近法の床・陣営の灯り・円陣・接地影と、漂う塵を描く。
// 人物と矢印は動かさない。床の水平線は人物の足元から決める。
import { parts } from './formation.mjs'

function seeded(seed) {
  let s = seed
  return () => (s = (s*16807) % 2147483647) / 2147483647
}

function sized(canvas, width, height, dpr = devicePixelRatio || 1) {
  canvas.width = Math.round(width*dpr)
  canvas.height = Math.round(height*dpr)
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  const g = canvas.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  return g
}

export function horizonOf(places, height) {
  const feet = places.map(p => { const r = parts(p).portrait; return r.y + r.h })
  const top = Math.min(...feet), bottom = Math.max(...feet)
  return Math.round(Math.max(height*.2, Math.min(height*.6, top - 50 - (bottom - top)*.3)))
}

export function paintFloor(canvas, { width, height, places, tracking = false, fine = false }) {
  // カメラが両端の人物へ寄っても床が切れないよう、目地を盤外まで延ばす。
  const pad = tracking ? Math.ceil(width*.55) : 0
  const span = width + pad*2
  const density = fine ? Math.min(2*devicePixelRatio,6144/span,Math.sqrt(6000000/(span*height))) : undefined
  const g = sized(canvas, span, height, density)
  canvas.style.left = -pad + 'px'
  g.translate(pad,0)
  const horizon = horizonOf(places, height)
  const deep = height - horizon
  const steps = [[0,'rgba(34,45,60,0)'], [.14,'rgba(30,39,52,.9)'], [.5,'rgba(24,31,42,.97)'], [1,'rgba(14,18,25,1)']]
  const ground = g.createLinearGradient(0, horizon, 0, height)
  for (const [at, color] of steps) ground.addColorStop(at, color)
  g.fillStyle = ground
  g.fillRect(-pad, horizon, span, deep)

  g.save()
  g.beginPath()
  g.rect(-pad, horizon, span, deep)
  g.clip()
  // 中央の消失点へ集まる目地と、手前ほど間隔の広がる横の目地。
  const vx = width/2, vy = horizon - deep*1.1
  const joint = g.createLinearGradient(0, horizon, 0, height)
  joint.addColorStop(0, 'rgba(160,185,210,0)')
  joint.addColorStop(.35, 'rgba(160,185,210,.07)')
  joint.addColorStop(1, 'rgba(160,185,210,.15)')
  g.strokeStyle = joint
  g.lineWidth = fine ? .65 : 1
  g.beginPath()
  for (let i = -22; i <= 22; i++) {
    const bx = vx + i*width/10
    g.moveTo(vx + (bx - vx)*(horizon - vy)/(height - vy), horizon)
    g.lineTo(bx, height)
  }
  for (let k = 1; k <= 14; k++) {
    const y = horizon + deep*(k/14)**1.9
    g.moveTo(-pad, y)
    g.lineTo(width+pad, y)
  }
  g.stroke()
  // 石の粒。毎回同じ並びにする。
  const random = seeded(73)
  for (let i = 0; i < (fine ? 180 : 900); i++) {
    const t = random()
    const y = horizon + deep*t**1.4
    g.fillStyle = 'rgba(' + (random() < .5 ? '200,215,230' : '0,0,0') + ',' + (.03 + t*.06) + ')'
    g.fillRect(random()*width, y, fine ? 1 : 1 + t*2.5, fine ? 1 : 1 + t*1.5)
  }
  // 陣営ごとの灯り。
  g.globalCompositeOperation = 'lighter'
  for (const [side, color] of [['ally','90,175,210'], ['enemy','225,125,85']]) {
    const own = places.filter(p => p.side === side).map(p => parts(p).portrait)
    if (!own.length) continue
    const cx = own.reduce((a,r) => a + r.x + r.w/2, 0)/own.length
    const cy = own.reduce((a,r) => a + r.y + r.h, 0)/own.length
    const light = g.createRadialGradient(cx, cy, 10, cx, cy, width*.3)
    light.addColorStop(0, 'rgba(' + color + ',.2)')
    light.addColorStop(1, 'rgba(' + color + ',0)')
    g.fillStyle = light
    g.fillRect(0, horizon, width, deep)
  }
  g.globalCompositeOperation = 'source-over'
  // 両陣営を囲む円陣。
  const feet = places.map(p => { const r = parts(p).portrait; return r.y + r.h })
  const cy = (Math.min(...feet) + Math.max(...feet))/2 + 14
  const ry = Math.max(40, (Math.max(...feet) - horizon)*.62)
  g.strokeStyle = 'rgba(246,215,149,.13)'
  g.lineWidth = fine ? 1 : 2
  g.beginPath()
  g.ellipse(width/2, cy, width*.47, ry, 0, 0, Math.PI*2)
  g.stroke()
  g.setLineDash([3, 9])
  g.strokeStyle = 'rgba(246,215,149,.1)'
  g.beginPath()
  g.ellipse(width/2, cy, width*.43, ry*.86, 0, 0, Math.PI*2)
  g.stroke()
  g.setLineDash([])
  for (let i = 0; i < 12; i++) {
    const a = i*Math.PI/6
    const x = width/2 + Math.cos(a)*width*.45, y = cy + Math.sin(a)*ry*.93
    g.fillStyle = 'rgba(246,215,149,.16)'
    g.beginPath()
    g.moveTo(x, y - 5)
    g.lineTo(x + 4, y)
    g.lineTo(x, y + 5)
    g.lineTo(x - 4, y)
    g.fill()
  }
  // 水平線の霧。
  const fog = g.createLinearGradient(0, horizon - 10, 0, horizon + deep*.3)
  fog.addColorStop(0, 'rgba(110,140,165,0)')
  fog.addColorStop(.3, 'rgba(110,140,165,.12)')
  fog.addColorStop(1, 'rgba(110,140,165,0)')
  g.fillStyle = fog
  g.fillRect(-pad, horizon - 10, span, deep*.3 + 10)
  if (fine) {
    const fade = g.createLinearGradient(0,horizon,0,horizon+deep*.2)
    fade.addColorStop(0,'transparent')
    fade.addColorStop(1,'black')
    g.globalCompositeOperation = 'destination-in'
    g.fillStyle = fade
    g.fillRect(-pad,horizon,span,deep)
  }
  g.restore()
  if (tracking) return horizon

  // 接地影。奥の人物ほど小さく薄い。
  for (const p of places) {
    const r = parts(p).portrait
    const x = r.x + r.w/2, y = r.y + r.h - 2
    const shadow = g.createRadialGradient(x, y, 2, x, y, r.h*.36)
    shadow.addColorStop(0, 'rgba(0,0,0,' + (p.depth ? .45 : .6) + ')')
    shadow.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = shadow
    g.save()
    g.translate(x, y)
    g.scale(1, .2)
    g.translate(-x, -y)
    g.fillRect(x - r.h*.4, y - r.h*.4, r.h*.8, r.h*.8)
    g.restore()
  }
  return horizon
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function specks() {
  const random = seeded(19)
  return Array.from({ length: 46 }, () => ({ x: random(), y: random(), r: .6 + random()*1.7, v: .00012 + random()*.00035, phase: random()*6.3 }))
}

function speck(g, d, x, y, r, time, alpha = 1) {
  g.fillStyle = 'rgba(255,222,165,' + alpha*(.18 + .22*Math.sin(time/800 + d.phase)) + ')'
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI*2)
  g.fill()
}

// 解決中の塵。全画面の層を増やさないよう、演出のキャンバスへ直接描く。
export function drift() {
  const dots = specks(), still = reduced()
  return (g, { scale, x:left, y:top }, time) => {
    if (still) return
    for (const d of dots) {
      const rise = d.y - d.v*time
      const x = ((d.x + Math.sin(time/2400 + d.phase)*.012)*1600 - 200)*scale + left
      const y = ((rise - Math.floor(rise))*900 - 110)*scale + top
      // キャンバスの端で切れて見えないように消す。
      const edge = Math.min(x, 1200 - x, y, 675 - y)/70
      if (edge > 0) speck(g, d, x, y, d.r*scale, time, Math.min(1, edge))
    }
  }
}

// 宣言中の漂う塵。動きを減らす設定では描かない。
export function motes(canvas) {
  const dots = specks()
  let frame = 0, last = 0, g, width = 0, height = 0
  function tick(time) {
    frame = requestAnimationFrame(tick)
    // 解決中は隠れている。
    if (time - last < 33 || !canvas.clientWidth) return
    last = time
    // カメラの倍率は親の変形で反映される。拡大中も描画バッファは作り直さない。
    const box = canvas.parentElement
    if (box.clientWidth !== width || box.clientHeight !== height) {
      width = box.clientWidth
      height = box.clientHeight
      g = sized(canvas, width, height)
    }
    g.clearRect(0, 0, width, height)
    for (const d of dots) {
      d.y -= d.v*33
      if (d.y < -.02) d.y = 1.02
      const x = (d.x + Math.sin(time/2400 + d.phase)*.012)*width
      speck(g, d, x, d.y*height, d.r, time)
    }
  }
  return {
    start() { if (!frame && !reduced()) frame = requestAnimationFrame(tick) }
  }
}
