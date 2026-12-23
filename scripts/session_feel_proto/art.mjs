// 舞台の絵。座標は中央の足元が (0,0)、上が負。すべて渡された時刻だけから描く。
import { clamp, glide, inOut, mix, out, rng, span, wrap } from './core.mjs'

export const serif = '"Noto Serif JP","Yu Mincho","Hiragino Mincho ProN",serif'
export const sans = '"Yu Gothic UI","Meiryo",sans-serif'
export const gold = '#f1c97a', ivory = '#fff4da', ink = '#0b0f1a'
export const TIERS = [null,
  { name: '入穴', color: '#7fe3d8', deep: '#0b2a30', tint: '#4fb0a8' },
  { name: '結晶の森', color: '#86b9ff', deep: '#0c1f3f', tint: '#4b86dd' },
  { name: '沈んだ礼拝堂', color: '#c1a0ff', deep: '#1d1440', tint: '#8156d6' },
  { name: '溶けた回廊', color: '#ff9b9b', deep: '#36121f', tint: '#c8506a' },
  { name: '淵の喉', color: '#f3ead0', deep: '#07070c', tint: '#9c947c' }]

export const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) })

// ---- 素材 ----
export async function loadArt(images) {
  const load = src => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src })
  const [cave, ...figures] = await Promise.all(images.map(load))
  return { cave, figures: figures.map(trim), places: new Map(), tints: new Map() }
}

function trim(image) {
  const full = canvasOf(image.width, image.height), g = full.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0)
  const d = g.getImageData(0, 0, full.width, full.height).data
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0
  for (let y = 0; y < full.height; y++) for (let x = 0; x < full.width; x++) if (d[(y*full.width + x)*4 + 3] > 40) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
  }
  const c = canvasOf(x1 - x0 + 1, y1 - y0 + 1)
  c.getContext('2d').drawImage(full, -x0, -y0)
  return c
}

// 色替えと影絵は一度だけ作って使い回す。
export function figure(art, look, mode = 'normal') {
  const key = look.join() + mode
  if (!art.tints.has(key)) {
    const base = art.figures[look[0]], c = canvasOf(base.width, base.height), g = c.getContext('2d')
    if (mode === 'normal') { g.drawImage(base, 0, 0); if (look[1]) dye(g, c, look[1]) }
    else {
      g.drawImage(base, 0, 0)
      g.globalCompositeOperation = 'source-in'
      g.fillStyle = mode
      g.fillRect(0, 0, c.width, c.height)
    }
    art.tints.set(key, c)
  }
  return art.tints.get(key)
}

// 同じ立ち絵の別人。肌と白い縁を残し、布と革だけ色相を回す。
function dye(g, c, turn) {
  const image = g.getImageData(0, 0, c.width, c.height), d = image.data
  for (let i = 0; i < d.length; i += 4) {
    const [r, b, l] = [d[i], d[i + 2], d[i + 1]], hi = Math.max(r, l, b), lo = Math.min(r, l, b), s = hi - lo
    if (s < 24 || (hi === r && hi > 190 && l > 105 && b > 70 && r - l < 105)) continue
    const h = (hi === r ? (l - b)/s : hi === l ? 2 + (b - r)/s : 4 + (r - l)/s)*60 + turn
    const f = n => { const k = (n + h/60 + 12)%6; return hi - s*Math.max(0, Math.min(k, 4 - k, 1)) }
    d[i] = f(5); d[i + 1] = f(3); d[i + 2] = f(1)
  }
  g.putImageData(image, 0, 0)
}

// ---- 基本の図形 ----
export function text(c, value, x, y, size, color = ivory, { align = 'center', font = serif, weight = 700, stroke = 0, edge = ink, spacing = 0 } = {}) {
  c.font = weight + ' ' + size + 'px ' + font
  c.textAlign = align
  c.textBaseline = 'middle'
  c.letterSpacing = spacing + 'px'
  if (stroke) { c.lineJoin = 'round'; c.lineWidth = stroke; c.strokeStyle = edge; c.strokeText(value, x, y) }
  c.fillStyle = color
  c.fillText(value, x, y)
  c.letterSpacing = '0px'
}
export function poly(c, points, fill, stroke, width = 1.5) {
  c.beginPath()
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y))
  c.closePath()
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke() }
}
export const diamond = (c, x, y, r, fill, stroke, width) => poly(c, [[x, y - r], [x + r*.72, y], [x, y + r], [x - r*.72, y]], fill, stroke, width)
export function line(c, x0, y0, x1, y1, color, width = 1.5) {
  c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
}
export function glow(c, x, y, r, color, alpha = 1, ry = r) {
  if (alpha <= 0 || r <= 0) return
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, color); g.addColorStop(1, 'transparent')
  c.save(); c.globalAlpha *= alpha; c.globalCompositeOperation = 'lighter'
  c.translate(x, y); c.scale(1, ry/r); c.fillStyle = g; c.fillRect(-r, -r, 2*r, 2*r); c.restore()
}
export function plate(c, x, y, w, h, { fill = 'rgba(10,14,26,.9)', edge = gold, radius = 8 } = {}) {
  c.beginPath(); c.roundRect(x - w/2, y - h/2, w, h, radius)
  c.fillStyle = fill; c.fill()
  c.strokeStyle = edge; c.lineWidth = 1.6; c.stroke()
}
// 宝石。上から光が入る面と、底で返す面を分ける。
export function jewel(c, x, y, r, color, { number, dim = 1 } = {}) {
  c.save(); c.translate(x, y); c.globalAlpha *= dim
  const rim = [[0, -1], [.62, -.62], [.88, 0], [.62, .62], [0, 1], [-.62, .62], [-.88, 0], [-.62, -.62]].map(([a, b]) => [a*r, b*r])
  poly(c, rim, color, null)
  const shades = ['#ffffff77', '#00000022', '#00000055', '#ffffff2a', '#ffffff55', '#00000044', '#00000014', '#ffffff99']
  rim.forEach((p, i) => { const q = rim[(i + 1)%8]; poly(c, [p, q, [q[0]*.6, q[1]*.6], [p[0]*.6, p[1]*.6]], shades[i]) })
  poly(c, rim.map(([a, b]) => [a*.6, b*.6]), number === undefined ? '#ffffff33' : '#08102acc')
  poly(c, rim, null, gold, Math.max(1.2, r*.07))
  if (number !== undefined) text(c, number, 0, r*.05, r*.86, '#fff')
  c.restore()
}

// ---- 人物 ----
export function actor(c, art, a, time) {
  if (a.alpha <= 0) return
  const h = a.h, breathe = a.still ? 0 : Math.sin(time*2.1 + a.seed*1.7)
  c.save()
  c.translate(a.x, a.y)
  c.globalAlpha *= a.alpha ?? 1
  const lift = a.lift ?? 0
  const shade = c.createRadialGradient(0, 0, 2, 0, 0, h*.36)
  shade.addColorStop(0, 'rgba(0,0,0,.62)'); shade.addColorStop(1, 'rgba(0,0,0,0)')
  c.save(); c.scale(1 - clamp(lift/400), .2); c.fillStyle = shade; c.fillRect(-h*.4, -h*.4, h*.8, h*.8); c.restore()
  if (a.focus) glow(c, 0, -2, h*.46, a.color ?? gold, .55*a.focus, h*.1)
  c.translate(0, -lift)
  c.rotate(a.lean ?? 0)
  c.scale(a.flip ? -1 : 1, 1 + breathe*.007 + (a.stretch ?? 0))
  const img = figure(art, a.look), w = h*img.width/img.height
  c.drawImage(img, -w/2, -h, w, h)
  for (const [mode, alpha] of [['#05070f', a.dim ?? 0], ['#ffffff', a.white ?? 0]]) if (alpha > 0) {
    c.globalAlpha = (a.alpha ?? 1)*alpha
    c.drawImage(figure(art, a.look, mode), -w/2, -h, w, h)
  }
  c.restore()
}
// 撃破。立ち絵を三角に割り、破片を散らす。
export function shatter(c, art, a, t, power = 1) {
  const img = figure(art, a.look), h = a.h, w = h*img.width/img.height, r = rng(41)
  const cols = 4, rows = 5, p = out(t)
  for (let i = 0; i < cols*rows; i++) for (const half of [0, 1]) {
    const cx = i%cols, cy = Math.floor(i/cols), x = -w/2 + cx*w/cols, y = -h + cy*h/rows, cw = w/cols, ch = h/rows
    const far = 60 + r()*150, spin = (r() - .5)*2.4, mx = x + cw/2, my = y + ch/2
    c.save()
    c.globalAlpha *= (a.alpha ?? 1)*(1 - inOut(span(t, .25 + r()*.3, .95)))
    c.translate(a.x + mx + (mx*.9 + far*.5)*p*power, a.y + my + (my*.12 - far*.32)*p*power + 150*t*t*power)
    c.rotate(spin*p)
    c.beginPath()
    if (half) { c.moveTo(-cw/2, -ch/2); c.lineTo(cw/2, -ch/2); c.lineTo(-cw/2, ch/2) }
    else { c.moveTo(cw/2, -ch/2); c.lineTo(cw/2, ch/2); c.lineTo(-cw/2, ch/2) }
    c.clip()
    c.translate(-mx, -my)
    c.scale(a.flip ? -1 : 1, 1)
    c.drawImage(img, -w/2, -h, w, h)
    c.restore()
  }
}

// ---- 6面体 ----
const FACES = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] }
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] }
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]]
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
function turn(v, [x, y, z], angle) {
  const k = [x, y, z], s = Math.sin(angle), n = Math.cos(angle), q = cross(k, v), d = dot(k, v)*(1 - n)
  return v.map((e, i) => e*n + q[i]*s + k[i]*d)
}
const UPRIGHT = { 1: [[1, 0, 0], 0], 6: [[1, 0, 0], Math.PI], 2: [[1, 0, 0], -Math.PI/2], 5: [[1, 0, 0], Math.PI/2], 3: [[0, 0, 1], Math.PI/2], 4: [[0, 0, 1], -Math.PI/2] }
export const faceUp = (value, side) => turn(FACES[side], ...UPRIGHT[value])
export function die(c, x, y, size, value, tumble, yaw, { body = '#f7ecd2', pip = '#3a2a14', edge = '#b98a3c' } = {}) {
  const axis = [.62, .35, .7], rest = tumble*Math.PI*2
  const place = v => turn(turn(turn(turn(v, ...UPRIGHT[value]), [0, 1, 0], yaw), axis, rest), [1, 0, 0], .98)
  c.save(); c.translate(x, y)
  for (const side of [1, 2, 3, 4, 5, 6]) {
    const n = place(FACES[side])
    if (n[2] <= .02) continue
    const base = Math.abs(FACES[side][1]) ? [1, 0, 0] : [0, 1, 0]
    const u = place(base), v = place(cross(FACES[side], base)), r = size/2
    c.save()
    c.transform(u[0], -u[1], v[0], -v[1], n[0]*r, -n[1]*r)
    c.beginPath(); c.roundRect(-r, -r, size, size, r*.22)
    c.fillStyle = body; c.fill()
    c.fillStyle = 'rgba(12,8,30,' + clamp(.62 - n[2]*.42 - n[1]*.28)*.9 + ')'; c.fill()
    c.strokeStyle = edge; c.lineWidth = size*.035; c.stroke()
    c.fillStyle = pip
    for (const [a, b] of PIPS[side]) { c.beginPath(); c.arc(a*r*.5, b*r*.5, side === 1 ? r*.2 : r*.14, 0, 7); c.fill() }
    c.restore()
  }
  c.restore()
}
// p: 0=手元 1=停止。弾みながら止まる。
export function thrownDie(c, from, to, p, size, value, index, colors) {
  const q = out(p), hop = Math.abs(Math.cos(p*Math.PI*2.5))*(1 - p)**1.5*190
  const x = mix(from[0], to[0], q), y = mix(from[1], to[1], q)
  c.save(); c.globalAlpha *= clamp(p*8)
  c.fillStyle = 'rgba(0,0,0,.5)'
  c.beginPath(); c.ellipse(x, y + size*.42, size*.62*(1 - hop/420), size*.2, 0, 0, 7); c.fill()
  die(c, x, y - hop, size, value, -((1 - p)**2)*(3 + index*.7), .35 + index*.5, colors)
  c.restore()
}

// ---- 文字の部品 ----
const SAY = 22
export const paper = (c, message, max) => { c.font = '600 ' + SAY + 'px ' + sans; return wrap(message, max, s => c.measureText(s).width, true) }
export function bubbleBox(c, V, a, message) {
  const lines = paper(c, message, Math.min(380, V.w*.46)), w = Math.max(110, ...lines.map(s => c.measureText(s).width)) + 44, h = lines.length*32 + 26
  return { lines, w, h, x: clamp(a.x, -V.w/2 + w/2 + 14, V.w/2 - w/2 - 14), y: Math.max(-V.floor + h/2 + 80, a.top - h/2 - 34) }
}
// 地図での発言。人物が小さいので、画面の隅に顔と並べる。
export function note(c, x, y, lines, h, a) {
  c.font = '600 ' + SAY + 'px ' + sans
  const w = Math.max(90, ...lines.map(s => c.measureText(s).width)) + 40
  c.beginPath(); c.roundRect(x, y, w, h, 10); c.fillStyle = '#fbf3df'; c.fill(); c.strokeStyle = a.color; c.lineWidth = 2; c.stroke()
  lines.forEach((s, i) => text(c, s, x + 20, y + h/2 + (i - (lines.length - 1)/2)*30 + 1, SAY, '#2b2117', { align: 'left', font: sans, weight: 600 }))
}
export function bubble(c, V, a, message, p, { color = gold, name = '', box = bubbleBox(c, V, a, message) } = {}) {
  const size = SAY, { lines, w, h, x, y } = box
  const k = out(span(p, 0, .2))
  c.save()
  c.globalAlpha *= clamp(p*6)
  c.translate(a.x, a.top - 8); c.scale(mix(.82, 1, k), mix(.82, 1, k)); c.translate(-a.x, -(a.top - 8))
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 18; c.shadowOffsetY = 5
  c.beginPath(); c.roundRect(x - w/2, y - h/2, w, h, 12)
  const tail = clamp(a.x, x - w/2 + 30, x + w/2 - 30)
  c.moveTo(tail - 12, y + h/2 - 1); c.lineTo(mix(tail, a.x, .5), y + h/2 + 22); c.lineTo(tail + 12, y + h/2 - 1)
  c.fillStyle = '#fbf3df'; c.fill()
  c.shadowColor = 'transparent'
  c.beginPath(); c.roundRect(x - w/2 + 5, y - h/2 + 5, w - 10, h - 10, 8); c.strokeStyle = '#c9a25a'; c.lineWidth = 1.3; c.stroke()
  if (name) {
    c.font = '700 16px ' + sans
    const nw = c.measureText(name).width + 26, nx = x - w/2 + 16 + nw/2
    c.beginPath(); c.roundRect(nx - nw/2, y - h/2 - 14, nw, 26, 13); c.fillStyle = '#131a2b'; c.fill()
    c.strokeStyle = color; c.lineWidth = 1.8; c.stroke()
    text(c, name, nx, y - h/2, 16, '#fff', { font: sans })
  }
  let left = Math.floor(span(p, .06, 1)*message.length)
  lines.forEach((s, i) => {
    text(c, s.slice(0, Math.max(0, left)), x - w/2 + 22, y - h/2 + 30 + i*32, size, '#2b2117', { align: 'left', font: sans, weight: 600 })
    left -= s.length
  })
  c.restore()
}
export function narration(c, V, message, p) {
  const size = 24, bottom = V.h - V.floor
  c.font = '600 ' + size + 'px ' + serif
  const lines = wrap(message, Math.min(820, V.w - 110), s => c.measureText(s).width, true)
  const h = lines.length*38 + 44, y = bottom - h
  c.save(); c.globalAlpha *= clamp(p*5)
  const g = c.createLinearGradient(0, y - 46, 0, bottom)
  g.addColorStop(0, 'transparent'); g.addColorStop(.32, 'rgba(6,9,18,.88)'); g.addColorStop(1, 'rgba(6,9,18,.96)')
  c.fillStyle = g; c.fillRect(-V.w/2, y - 46, V.w, h + 46)
  const w = Math.min(420, V.w/2 - 50)*out(span(p, 0, .3))
  line(c, -w, y, w, y, gold + '99', 1.2); diamond(c, 0, y, 7, gold)
  let left = Math.floor(span(p, .05, 1)*message.length)
  lines.forEach((s, i) => { text(c, s.slice(0, Math.max(0, left)), -c.measureText(s).width/2, y + 34 + i*38, size, ivory, { align: 'left', weight: 600, stroke: 4 }); c.font = '600 ' + size + 'px ' + serif; left -= s.length })
  c.restore()
}
// 判定の目盛り。出目とLvがどれだけ届いたかを、同じ長さの物差しで見せる。
export function gauge(c, y, parts, shown, { target, hidden, label, color = gold, width = 560, reached = 0 }) {
  const top = Math.max(parts.at(-1).to, hidden ? 0 : target) + 2, x0 = -width/2 + 34, u = (width - 68)/top
  plate(c, 0, y, width, 128, { edge: color })
  text(c, label, x0, y - 40, 20, ivory, { align: 'left' })
  c.beginPath(); c.roundRect(x0, y + 4, top*u, 24, 5); c.fillStyle = '#ffffff14'; c.fill()
  for (let i = 1; i < top; i++) line(c, x0 + i*u, y + 22, x0 + i*u, y + 28, '#ffffff40', 1)
  let sum = 0
  parts.forEach((part, i) => {
    const p = shown[i]
    if (p <= 0) return
    const a = x0 + part.from*u, w = part.n*u*out(p)
    const g = c.createLinearGradient(0, y + 4, 0, y + 28)
    const tone = part.kind === 'level' ? ['#ffe9ae', '#c98f35'] : i%2 ? ['#d9ecff', '#5b8fce'] : ['#c4f2ee', '#3d9c9e']
    g.addColorStop(0, tone[0]); g.addColorStop(1, tone[1])
    c.fillStyle = g; c.fillRect(a + 1, y + 4, Math.max(0, w - 2), 24)
    if (p > .5) text(c, part.kind === 'level' ? 'Lv ' + part.n : part.n, a + w/2, y + 17, 17, '#0c1626', { font: sans })
    sum += Math.round(part.n*out(p))
  })
  text(c, sum || '–', width/2 - 40, y - 34, 40, '#fff', { align: 'right' })
  if (hidden) text(c, '目標は非公開', x0, y + 48, 16, '#c8d2e4', { align: 'left', font: sans })
  else {
    const x = x0 + target*u
    glow(c, x, y + 14, 60, color, reached)
    line(c, x, y - 8, x, y + 34, reached ? '#fff' : color, 3)
    diamond(c, x, y - 12, 9 + reached*3, reached ? '#fff' : ink, color, 2.4)
    text(c, '目標 ' + target, x, y + 48, 17, reached ? '#fff' : color, { font: sans })
  }
}

// ---- 漂う粒 ----
export function motes(c, V, time, color, count = 34, up = 1) {
  const r = rng(19)
  c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = color
  for (let i = 0; i < count; i++) {
    const x = r(), y = r(), v = .01 + r()*.02, ph = r()*6.3, size = .8 + r()*2.1
    c.globalAlpha = .16 + .2*(1 + Math.sin(time*1.3 + ph))/2
    const yy = ((y - up*time*v)%1 + 1)%1
    c.beginPath(); c.arc((x - .5)*V.w*1.1 + Math.sin(time*.4 + ph)*14, yy*V.h - V.floor, size, 0, 7); c.fill()
  }
  c.restore()
}
export function sparks(c, x, y, t, color, count, reach, seed = 3) {
  const r = rng(seed), p = out(t)
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= 1 - t
  for (let i = 0; i < count; i++) {
    const a = r()*6.283, d = reach*(.35 + r()*.65)*p, k = 3 + r()*6
    diamond(c, x + Math.cos(a)*d, y + Math.sin(a)*d*.75 + 60*t*t, k*(1 - t*.6), i%3 ? color : '#fff')
  }
  c.restore()
}

// ---- 背景（1600×1000 の層を一度だけ描く） ----
const BW = 1700, BH = 1060, GROUND = 700
function layer(draw) { const k = canvasOf(BW, BH), g = k.getContext('2d'); draw(g, rng(23)); return k }
function vertical(g, y0, y1, ...stops) {
  const q = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => q.addColorStop(i/(stops.length - 1), s)); return q
}
function ridge(g, r, y, rough, color, step = 70) {
  const p = [[-20, BH]]
  for (let x = -20; x <= BW + step; x += step) p.push([x, y - r()*rough])
  p.push([BW + 20, BH]); poly(g, p, color)
}
function cobbles(g, r, near, dark) {
  for (let row = 0; row < 11; row++) {
    const t = row/11, y = GROUND + 8 + (BH - GROUND)*t**1.7, h = 9 + 46*t, w = 34 + 120*t
    for (let x = -w*(row%2)/2; x < BW; x += w) {
      g.beginPath(); g.ellipse(x + w/2 + r()*8, y + h/2, w*.46, h*.43, 0, 0, 7)
      g.fillStyle = r() < .5 ? near : dark; g.globalAlpha = .16 + r()*.2; g.fill()
    }
  }
  g.globalAlpha = 1
}
const makers = {
  inn: () => [
    [.12, layer((g, r) => {
      g.fillStyle = vertical(g, 0, GROUND, '#171a43', '#4b3370', '#b3577b', '#f59a62', '#ffd98f'); g.fillRect(0, 0, BW, BH)
      const s = g.createRadialGradient(1060, 610, 10, 1060, 610, 420)
      s.addColorStop(0, '#fff3c4'); s.addColorStop(.12, '#ffdf9acc'); s.addColorStop(1, 'transparent'); g.fillStyle = s; g.fillRect(0, 0, BW, BH)
      for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(255,' + (150 + r()*70) + ',150,' + (.05 + r()*.1) + ')'; g.beginPath(); g.ellipse(r()*BW, 210 + r()*330, 120 + r()*220, 5 + r()*13, 0, 0, 7); g.fill() }
      for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,' + r()*.7 + ')'; g.fillRect(r()*BW, r()*230, 2, 2) }
      ridge(g, r, 590, 130, '#6e4470', 150); ridge(g, r, 640, 90, '#4c3560', 110)
    })],
    [.3, layer((g, r) => {
      let x = -60
      while (x < BW) {
        const w = 130 + r()*130, h = 150 + r()*190, top = GROUND + 14 - h, roof = 60 + r()*50, tone = r() < .5 ? '#2c2340' : '#352848'
        poly(g, [[x, GROUND + 14], [x, top], [x + w, top], [x + w, GROUND + 14]], tone)
        poly(g, [[x - 16, top + 6], [x + w/2, top - roof], [x + w + 16, top + 6]], '#1e1931')
        poly(g, [[x + w/2, top - roof], [x + w + 16, top + 6], [x + w, top + 6]], '#e88f6a55')
        g.fillStyle = '#191428'; g.fillRect(x + w*.72, top - roof*.95, 16, 46)
        for (let a = x + 22; a < x + w - 34; a += 46) for (let b = top + 26; b < GROUND - 66; b += 62) if (r() < .7) {
          g.shadowColor = '#ffb85c'; g.shadowBlur = 22; g.fillStyle = r() < .3 ? '#ffe2a0' : '#ffc56e'; g.fillRect(a, b, 24, 32); g.shadowBlur = 0
          g.fillStyle = '#2a2035'; g.fillRect(a + 11, b, 2, 32); g.fillRect(a, b + 15, 24, 2)
        }
        x += w + 6 + r()*34
      }
    })],
    [.55, layer((g, r) => {
      g.fillStyle = vertical(g, GROUND, BH, '#5a4157', '#33283f', '#191625'); g.fillRect(0, GROUND, BW, BH)
      cobbles(g, r, '#b98a80', '#120f1c')
      for (const x of [300, 1400]) {
        g.fillStyle = '#17131f'; g.fillRect(x - 4, 470, 8, 262); g.fillRect(x - 26, 466, 52, 7)
        const q = g.createRadialGradient(x, 505, 4, x, 505, 190); q.addColorStop(0, '#ffdf9a'); q.addColorStop(.1, '#ffbf66bb'); q.addColorStop(1, 'transparent')
        g.fillStyle = q; g.fillRect(x - 200, 300, 400, 420); poly(g, [[x - 13, 482], [x + 13, 482], [x + 9, 524], [x - 9, 524]], '#ffe9b5', '#17131f', 3)
      }
    })]],
  road: () => [
    [.1, layer((g, r) => {
      g.fillStyle = vertical(g, 0, GROUND, '#071026', '#12274a', '#295069', '#5b8591'); g.fillRect(0, 0, BW, BH)
      for (let i = 0; i < 170; i++) { g.fillStyle = 'rgba(255,255,255,' + r()*.8 + ')'; const k = 1 + r()*1.8; g.fillRect(r()*BW, r()*430, k, k) }
      const q = g.createRadialGradient(560, 210, 40, 560, 210, 340); q.addColorStop(0, '#dff2ff66'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, BW, BH)
      g.fillStyle = '#eef6ff'; g.beginPath(); g.arc(560, 210, 48, 0, 7); g.fill()
      ridge(g, r, 560, 150, '#1c3a52', 130)
    })],
    [.26, layer((g, r) => {
      for (let i = 0; i < 46; i++) { const x = i/46*BW + r()*30, h = 190 + r()*190, w = 42 + r()*30; for (let k = 0; k < 4; k++) poly(g, [[x - w*(1 - k*.2), GROUND + 20 - h*k*.2], [x, GROUND - 60 - h*(.35 + k*.2)], [x + w*(1 - k*.2), GROUND + 20 - h*k*.2]], '#0f2635') }
      g.fillStyle = vertical(g, 520, GROUND + 30, 'rgba(140,190,200,0)', 'rgba(150,200,205,.4)'); g.fillRect(0, 520, BW, 220)
    })],
    [.55, layer((g, r) => {
      g.fillStyle = vertical(g, GROUND, BH, '#1d3a40', '#122529', '#080f14'); g.fillRect(0, GROUND, BW, BH)
      poly(g, [[770, GROUND], [900, GROUND], [1330, BH], [300, BH]], '#4b5a53'); cobbles(g, r, '#6e8a80', '#0a1519')
      for (const [x, w] of [[90, 74], [330, 46], [1350, 52], [1590, 82]]) {
        poly(g, [[x - w*.6, GROUND + 60], [x - w*.32, 0], [x + w*.32, 0], [x + w*.6, GROUND + 60]], '#081219')
        for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(x + (r() - .5)*260, r()*170, 110 + r()*70, 46 + r()*36, 0, 0, 7); g.fillStyle = '#0a1a22'; g.fill() }
      }
    })]],
  ruin: art => [[.35, layer(g => { const k = Math.max(BW/art.cave.width, BH/art.cave.height)*1.06; g.drawImage(art.cave, (BW - art.cave.width*k)/2, -90, art.cave.width*k, art.cave.height*k) })]],
  hollow: (art, tier) => [[.35, layer((g, r) => {
    const k = Math.max(BW/art.cave.width, BH/art.cave.height)*1.06
    g.drawImage(art.cave, (BW - art.cave.width*k)/2, -90, art.cave.width*k, art.cave.height*k)
    g.globalCompositeOperation = 'color'; g.globalAlpha = .62; g.fillStyle = TIERS[tier].tint; g.fillRect(0, 0, BW, BH)
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = .22 + tier*.09; g.fillStyle = TIERS[tier].deep; g.fillRect(0, 0, BW, BH)
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    for (let i = 0; i < 5 + tier*4; i++) { const side = i%2 ? 1 : -1; crystal(g, BW/2 + side*(430 + r()*390), GROUND + 20 + r()*150, 50 + r()*(60 + tier*14), TIERS[tier].color, (r() - .5)*.7) }
  })]]
}
export function crystal(g, x, y, h, color, lean = 0) {
  const w = h*.3
  g.save(); g.translate(x, y); g.rotate(lean)
  poly(g, [[-w/2, 0], [-w*.62, -h*.6], [0, -h], [0, 0]], color + 'cc')
  poly(g, [[0, 0], [0, -h], [w*.62, -h*.72], [w/2, 0]], color + '66')
  poly(g, [[-w*.62, -h*.6], [0, -h], [w*.1, -h*.62]], '#ffffff88')
  g.restore()
}
export function backdrop(c, art, V, place, cam, time, calm) {
  const key = place.join()
  if (!art.places.has(key)) art.places.set(key, makers[place[0]](art, place[1]))
  const k = Math.max(V.w/BW, V.h/BH)*1.1
  for (const [depth, img] of art.places.get(key)) {
    const z = 1 + (cam.z - 1)*(.35 + depth)
    // 層の地面を、いつも舞台の足元へ合わせる。
    const base = -V.h*.13
    c.save(); c.scale(z, z)
    c.drawImage(img, clamp(-BW*k/2 - cam.x*depth, V.w/2 - BW*k, -V.w/2), base - GROUND*k, BW*k, BH*k)
    c.restore()
  }
  if (calm) return
  if (place[0] === 'ruin' || place[0] === 'hollow') for (let i = 0; i < 4; i++) {
    const x = -140 + i*110 + Math.sin(time*.17 + i)*26, q = c.createLinearGradient(0, -V.floor, 0, 0)
    q.addColorStop(0, 'rgba(200,235,255,' + (.07 + .035*Math.sin(time*.5 + i*2)) + ')'); q.addColorStop(1, 'transparent')
    c.save(); c.globalCompositeOperation = 'lighter'; poly(c, [[x, -V.floor], [x + 46, -V.floor], [x + 170, 0], [x + 20, 0]], q); c.restore()
  }
}
export function vignette(c, V, strength = .55) {
  const g = c.createRadialGradient(0, -V.floor*.45, V.h*.35, 0, -V.floor*.45, Math.hypot(V.w, V.h)*.62)
  g.addColorStop(0, 'transparent'); g.addColorStop(1, 'rgba(2,4,10,' + strength + ')')
  c.fillStyle = g; c.fillRect(-V.w/2, -V.floor, V.w, V.h)
}

// ---- 線画のアイコン（24格子） ----
const ICON = {
  battle: 'M4 4l10 10M4 4v4M4 4h4M12 16l4-4M14 14l5 5M20 4L10 14M20 4v4M20 4h-4M12 16l-4-4M10 14l-5 5',
  elite: 'M5 8l10 10M5 8v3M5 8h3M19 8L9 18M19 8v3M19 8h-3M9 6l1.5-4 1.5 3 1.5-3L15 6z',
  pool: 'M12 12c0-2 3-2 3 .5 0 3.500-6 3.500-6-1C9 7 16 6.500 17.500 11.500 19 18 7 20 5 13 3.500 6 11 2.500 16 4.500',
  chest: 'M3 10h18v9H3zM3 10c0-6 18-6 18 0M10 9h4v5h-4z',
  camp: 'M12 4L3 20h18zM12 4v16M12 11l-4 9M12 11l4 9',
  shop: 'M7 9h10l3 11H4zM9 9c-2-3 0-5 3-5s5 2 3 5M9 14h6',
  town: 'M3 20V11l5-5 5 5v9zM13 20v-6l4-4 4 4v6zM6.500 20v-5h3v5',
  boss: 'M3 8l4 4 5-8 5 8 4-4-2 11H5zM5 21h14',
}
export const KIND = { battle: '通常戦闘', elite: '精鋭戦闘', pool: '魔素だまり', chest: '宝箱', camp: 'キャンプ', shop: '行商人', town: '町', boss: 'ボス戦闘' }
const paths = {}
export function icon(c, kind, x, y, size, color, width = 1.7) {
  paths[kind] ??= new Path2D(ICON[kind])
  c.save(); c.translate(x - size/2, y - size/2); c.scale(size/24, size/24)
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = c.lineJoin = 'round'; c.stroke(paths[kind]); c.restore()
}
export { glide }
