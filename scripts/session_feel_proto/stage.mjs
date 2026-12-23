// 状態と時刻から1枚を描く。clip は状態を変えず、その時刻の見え方だけを動かす。
import { clamp, gaugeParts, glide, mix, out, pulse, span } from './core.mjs'
import * as art from './art.mjs'
import { clueCard } from './clips.mjs'
import { hud, paintEnd, paintMap, pool, relicCard } from './hollow.mjs'
const { text, plate, diamond, line, glow, gold, ivory } = art

export function measure(width, height) {
  const s = Math.min(width/1000, height/700)
  const h = height/s
  return { s, w: width/s, h, floor: h*.8 }
}

export const REACTS = { surprise: '驚き', laugh: '笑い', think: '思案', agree: '賛成', sweat: '冷や汗', anger: '怒り' }
export const REACT_TIME = 1.6

export function rollTimes(count) {
  const settle = Array.from({ length: count }, (_, i) => 1.25 + i*.32)
  const level = settle.at(-1) + .4, verdict = level + .6
  return { settle, level, verdict, end: verdict + 1 }
}
export const groupTimes = count => {
  const settle = Array.from({ length: count }, (_, i) => 1.15 + i*.5)
  return { settle, verdict: settle.at(-1) + .5, end: settle.at(-1) + 1.4 }
}

export function view(state, V, time, o) {
  const spread = Math.min(1, V.w/1000)
  const seen = p => ({ ...p, x: p.x*spread, y: p.y ?? 0, seed: p.look[0]*3 + p.look[1]*.01, alpha: 1, lift: 0, lean: 0, dim: 0, focus: 0, still: o.calm })
  const v = { V, state, time, spread, place: state.place, cam: { x: 0, y: 0, z: 1 }, people: state.people.map(seen), foes: state.foes.map(seen),
    speech: state.speech && { ...state.speech, p: 1 }, tell: state.tell && { text: state.tell, p: 1 }, ask: state.ask && { ...state.ask, p: 1 },
    roll: state.roll && { ...state.roll, t: 99 }, gm: o.gm, event: state.event, title: state.title && { ...state.title, corner: 1, p: 1 }, dark: state.dark, card: state.card, spot: state.spot, spotP: state.spot ? 1 : 0,
    iris: 1, shake: 0, reacts: [], order: state.order && { ids: state.order, p: 1 }, map: { ...state.map, y: state.map.floor, p: 0 }, end: 99, hud: 1 }
  attend(v, state, 1)
  return v
}
export const find = (v, id) => [...v.people, ...v.foes].find(a => a.id === id)

// 話し手・判定する人へ視線を集める。k は寄り具合。
export function attend(v, state, k) {
  const id = state.speech?.id ?? (state.ask?.ids.length === 1 ? state.ask.ids[0] : state.roll?.ids.length === 1 ? state.roll.ids[0] : null)
  const a = id && find(v, id)
  if (!a) return
  for (const b of [...v.people, ...v.foes]) b.dim = Math.max(b.dim, b === a ? 0 : .34*k)
  a.focus = Math.max(a.focus, k)
  v.cam.x += a.x*.1*k; v.cam.z += .035*k
}

const motion = {
  surprise: (a, t) => { a.lift += Math.abs(Math.sin(span(t, 0, .4)*Math.PI))*26 },
  laugh: (a, t) => { a.lift += Math.abs(Math.sin(t*15))*6*(1 - span(t, .9, 1.4)) },
  think: (a, t) => { a.lean += .05*pulse(t, 0, .3, 1.2, 1.6) },
  agree: (a, t) => { a.stretch = -.035*Math.abs(Math.sin(span(t, .05, .75)*Math.PI*2)) },
  sweat: (a, t) => { a.lean -= .045*pulse(t, 0, .15, 1.1, 1.6) },
  anger: (a, t) => { a.x += Math.sin(t*55)*4*(1 - span(t, .2, .7)) },
}
function mark(c, kind, r) {
  c.strokeStyle = c.fillStyle = '#2b2117'; c.lineWidth = 3.4; c.lineCap = c.lineJoin = 'round'
  const path = d => c.stroke(new Path2D(d))
  if (kind === 'surprise') text(c, '！', 0, 1, r*1.35, '#a93226')
  if (kind === 'think') for (const x of [-10, 0, 10]) { c.beginPath(); c.arc(x, 1, 3.2, 0, 7); c.fill() }
  if (kind === 'laugh') { path('M-12 -3Q-8 -10 -4 -3M4 -3Q8 -10 12 -3'); path('M-8 5Q0 15 8 5Z') }
  if (kind === 'agree') { c.strokeStyle = '#1f7a5a'; path('M-10 0L-3 8L11 -8') }
  if (kind === 'sweat') { c.fillStyle = '#3f8fcf'; c.fill(new Path2D('M0 -12Q10 2 6 8A7 7 0 0 1 -6 8Q-10 2 0 -12')) }
  if (kind === 'anger') { c.strokeStyle = '#b5302a'; path('M-11 -4H-4V-11M4 -11V-4H11M11 4H4V11M-4 11V4H-11') }
}

// 記録へ進む演出は地図からも始まるので、行き先を先に見る。
export const screenOf = (state, v) => v.toEnd || state.screen === 'end' ? 'end' : state.screen === 'map' && !v.onStage ? 'map' : 'stage'

export function paint(c, images, width, height, dpr, state, clip, t, o) {
  const V = measure(width, height), v = view(state, V, o.time, o)
  clip?.pose?.(v, t, o)
  for (const r of o.reacts ?? []) v.reacts.push(r)
  for (const r of v.reacts) { const a = find(v, r.id); if (a && r.t >= 0) motion[r.kind](a, r.t) }
  c.setTransform(dpr*V.s, 0, 0, dpr*V.s, dpr*width/2, dpr*V.s*V.floor)
  c.globalAlpha = 1; c.filter = 'none'; c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#05070e'; c.fillRect(-V.w/2, -V.floor, V.w, V.h)
  const screen = screenOf(state, v)
  if (screen === 'end') paintEnd(c, images, V, v, o)
  else if (screen === 'map') paintMap(c, images, V, v, o)
  else paintStage(c, images, V, v, clip, t, o)
  card(c, V, v, clip, t, o)
  clip?.over?.(c, V, v, t, o, images)
  if (screen !== 'end') talkLayer(c, images, V, v, screen === 'map' || v.state.screen === 'map', o.talks ?? [])
  if (v.iris < 1) iris(c, V, v)
  clip?.top?.(c, V, v, t, o, images)
}

function paintStage(c, images, V, v, clip, t, o) {
  const calm = o.calm, cam = v.cam, shake = v.shake*o.fx
  c.save()
  if (shake) c.translate(Math.sin(t*71)*shake, Math.cos(t*53)*shake*.6)
  art.backdrop(c, images, V, v.place, cam, o.time, calm)
  if (v.event === 'pool') pool(c, V, v, o)
  const depth = [...v.people, ...v.foes].sort((a, b) => a.y - b.y)
  c.save()
  c.translate(0, -V.h*.3); c.scale(cam.z, cam.z); c.translate(-cam.x, V.h*.3 - cam.y)
  clip?.back?.(c, V, v, t, o, images)
  for (const a of depth) {
    a.shatter > 0 ? art.shatter(c, images, a, a.shatter, o.fx ? 1 : .4) : art.actor(c, images, a, o.time)
  }
  if (!v.state.order && !v.tell) for (const a of depth) if (a.alpha > .6 && !a.shatter) nameTag(c, a)
  clip?.world?.(c, V, v, t, o, images)
  if (v.roll) dice(c, v)
  // 振るのを待っている人の頭上でダイスを回し、誰の番かを全員に見せる。
  if (v.ask) for (const id of v.ask.ids) { const a = find(v, id), k = calm ? 0 : o.time; c.save(); c.globalAlpha = v.ask.p; art.die(c, a.x, a.y - a.h - 38 - Math.sin(k*2.4)*5, 34, 5, k*.22, .5, v.place[0] === 'hollow' ? HOLLOW_DICE : undefined); c.restore() }
  c.restore()
  if (!calm) art.motes(c, V, o.time, v.place[0] === 'hollow' ? art.TIERS[v.place[1]].color : v.place[0] === 'ruin' ? '#a8f4ee' : '#ffe0a0', Math.round(30*o.fx))
  art.vignette(c, V)
  if (v.dark > 0) darkness(c, V, v)
  c.restore()
  for (const a of depth) a.top = (a.y - a.h - a.lift - cam.y + V.h*.3)*cam.z - V.h*.3, a.sx = (a.x - cam.x)*cam.z
  if (v.tell) art.narration(c, V, v.tell.text, v.tell.p)
  const board = v.roll ?? v.ask
  if (board) check(c, V, v, board)
  if (v.order) orderStrip(c, images, V, v)
  for (const r of v.reacts) {
    const a = find(v, r.id)
    if (!a || r.t < 0 || r.t > REACT_TIME) continue
    const k = pulse(r.t, 0, .16, 1.25, 1.6)
    c.save(); c.translate(a.sx + a.h*.27, a.top + (v.speech || o.talks?.length ? 52 : 4) - 10*out(span(r.t, 0, .3))); c.scale(.6 + .4*k, .6 + .4*k); c.globalAlpha = k
    c.beginPath(); c.arc(0, 0, 25, 0, 7); c.moveTo(-14, 17); c.lineTo(-24, 32); c.lineTo(-2, 24); c.fillStyle = '#fbf3df'; c.fill()
    c.beginPath(); c.arc(0, 0, 25, 0, 7); c.strokeStyle = a.color ?? gold; c.lineWidth = 2.6; c.stroke()
    mark(c, r.kind, 22); c.restore()
  }
  if (v.title) title(c, V, v.title)
  if (v.place[0] === 'hollow' && !board && !v.order) hud(c, V, v, v.hudLoad)
}
// 発言。舞台の進行とは別に重ね、攻撃や判定を止めない。新しい発言を人物の近くに、古い発言を上に置く。
function talkLayer(c, images, V, v, onMap, talks) {
  const items = [...(v.speech ? [{ ...v.speech, alpha: v.speech.fade ?? 1 }] : []), ...talks.toReversed()], said = items.filter(q => q.id), tale = items.find(q => !q.id)
  if (tale && !v.tell) { c.save(); c.globalAlpha = tale.alpha; art.narration(c, V, tale.text, tale.p); c.restore() }
  if (onMap) {
    let y = V.h - V.floor - (tale ? 190 : 24)
    said.slice(0, 3).forEach(q => {
      const a = find(v, q.id), lines = art.paper(c, q.text, 380), h = Math.max(62, lines.length*30 + 26); y -= h
      c.save(); c.globalAlpha = q.alpha*clamp(q.p*6); art.note(c, -V.w/2 + 92, y, lines, h, a); face(c, images, a, -V.w/2 + 52, y + h/2, 28); c.restore(); y -= 22
    })
    return
  }
  const top = -V.floor + (v.ask || v.roll ? 184 : 76), put = []
  for (const q of said) {
    const a = find(v, q.id); if (!a || put.some(b => b.q.id === q.id)) continue
    const box = art.bubbleBox(c, V, { x: a.sx, top: a.top }, q.text)
    for (const b of put) if (Math.abs(b.box.x - box.x) < (b.box.w + box.w)/2 + 10) box.y = Math.min(box.y, b.box.y - (b.box.h + box.h)/2 - 24)
    if (!put.length || box.y - box.h/2 > top) put.push({ q, a, box })
  }
  for (const { q, a, box } of put.reverse()) { c.save(); c.globalAlpha = q.alpha; art.bubble(c, V, { x: a.sx, top: a.top }, q.text, q.p, { name: a.name, color: a.color, box }); c.restore() }
}
// 読み物の札は、閉じるか次の場面へ進むまで残す。
function card(c, V, v, clip, t, o) {
  if (!v.card) return
  c.save(); const fade = clip ? 1 - glide(t, 0, .3) : 1
  if (fade > 0) v.card.relic ? relicCard(c, V, v.card.relic, 99, o, fade) : clueCard(c, V, v.card, 99, fade)
  c.restore()
}

function nameTag(c, a) {
  c.save(); c.globalAlpha *= 1 - a.dim
  c.font = '700 15px ' + art.sans
  const w = c.measureText(a.name).width + 24
  c.beginPath(); c.roundRect(a.x - w/2, a.y + 10, w, 24, 12); c.fillStyle = 'rgba(10,14,26,.84)'; c.fill()
  c.strokeStyle = a.color; c.lineWidth = 1.6; c.stroke()
  text(c, a.name, a.x, a.y + 23, 15, '#fff', { font: art.sans })
  c.restore()
}

function iris(c, V, v) {
  const [x, y] = v.irisAt ?? [0, -V.floor*.35], r = v.iris*Math.hypot(V.w, V.h)*.95
  c.save()
  const g = c.createRadialGradient(x, y, Math.max(0, r*.86), x, y, r + 1)
  g.addColorStop(0, 'transparent'); g.addColorStop(1, '#04060c')
  c.fillStyle = g; c.fillRect(-V.w/2, -V.floor, V.w, V.h)
  if (r > 4) { c.beginPath(); c.arc(x, y, r*.93, 0, 7); c.strokeStyle = gold; c.globalAlpha = .5*pulse(v.iris, .02, .1, .5, .9); c.lineWidth = 3; c.stroke() }
  c.restore()
}
function darkness(c, V, v) {
  c.save()
  const a = v.spot && find(v, v.spot), g = a ? c.createRadialGradient(a.x, -a.h*.55, 60, a.x, -a.h*.5, 260) : null
  if (g) { g.addColorStop(0, 'rgba(3,5,12,0)'); g.addColorStop(1, 'rgba(3,5,12,' + v.dark + ')') }
  c.fillStyle = g ?? 'rgba(3,5,12,' + v.dark + ')'; c.fillRect(-V.w/2 - 40, -V.floor - 40, V.w + 80, V.h + 80)
  if (a) { const q = c.createLinearGradient(0, -V.floor, 0, 0); q.addColorStop(0, 'rgba(255,236,190,.3)'); q.addColorStop(1, 'rgba(255,236,190,.04)'); c.globalCompositeOperation = 'lighter'; c.globalAlpha = v.spotP; art.poly(c, [[a.x - 26, -V.floor], [a.x + 26, -V.floor], [a.x + 130, 8], [a.x - 130, 8]], q) }
  c.restore()
}

// 場面名。中央で名乗り、左上の札へ収まる。
function title(c, V, q) {
  if (q.p <= 0) return
  const k = q.corner, hollow = q.hollow, color = hollow ? '#a9e9ea' : gold
  c.font = '700 48px ' + art.serif
  const full = c.measureText(q.name).width
  const s = mix(1, .44, k), x = mix(0, -V.w/2 + 26 + (full*.44)/2 + 18, k), y = mix(-V.floor*.68, -V.floor + 40, k)
  c.save(); c.globalAlpha = q.p*(q.dim ?? 1)
  if (k > .6) { c.save(); c.globalAlpha *= span(k, .6, 1); plate(c, x, y, full*.44 + 52, 40, { edge: color, fill: 'rgba(10,14,26,.8)', radius: 5 }); c.restore() }
  text(c, q.name, x, y + 1, 48*s, ivory, { stroke: k > .8 ? 0 : 6 })
  const w = (full/2 + 60)*out(q.line ?? 1)*(1 - k)
  if (w > 1) {
    for (const d of [-1, 1]) { line(c, -w, y + d*46, w, y + d*46, color, 1.6); diamond(c, 0, y + d*46, 6, color) }
    c.globalAlpha *= 1 - span(k, 0, .3)
    if (q.sub) text(c, q.sub, 0, y + 74, 21, color, { font: art.sans, weight: 600, stroke: 4 })
  }
  c.restore()
}

// 判定の掲示。頼まれた時から同じ物差しを出し、出目がそこへ入っていく。
function check(c, V, v, b) {
  // 非公開の目標と成否は、GM の画面だけに出す。
  const done = b.t !== undefined, hide = b.hidden && !v.gm, note = b.hidden && v.gm ? '（非公開）' : '', color = v.place[0] === 'hollow' ? '#8fe6ea' : gold
  const y = -V.floor + 112 + (1 - out(b.p ?? 1))*-60, names = b.ids.map(id => find(v, id)?.name)
  c.save(); c.globalAlpha *= b.p ?? 1
  if (b.ids.length > 1) {
    plate(c, 0, y - 22, 460, 72, { edge: color })
    text(c, '全員判定　' + b.skill + note, hide ? 0 : -60, y - 21, 26)
    if (!hide) text(c, '目標 ' + b.target, 160, y - 21, 22, color, { font: art.sans })
    const times = groupTimes(b.ids.length)
    if (done && b.t > times.verdict && !hide) {
      const n = b.results.filter(r => r.success).length, k = glide(b.t, times.verdict, times.verdict + .25)
      c.globalAlpha *= k; verdict(c, y + 46, n + ' / ' + b.results.length + ' 人 成功', n > 0, color, k)
    }
  } else {
    const result = done ? b.results[0] : null, n = b.dice, times = rollTimes(n)
    const parts = done ? gaugeParts(result) : [{ kind: 'die', n: 0, from: 0, to: n*6 + b.level }]
    const shown = done ? [...times.settle.map(s => span(b.t, s, s + .25)), span(b.t, times.level, times.level + .3)] : [0]
    const cross = done && result.success ? glide(b.t, times.level + .2, times.verdict) : 0
    art.gauge(c, y, parts, shown, { target: b.target, hidden: hide, color, reached: hide ? 0 : cross, label: names[0] + '　' + b.skill + '判定' + note, width: Math.min(560, V.w - 60) })
    if (done && !hide) { const k = glide(b.t, times.verdict, times.verdict + .25); if (k > 0) verdict(c, y + 104, result.success ? '成功' : '失敗', result.success, color, k) }
  }
  c.restore()
}
function verdict(c, y, label, good, color, k) {
  c.save(); c.globalAlpha *= k; c.translate(0, y); c.scale(mix(1.25, 1, out(k)), mix(1.25, 1, out(k)))
  c.font = '700 38px ' + art.serif
  const w = c.measureText(label).width + 90, tone = good ? color : '#9aa7bd'
  if (good) glow(c, 0, 0, w*.8, color, .5, 46)
  const g = c.createLinearGradient(-w/2, 0, w/2, 0); g.addColorStop(0, 'transparent'); g.addColorStop(.2, 'rgba(8,12,24,.92)'); g.addColorStop(.8, 'rgba(8,12,24,.92)'); g.addColorStop(1, 'transparent')
  c.fillStyle = g; c.fillRect(-w/2, -28, w, 56)
  for (const d of [-1, 1]) { line(c, -w/2 + 20, d*28, w/2 - 20, d*28, tone, 1.4); diamond(c, d*(w/2 - 24), 0, 7, tone) }
  text(c, label, 0, 1, 38, good ? '#fff' : '#d5dceb')
  c.restore()
}
const HOLLOW_DICE = { body: '#d7f3f2', pip: '#12444c', edge: '#5fb3b8' }
function dice(c, v) {
  const b = v.roll, hide = b.hidden && !v.gm, hollow = v.place[0] === 'hollow'
  const colors = hollow ? HOLLOW_DICE : undefined
  if (b.ids.length > 1) {
    const times = groupTimes(b.ids.length)
    b.ids.forEach((id, k) => {
      const a = find(v, id), r = b.results[k], s = times.settle[k]
      r.dice.forEach((n, i) => art.thrownDie(c, [a.x, -a.h*.5], [a.x + (i ? 27 : -27), a.y + 74], span(b.t, s - .9 + i*.08, s - .02 + i*.05), 38, n, i, colors))
      const p = glide(b.t, s, s + .2)
      if (p > 0) {
        c.save(); c.globalAlpha *= p; c.translate(a.x, a.y - a.h - 34)
        const good = r.success && !hide
        art.jewel(c, 0, 0, 30, hide ? '#6f7fa8' : good ? '#2fae8c' : '#5b6478', { number: r.total })
        if (!hide) text(c, good ? '成功' : '失敗', 48, 2, 18, good ? '#a8f5dc' : '#c9d2e2', { align: 'left', font: art.sans, stroke: 4 })
        c.restore()
      }
    })
    return
  }
  const a = find(v, b.ids[0]), times = rollTimes(b.dice)
  const x0 = a ? clamp(a.x*.45, -190, 190) : 0
  b.results[0].dice.forEach((n, i) => art.thrownDie(c, [a.x, -a.h*.55], [x0 + (i - (b.dice - 1)/2)*82, 84], span(b.t, times.settle[i] - 1, times.settle[i]), 54, n, i, colors))
}

export function face(c, images, a, x, y, r) {
  const img = art.figure(images, a.look), w = r*2.5, h = w*img.height/img.width
  c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#1a2338'; c.fill(); c.save(); c.clip(); c.drawImage(img, x - w/2, y - r*1.02, w, h); c.restore()
  c.strokeStyle = a.color ?? gold; c.lineWidth = Math.max(2, r*.1); c.stroke(); c.restore()
}
// 行動順。速度の大きい順に左から並ぶ。
function orderStrip(c, images, V, v) {
  const { ids, p } = v.order, step = 82, x0 = -(ids.length - 1)*step/2, y = -V.floor + 52
  c.save()
  c.globalAlpha = clamp(p*5); text(c, '行動順', x0 - 82, y, 18, ivory, { font: art.sans, stroke: 4 }); c.globalAlpha = 1
  ids.forEach((id, i) => {
    const a = find(v, id), k = out(span(p, i*.12, i*.12 + .45))
    if (!a || k <= 0) return
    const now = v.turn === id
    c.save(); c.globalAlpha *= k*(a.shatter ? .3 : !now && v.state.acted?.includes(id) ? .5 : 1); const yy = y - (1 - k)*30
    if (now) { glow(c, x0 + i*step, yy, 52, gold, .8); art.poly(c, [[x0 + i*step - 8, yy + 40], [x0 + i*step + 8, yy + 40], [x0 + i*step, yy + 32]], gold) }
    face(c, images, a, x0 + i*step, yy, now ? 32 : 28)
    art.jewel(c, x0 + i*step + 24, yy + 20, 15, a.side === 'enemy' ? '#d3455a' : '#2f8fe0', { number: a.speed })
    c.restore()
  })
  c.restore()
}
