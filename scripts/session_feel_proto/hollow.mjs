// ホロウの縦穴・淵遺物・遠征の記録。
import { clamp, glide, mix, out, pulse, rng, span } from './core.mjs'
import * as art from './art.mjs'
import { find, face } from './stage.mjs'
import { relax, scene } from './clips.mjs'
const { TIERS, KIND, text, plate, diamond, line, glow, jewel, icon, ivory } = art
const STEP = 148, SPREAD = 205, sea = '#8fe6ea'

export const nodeX = n => n.x*SPREAD
export const key = (f, i) => f + ':' + i
export const nextNodes = map => map.rows[map.floor - map.first]?.nodes[map.at].to.map(i => [i, map.rows[map.floor - map.first + 1].nodes[i]]) ?? []

// ---- 縦穴 ----
export function paintMap(c, images, V, v, o) {
  const m = v.map, tier = TIERS[m.tier], center = -V.floor*.5
  const at = f => center + (f - m.y)*STEP
  shaft(c, V, tier, m.y, 1)
  if (m.blend) shaft(c, V, TIERS[m.tier + 1], m.y, m.blend)
  const row = f => m.rows[f - m.first], from = row(m.floor)?.nodes[m.at], a = from && [nodeX(from), at(m.floor)]
  const goal = m.goal !== undefined && row(m.floor + 1).nodes[m.goal], b = goal && [nodeX(goal), at(m.floor + 1)]
  const here = a ? b ? route(a, b, m.p) : a : [m.partyX ?? 0, center]
  glow(c, here[0], here[1], 330, tier.color, .34)
  glow(c, here[0] - 40, here[1], 150, '#ffcf86', .42)
  if (!o.calm) art.motes(c, V, o.time, tier.color, Math.round(36*o.fx), -.7)
  if (!m.empty) {
    const show = m.show ?? 1
    const seen = m.y + 2.35
    for (let f = Math.max(m.first, Math.floor(m.y) - 3); f <= Math.min(m.first + m.rows.length - 1, m.y + 4); f++) {
      const clear = clamp(seen - f + .35), y = at(f)
      row(f).nodes.forEach((n, i) => {
        for (const j of row(f + 1) ? n.to : []) {
          const q = row(f + 1).nodes[j], walked = m.path[f] === i && m.path[f + 1] === j, open = f === m.floor && i === m.at && m.goal === undefined, going = f === m.floor && i === m.at && j === m.goal
          c.globalAlpha = (walked || going ? 1 : open ? .85 : f < m.floor ? .16 : .34)*clamp(seen - f - .6)*show
          trail(c, [nodeX(n), y], [nodeX(q), at(f + 1)], walked || going || open ? tier.color : '#8fa3b8', walked ? 1 : going ? m.p : 0, open && !o.calm ? o.time : null)
        }
      })
      c.globalAlpha = clamp(clear + .1)*show
      if (clear > .3) text(c, f + 'F', -V.w/2 + 46, y, 24, f === Math.round(m.y) ? '#fff' : '#9fb3c4', { font: art.serif })
      row(f).nodes.forEach((n, i) => node(c, V, v, { n, f, i, x: nodeX(n), y, clear, tier, o }))
    }
    c.globalAlpha = 1
    const fog = c.createLinearGradient(0, at(seen - .1), 0, at(seen + .9))
    fog.addColorStop(0, 'transparent'); fog.addColorStop(1, tier.deep); c.fillStyle = fog; c.fillRect(-V.w/2, at(seen - .1), V.w, V.h)
  }
  v.people.forEach((p, i) => {
    const lag = b && m.p < 1 ? route(a, b, clamp(m.p - i*.06)) : here, step = b && m.p > 0 && m.p < 1
    const x = lag[0] - 76 - i*34, y = lag[1] + 36 + (i%2)*5
    if (i === 0) glow(c, x + 12, y - 28, 70, '#ffd48a', .8)
    art.actor(c, images, { ...p, x: x + (m.fall ?? 0)*Math.sin(o.time*2 + i)*6, y, h: 76, lift: step ? Math.abs(Math.sin(v.clock*11 + i))*7 : 0, flip: true, dim: 0, focus: 0, alpha: 1 }, o.time)
  })
  art.vignette(c, V, .5)
  if (!m.empty) {
    c.globalAlpha = m.show ?? 1; hud(c, V, v)
    const name = 'T' + m.tier + '　' + tier.name + '　' + Math.round(m.y) + 'F', x = -V.w/2 + 150
    plate(c, x, -V.floor + 40, 252, 40, { edge: tier.color, fill: 'rgba(6,12,18,.84)', radius: 5 }); text(c, name, x, -V.floor + 41, 20); c.globalAlpha = 1
  }
}
const route = ([x0, y0], [x1, y1], p) => { const u = 1 - p, my = (y0 + y1)/2; return [u*u*u*x0 + 3*u*u*p*x0 + 3*u*p*p*x1 + p*p*p*x1, u*u*u*y0 + 3*u*u*p*my + 3*u*p*p*my + p*p*p*y1] }
function trail(c, a, b, color, walked, time) {
  const my = (a[1] + b[1])/2, draw = () => { c.beginPath(); c.moveTo(a[0], a[1] + 34); c.bezierCurveTo(a[0], my, b[0], my, b[0], b[1] - 36); c.stroke() }
  c.save(); c.strokeStyle = color; c.lineCap = 'round'
  c.lineWidth = 2.4; c.setLineDash([2, 10]); draw()
  if (walked) { c.setLineDash([walked*230, 999]); c.lineWidth = 4; draw(); c.globalAlpha *= .35; c.lineWidth = 11; draw() }
  c.restore()
  if (time !== null) for (const k of [0, .5]) { const [x, y] = route(a, b, (time*.42 + k)%1*.62 + .2); glow(c, x, y, 15, color, .9) }
}
function node(c, V, v, { n, f, i, x, y, clear, tier, o }) {
  const m = v.map, passed = m.path[f] === i, now = f === m.floor && i === m.at, open = f === m.floor + 1 && m.goal === undefined && nextNodes(m).some(([j]) => j === i)
  const hot = m.hover === i && f === m.floor + 1, tone = n.k === 'elite' ? '#ffb36b' : n.k === 'boss' ? '#ff7f8f' : tier.color
  const goal = f === m.floor + 1 && m.goal === i, gone = f <= m.floor && !passed
  c.save(); c.globalAlpha *= gone ? .3 : 1; c.translate(x, y)
  art.poly(c, [[-58, 30], [58, 30], [44, 46], [12, 60], [-22, 52], [-48, 44]], '#0a1219', '#5f778a66', 1.2)
  line(c, -56, 30, 56, 30, open || now || goal ? tone : '#6d8495', 2)
  if (clear < .3) { text(c, '？', 0, 0, 26, '#8fa3b8'); c.restore(); return }
  if (open) glow(c, 0, 0, hot ? 96 : 70, tone, hot ? .75 : .34 + (o.calm ? 0 : .12*Math.sin(o.time*3)))
  if (goal && m.pulse) glow(c, 0, 0, 60 + 120*m.pulse, tone, .8*(1 - m.pulse))
  const r = 29*(hot ? 1.12 : 1)
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = now || goal ? '#123038' : '#0d1722'; c.fill()
  c.strokeStyle = open || now || goal ? tone : '#71879a'; c.lineWidth = open || now || goal ? 3 : 1.6; c.stroke()
  icon(c, n.k, 0, 0, 34, passed && !now ? '#9db3bf' : '#fff')
  text(c, KIND[n.k], 42, -2, 18, open || now || goal ? '#fff' : '#b4c4d0', { align: 'left', font: art.sans, stroke: 5 })
  if (passed && f < m.floor) { c.beginPath(); c.arc(22, -20, 10, 0, 7); c.fillStyle = tier.color; c.fill(); c.strokeStyle = '#08222a'; c.lineWidth = 2.6; c.stroke(new Path2D('M17 -20l4 4l6 -8')) }
  ;(m.pins[key(f, i)] ?? []).forEach((id, k) => {
    const p = find(v, id), fall = v.pinDrop?.id === id && v.pinDrop.key === key(f, i) ? v.pinDrop.p : 1, px = 8 + k*32, py = -48 - (1 - out(fall))*90
    c.save(); c.globalAlpha *= clamp(fall*3); art.poly(c, [[px - 6, py + 10], [px + 6, py + 10], [px, py + 21]], p.color)
    c.beginPath(); c.arc(px, py, 13, 0, 7); c.fillStyle = p.color; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke()
    text(c, p.name[0], px, py + 1, 15, '#0b1420', { font: art.sans }); c.restore()
  })
  c.restore()
}
function shaft(c, V, tier, y, alpha) {
  c.save(); c.globalAlpha = alpha
  const g = c.createLinearGradient(0, -V.floor, 0, V.h - V.floor); g.addColorStop(0, art.TIERS[1] === tier ? '#16424a' : tier.deep); g.addColorStop(.6, tier.deep); g.addColorStop(1, '#04070c')
  c.fillStyle = g; c.fillRect(-V.w/2, -V.floor, V.w, V.h)
  for (const [depth, base, shade] of [[.45, .3, '#0c2027'], [.75, .385, '#081419'], [1.15, .455, '#03070b']]) for (const side of [-1, 1]) {
    const off = y*STEP*depth, first = Math.floor((off - V.floor)/70) - 1, points = [[side*V.w/2, -V.floor - 160]]
    for (let k = first; k < first + V.h/70 + 5; k++) { const r = rng(Math.abs(k)*31 + 7 + side + Math.round(depth*100)); points.push([side*(V.w*base - r()*66 - (k%3 ? 0 : 24)), k*70 - off - V.floor*0]) }
    points.push([side*V.w/2, V.h])
    art.poly(c, points, shade, tier.color + (depth > 1 ? '40' : '1c'), 2)
    for (let k = first; k < first + V.h/70 + 4; k++) if (k%5 === 0) { const r = rng(Math.abs(k)*17 + 3 + side); art.crystal(c, side*(V.w*base - 26 - r()*18), k*70 - off + 24, (24 + r()*26)*depth, tier.color, -side*(.9 + r()*.5)) }
  }
  c.restore()
}

// ---- ホロウの持ち物（淵遺物・魔力負荷） ----
export function hud(c, V, v, load = v.state.load, shown = v.state.relics.length) {
  const x = V.w/2 - 170, y = -V.floor + 40, limit = 30
  c.save(); plate(c, x, y, 300, 40, { edge: '#6f8fa0', fill: 'rgba(6,12,18,.84)', radius: 5 })
  text(c, '魔力負荷', x - 138, y + 1, 15, '#c4d4de', { align: 'left', font: art.sans })
  c.fillStyle = '#ffffff1c'; c.fillRect(x - 66, y - 5, 120, 10)
  c.fillStyle = load > 21 ? '#ff8f8f' : sea; c.fillRect(x - 66, y - 5, 120*load/limit, 10)
  for (const mark of [8, 15, 22]) line(c, x - 66 + 120*mark/limit, y - 9, x - 66 + 120*mark/limit, y + 9, '#dbe7ee', 1.4)
  text(c, Math.round(load), x + 76, y + 1, 19, '#fff', { font: art.serif })
  jewel(c, x + 110, y, 11, '#e2556b'); text(c, shown, x + 134, y + 1, 18, '#fff', { font: art.serif })
  c.restore()
}

// 魔素だまりの晶洞。声に合わせて脈打つ。
export function pool(c, V, v, o, p = 1) {
  const x = 292*v.spread, beat = o.calm ? .5 : (1 + Math.sin(o.time*2.2))/2
  c.save(); c.globalAlpha = p
  glow(c, x, -110, 300, TIERS[v.place[1]].color, .42 + .2*beat)
  for (const [dx, h, lean] of [[-86, 130, -.35], [84, 150, .3], [-38, 220, -.12], [44, 250, .1], [0, 330, 0]]) art.crystal(c, x + dx, 6, h, TIERS[v.place[1]].color, lean)
  if (!o.calm) for (let i = 0; i < 3; i++) { const k = (o.time*.32 + i/3)%1; c.globalAlpha = p*(1 - k)*.5; c.strokeStyle = '#d8ffff'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, -150, 60 + k*210, 34 + k*120, 0, 0, 7); c.stroke() }
  c.restore()
}

export const enterMap = (map, title) => ({
  name: '縦穴へ', dur: 2.8, sounds: [[.1, 'low']],
  pose(v, t) {
    v.speech = v.tell = v.roll = v.ask = null; v.clock = t
    if (t < .9) { v.iris = 1 - glide(t, .1, .85); v.onStage = v.state.screen !== 'map'; return }
    v.state = { ...v.state, screen: 'map', title: null }; v.title = null
    v.map = { ...map, y: map.floor - 1.6*(1 - glide(t, .9, 2.6)) }; v.iris = glide(t, .95, 1.8)
  },
  over(c, V, v, t, o, images) { if (t >= .9 && v.onStage === undefined) paintMap(c, images, V, v, o) },
  apply(s) { s.speech = s.tell = s.roll = s.ask = s.card = s.event = null; s.screen = 'map'; s.map = structuredClone(map); s.title = null; s.dark = 0; s.spot = null; s.foes = []; s.order = null; s.mode = 'hollow' },
  log: [['sys', title]]
})
export const pin = (id, k) => ({ name: '推薦', dur: .7, sounds: [[.3, 'chime']],
  pose(v, t) { const pins = structuredClone(v.map.pins); for (const q in pins) pins[q] = pins[q].filter(x => x !== id); (pins[k] ??= []).push(id); v.map.pins = pins; v.pinDrop = { id, key: k, p: span(t, 0, .5) }; v.clock = t },
  apply(s) { for (const q in s.map.pins) s.map.pins[q] = s.map.pins[q].filter(x => x !== id); (s.map.pins[k] ??= []).push(id) },
  log: [['pin', id]] })

// 選んだ道を歩いて降り、着いたマスの光へ寄って、その場面を開く。
export const descend = (s, goal) => {
  const floor = s.map.floor + 1, kind = s.map.rows[floor - s.map.first].nodes[goal].k, open = scene(['hollow', s.map.tier], [KIND[kind], floor + 'F'])
  const WALK = 1.7, IN = 2.35
  return {
    name: '降下', dur: IN + 2.6, sounds: [[0, 'move'], [WALK, 'chime']],
    pose(v, t, o) {
      v.clock = t; v.speech = v.tell = null
      if (t < IN) {
        const p = glide(t, .1, WALK)
        v.map.goal = goal; v.map.p = p; v.map.y = s.map.floor + p; v.map.pulse = span(t, WALK, IN)
        const n = v.map.rows[floor - v.map.first].nodes[goal]
        v.irisAt = [nodeX(n), -v.V.floor*.5]; v.iris = 1 - glide(t, WALK, IN - .05)
      } else { v.onStage = true; open.pose(v, t - IN + .9 + .1, o); v.event = kind }
    },
    top(c, V, v, t) { if (t >= IN) open.top(c, V, v) },
    apply(n) { open.apply(n); n.map.floor = floor; n.map.at = goal; n.map.path[floor] = goal; n.map.y = floor; n.event = kind; n.chosen = false; n.mode = 'hollow' },
    log: [['sys', floor + 'F ' + KIND[kind] + ' へ']]
  }
}
export const backToMap = () => ({ name: '地図へ', dur: 1.7,
  pose(v, t) { v.clock = t; if (t < .75) { v.speech = v.tell = null; v.iris = 1 - glide(t, 0, .7); return } v.state = { ...v.state, screen: 'map', title: null }; v.title = null; v.toMap = true; v.iris = glide(t, .8, 1.6) },
  over(c, V, v, t, o, images) { if (v.toMap) paintMap(c, images, V, v, o) },
  apply(n) { n.speech = n.tell = n.roll = n.ask = n.card = n.event = null; n.screen = 'map'; n.title = null } })

// 結晶が集まって遺物になる。負荷の増えかたも同じ場面で見せる。
export const relic = (s, { name, rank, body, load, color }) => ({
  name: '淵遺物', text: name + body, dur: 3.6, sounds: [[1.25, 'relic']],
  pose(v, t) { v.speech = v.tell = v.roll = v.ask = null; relax(v, t); v.hudLoad = mix(s.load, s.load + load, glide(t, 2.4, 3.1)) },
  over(c, V, v, t, o) { relicCard(c, V, { name, rank, body, load, color }, t, o) },
  apply(n) { n.speech = n.tell = n.roll = n.ask = null; n.load += load; n.relics.push({ name, rank, color }); n.card = { relic: { name, rank, body, load, color } } },
  log: [['relic', name, load]]
})
export function relicCard(c, V, { name, rank, body, load, color }, t, o, fade = 1) {
  const y = -V.floor*.62, k = glide(t, 0, .4)
  c.save(); c.globalAlpha = k*.78*fade; c.fillStyle = '#03060b'; c.fillRect(-V.w/2, -V.floor, V.w, V.h); c.restore()
  const born = 1.3, r = rng(12)
  if (t < born + .1) for (let i = 0; i < 26; i++) {
    const a = r()*6.283, d = 190 + r()*260, p = glide(t, .1 + r()*.3, born), q = 1 - p
    c.save(); c.globalAlpha = Math.min(1, t*3); c.translate(Math.cos(a + q*1.6)*d*q, y + Math.sin(a + q*1.6)*d*q*.8); c.rotate(a + q*4); art.poly(c, [[0, -11], [7, 2], [-6, 9]], i%3 ? color : '#fff'); c.restore()
  }
  const g = out(span(t, born - .1, born + .35))*fade
  if (g > 0) {
    glow(c, 0, y, 250, color, .55*g)
    if (!o.calm) for (let i = 0; i < 12; i++) { const a = i*Math.PI/6 + t*.08; c.save(); c.globalAlpha = .13*g; c.globalCompositeOperation = 'lighter'; art.poly(c, [[0, y], [Math.cos(a - .07)*290, y + Math.sin(a - .07)*290], [Math.cos(a + .07)*290, y + Math.sin(a + .07)*290]], color); c.restore() }
    jewel(c, 0, y, 72*mix(1.35, 1, g), color, { dim: g })
    if (o.fx) art.sparks(c, 0, y, span(t, born, born + .9) || 1, color, Math.round(30*o.fx), 270)
  }
  const w = glide(t, born + .25, born + .6)*fade
  c.save(); c.globalAlpha = w
  text(c, name, 0, y + 118, 40, '#fff', { stroke: 6 })
  text(c, 'ランク ' + rank, 0, y - 104, 19, color, { font: art.sans, stroke: 4 })
  text(c, body, 0, y + 162, 21, '#e4edf2', { font: art.sans, weight: 600, stroke: 5 })
  text(c, '魔力負荷 ＋' + load, 0, y + 200, 19, '#ffc58f', { font: art.sans, stroke: 5 })
  c.restore()
}

export const nextTier = (s, map) => ({
  name: '次の層へ', dur: 4.6, sounds: [[0, 'low'], [2.6, 'good']],
  pose(v, t) {
    v.clock = t; v.map = { ...v.map, y: mix(s.map.floor, map.floor, glide(t, .2, 3.6)), blend: glide(t, 1.1, 2.7), empty: true, fall: 1 - glide(t, 2.8, 3.6), at: 99, goal: undefined, partyX: nodeX(s.map.rows[s.map.floor - s.map.first].nodes[s.map.at])*(1 - glide(t, .1, 1.2)) }
    if (t > 3.6) v.map = { ...map, y: map.floor, show: glide(t, 3.6, 4.4) }
    v.title = { name: 'T' + map.tier + '　' + TIERS[map.tier].name, sub: map.first + 'F 〜 ' + (map.first + 9) + 'F', p: pulse(t, 2.1, 2.6, 4, 4.5), line: span(t, 2.1, 2.7), corner: 0, hollow: true }
    v.mapTitle = v.title; v.title = null
  },
  over(c, V, v, t) {
    c.save(); c.globalCompositeOperation = 'lighter'; const k = pulse(t, .3, 1, 2.6, 3.5), r = rng(9)
    for (let i = 0; i < 26; i++) { const x = (r() - .5)*V.w, p = (r() + t*(1 + r()))%1; c.globalAlpha = k*.3; line(c, x, V.h - V.floor - p*V.h*1.3, x, V.h - V.floor - p*V.h*1.3 + 110, i%2 ? '#dff' : TIERS[map.tier].color, 1.6) }
    c.restore()
    const q = v.mapTitle; c.save(); c.globalAlpha = q.p; const y = -V.floor*.78, col = TIERS[map.tier].color
    text(c, q.name, 0, y, 46, ivory, { stroke: 7 }); const w = 280*out(q.line)
    for (const d of [-1, 1]) { line(c, -w, y + d*46, w, y + d*46, col, 1.6); diamond(c, 0, y + d*46, 6, col) }
    text(c, q.sub, 0, y + 76, 21, col, { font: art.sans, stroke: 5 }); c.restore()
  },
  apply(n) { n.map = structuredClone(map) },
  log: [['sys', 'T' + map.tier + ' ' + TIERS[map.tier].name + ' へ']]
})

// ---- 遠征の記録 ----
export const expeditionEnd = run => ({
  name: '遠征の記録', dur: 7.5, text: run.cards.map(q => q[1] + q[2]).join(''), sounds: [[.2, 'low'], [4.4, 'good']],
  pose(v, t) { if (t < .5) { v.iris = 1 - glide(t, 0, .45); return } v.toEnd = true; v.iris = glide(t, .5, 1); v.run = run; v.end = t - .5; v.speech = v.tell = v.title = null },
  apply(s) { s.speech = s.tell = s.roll = s.ask = s.card = s.event = s.title = null; s.screen = 'end'; s.run = run },
  log: [['sys', '--- 遠征終了：到達 ' + run.floor + 'F ---']]
})
export function paintEnd(c, images, V, v, o) {
  const run = v.run ?? v.state.run, t = v.end, top = -V.floor + 96, bottom = V.h - V.floor - 46, u = (bottom - top)/50, x = -V.w/2 + 200
  c.fillStyle = '#060a10'; c.fillRect(-V.w/2, -V.floor, V.w, V.h)
  TIERS.slice(1).forEach((q, i) => {
    const y = top + i*10*u, reach = run.floor > i*10
    const g = c.createLinearGradient(x - 90, 0, x + 170, 0); g.addColorStop(0, q.deep); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(-V.w/2, y, 520, 10*u - 3)
    text(c, 'T' + (i + 1), -V.w/2 + 40, y + 5*u - 10, 23, reach ? q.color : '#7d8b98'); text(c, reach ? q.name : '未踏', -V.w/2 + 40 - 18, y + 5*u + 16, 14, reach ? '#dfe9ee' : '#8b98a4', { align: 'left', font: art.sans })
  })
  const now = run.floor*glide(t, .5, 3.7), px = f => x + 34*Math.sin(f*.9) + 16*Math.sin(f*2.3), py = f => top + f*u
  c.save(); c.lineJoin = 'round'
  for (const [w, a] of [[10, .2], [3.4, 1]]) { c.globalAlpha = a; c.strokeStyle = '#ffd994'; c.lineWidth = w; c.beginPath(); for (let f = 0; f <= now; f += .25) f ? c.lineTo(px(f), py(f)) : c.moveTo(px(0), py(0)); c.stroke() }
  c.restore()
  glow(c, px(now), py(now), 56, '#ffd994', .9)
  let low = -1e9
  for (const [f, k, label] of run.marks) {
    const p = out(span(now, f, f + 1.6)); if (now < f) continue
    const X = px(f), Y = py(f), side = low = Math.max(low + 24, Y), tone = k === 'fall' ? '#ff9b9b' : k === 'elite' || k === 'boss' ? '#ffb36b' : sea
    c.save(); c.globalAlpha = p; c.translate(X, Y); c.scale(p, p); c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fillStyle = '#0d1722'; c.fill(); c.strokeStyle = tone; c.lineWidth = 2; c.stroke(); icon(c, k === 'fall' ? 'battle' : k, 0, 0, 16, '#fff', 2.2); c.restore()
    c.save(); c.globalAlpha = p; line(c, X + 14, Y, x + 72, side, tone + '88', 1.2); text(c, f + 'F　' + label, x + 80, side, 16, '#e4edf2', { align: 'left', font: art.sans, stroke: 4 }); c.restore()
  }
  const head = glide(t, 0, .5), R = V.w/2 - 40, W = Math.min(430, V.w*.42)
  c.save(); c.globalAlpha = head
  text(c, run.title, -V.w/2 + 24, -V.floor + 44, 30, ivory, { align: 'left' })
  text(c, Math.round(now) + 'F', R, -V.floor + 64, 66, '#fff', { align: 'right' }); text(c, '到達', R - 150, -V.floor + 74, 20, sea, { align: 'right', font: art.sans })
  c.restore()
  const free = bottom - (-V.floor + 128), hh = Math.min(118, (free - 96)/run.cards.length - 12)
  run.cards.forEach(([id, label, body], i) => {
    const p = out(span(t, 3.9 + i*.45, 4.4 + i*.45)); if (!p) return
    const a = find(v, id), y = -V.floor + 128 + hh/2 + i*(hh + 12)
    c.save(); c.globalAlpha = p; c.translate((1 - p)*60, 0)
    plate(c, R - W/2, y, W, hh, { edge: a.color, fill: 'rgba(14,22,32,.94)' })
    face(c, images, a, R - W + 56, y, 38)
    text(c, a.name, R - W + 112, y - 32, 17, a.color, { align: 'left', font: art.sans }); text(c, label, R - W + 112, y - 3, 25, '#fff', { align: 'left' }); text(c, body, R - W + 112, y + 30, 17, '#d3dfe7', { align: 'left', font: art.sans, weight: 600 })
    c.restore()
  })
  const q = glide(t, 5.4, 5.9), Y = bottom - 26
  c.save(); c.globalAlpha = q; text(c, '入手した淵遺物', R - W, Y - 40, 16, '#c4d4de', { align: 'left', font: art.sans })
  run.relics.forEach((color, i) => { const p = out(span(t, 5.4 + i*.1, 5.8 + i*.1)); jewel(c, R - W + 24 + i*50, Y, 19*p + .1, color, { dim: p }) })
  c.restore()
}
