// 場面のつなぎ目と、人物の芝居。make(引数) => clip。clip は進み終えたら apply で状態を1つ進める。
import { blows, check, clamp, glide, mix, out, pulse, span, wrap } from './core.mjs'
import * as art from './art.mjs'
import { attend, find, groupTimes, rollTimes } from './stage.mjs'
const { text, diamond, line, glow, plate, gold, ivory } = art

export const PLACES = { inn: ['宿場町ラドナ', '日暮れ'], road: ['星見の街道', '夜半'], ruin: ['沈んだ遺跡', '入口の広間'] }
const party = s => s.people.map(p => p.id)
export const talkTime = s => clamp(s.length/24, .6, 2.4)
const nameOf = (s, id) => [...s.people, ...s.foes].find(a => a.id === id)?.name ?? id
const clearTalk = s => { s.speech = s.tell = s.roll = s.ask = s.card = null }
const walk = (a, dx, k, t) => { a.x += dx*(1 - k); if (k < 1 && k > 0) { a.lift += Math.abs(Math.sin(t*9 + a.seed))*7; a.lean += Math.sin(t*9 + a.seed)*.018 } }

// ---- 探索 ----
export const scene = (to, [name, sub] = PLACES[to[0]]) => ({
  name: '場面転換', dur: 3.5, sounds: [[.2, 'move']],
  pose(v, t) {
    v.speech = v.tell = v.roll = v.ask = null; v.order = null
    if (t < 1) { v.iris = 1 - glide(t, .15, .95); v.people.forEach((a, i) => { a.x += 260*glide(t, 0, 1.1); a.lift += Math.abs(Math.sin(t*9 + i))*7 }); if (v.title) v.title.dim = 1 - span(t, 0, .4) }
    else {
      v.event = null; relax(v, 9)
      v.place = to; v.iris = glide(t, 1.7, 2.7)
      v.people.forEach((a, i) => walk(a, -330, out(span(t, 1.8 + i*.12, 3.1 + i*.12)), t))
      v.title = { name, sub, p: glide(t, 1, 1.3), line: span(t, 1, 1.5), corner: glide(t, 2.7, 3.3), hollow: to[0] === 'hollow' }
      v.titleOnTop = true
    }
  },
  apply(s) { clearTalk(s); s.place = to; s.screen = 'stage'; s.title = { name, sub, hollow: to[0] === 'hollow' }; s.dark = 0; s.spot = null; s.event = null },
  log: [['sys', '場面：' + name]],
  top: titleOnTop
})
// 名乗りは絞りの闇より手前に置く。
function titleOnTop(c, V, v) {
  const q = v.title
  if (!q || v.iris >= 1 || q.corner > 0 || !v.titleOnTop) return
  c.save(); c.globalAlpha = q.p
  const color = q.hollow ? '#a9e9ea' : gold, y = -V.floor*.68
  text(c, q.name, 0, y + 1, 48, ivory, { stroke: 6 })
  const w = (c.measureText(q.name).width/2 + 60)*out(q.line)
  for (const d of [-1, 1]) { line(c, -w, y + d*46, w, y + d*46, color, 1.6); diamond(c, 0, y + d*46, 6, color) }
  if (q.sub) text(c, q.sub, 0, y + 74, 21, color, { font: art.sans, weight: 600, stroke: 4 })
  c.restore()
}

export const speak = (id, message, reacts = []) => ({
  name: '発言', text: message, dur: Math.max(talkTime(message), reacts.length ? 1.9 : 0),
  pose(v, t) {
    const from = { ...v.cam }, dims = [...v.people, ...v.foes].map(a => [a, a.dim, a.focus])
    v.cam = { x: 0, y: 0, z: 1 }
    for (const [a] of dims) a.dim = a.focus = 0
    v.tell = v.roll = v.ask = null; v.speech = { id, text: message, p: span(t, 0, talkTime(message)) }
    attend(v, { speech: v.speech }, 1)
    const k = glide(t, 0, .35)
    for (const [a, dim, focus] of dims) { a.dim = mix(dim, a.dim, k); a.focus = mix(focus, a.focus, k) }
    v.cam = { x: mix(from.x, v.cam.x, k), y: 0, z: mix(from.z, v.cam.z, k) }
    const a = find(v, id); a.lift += Math.abs(Math.sin(t*10))*5*(1 - span(t, talkTime(message) - .2, talkTime(message)))
    for (const [who, kind, at] of reacts) v.reacts.push({ id: who, kind, t: t - at })
  },
  apply(s) { clearTalk(s); s.speech = { id, text: message } },
  log: [['say', id, message]]
})
// 話し終えたあとの余韻。寄りと吹き出しを引き、舞台を元へ戻す。
export const rest = () => ({ name: '余韻', dur: .5, quiet: true,
  pose(v, t) { relax(v, t); if (v.speech) v.speech.fade = 1 - glide(t, 0, .4) }, apply(s) { s.speech = null } })
export const tell = message => ({
  name: '語り', text: message, dur: talkTime(message),
  pose(v, t) { v.speech = v.roll = v.ask = null; v.tell = { text: message, p: span(t, 0, this.dur) }; relax(v, t) },
  apply(s) { clearTalk(s); s.tell = message },
  log: [['gm', message]]
})
// 前の話し手への寄りを、切らずに戻す。
export function relax(v, t) {
  const k = 1 - glide(t, 0, .4)
  for (const a of [...v.people, ...v.foes]) { a.dim *= k; a.focus *= k }
  v.cam.x *= k; v.cam.z = 1 + (v.cam.z - 1)*k
}

export const ask = (s, { ids, skill, target, hidden = false }) => {
  const level = s.people.find(p => p.id === ids[0]).skills[skill] ?? 0
  const q = { ids, skill, target, hidden, dice: 2, level }
  return {
    name: '判定依頼', dur: .7, sounds: [[0, 'chime']],
    pose(v, t) { v.speech = v.tell = v.roll = null; relax(v, t); v.ask = { ...q, p: glide(t, 0, .45) }; attend(v, { ask: q }, v.ask.p) },
    apply(n) { clearTalk(n); n.ask = q },
    log: [['sys', (ids.length > 1 ? '全員' : nameOf(s, ids[0])) + ' へ判定依頼：' + skill + (hidden ? '（目標は非公開）' : '　目標 ' + target)]]
  }
}
export const roll = (s, dice) => {
  const q = s.ask, results = q.ids.map((id, i) => check(dice[i], s.people.find(p => p.id === id).skills[q.skill] ?? 0, q.target))
  const board = { ...q, results }, single = q.ids.length === 1, times = single ? rollTimes(q.dice) : groupTimes(q.ids.length)
  return {
    name: '判定', dur: times.end, sounds: [[.15, 'dice'], [times.verdict, results.some(r => r.success) && !q.hidden ? 'good' : 'low']],
    pose(v, t) {
      v.ask = null; v.roll = { ...board, t }
      if (single) {
        const a = find(v, q.ids[0]), r = results[0], T = times.verdict
        a.lean += -.09*pulse(t, 0, .2, .3, .5); a.lift += 14*pulse(t, .18, .3, .32, .5)
        v.cam.z += .03*glide(t, times.level, T)
        if (!q.hidden && r.success) a.lift += Math.abs(Math.sin(span(t, T, T + .45)*Math.PI))*22
        if (!q.hidden && !r.success) v.reacts.push({ id: a.id, kind: 'sweat', t: t - T })
      } else q.ids.forEach((id, i) => { const a = find(v, id); a.lift += 16*pulse(t, times.settle[i] - .95, times.settle[i] - .8, times.settle[i] - .75, times.settle[i] - .5) })
    },
    world(c, V, v, t, o) {
      const T = times.verdict, a = single && find(v, q.ids[0])
      if (a && results[0].success && !q.hidden && t > T && t < T + .9) art.sparks(c, a.x, -a.h*.55, span(t, T, T + .9), v.place[0] === 'hollow' ? '#9ff3ee' : '#ffe29a', Math.round(26*o.fx), 190)
    },
    apply(n) { clearTalk(n); n.roll = board },
    log: q.ids.map((id, i) => ['dice', id, q.skill, results[i], q.hidden])
  }
}
export const clue = (title, body) => ({
  name: '手がかり', text: title + body, dur: 2.2, sounds: [[.25, 'chime']],
  pose(v, t) { v.speech = v.tell = v.roll = v.ask = null; relax(v, t) },
  apply(s) { clearTalk(s); s.clues.push({ title, body }); s.card = { title, body } },
  over(c, V, v, t) { clueCard(c, V, { title, body }, t) },
  log: [['clue', title, body]]
})
export function clueCard(c, V, { title, body }, t, fade = 1) {
  const k = out(span(t, .15, .6)), flip = Math.cos((1 - span(t, .35, .85))*Math.PI/2)
  c.save(); c.globalAlpha = k*.62*fade; c.fillStyle = '#04060c'; c.fillRect(-V.w/2, -V.floor, V.w, V.h); c.restore()
  c.save(); c.globalAlpha = k*fade; c.translate(0, -V.floor*.5 + (1 - k)*90); c.scale(Math.max(.02, flip), 1)
  glow(c, 0, 0, 380, '#ffe0a0', .3)
  const w = 520, lines = (c.font = '600 21px ' + art.sans, wrapOf(c, body, w - 90)), h = 150 + lines.length*34
  c.beginPath(); c.roundRect(-w/2, -h/2, w, h, 10); c.fillStyle = '#fbf3df'; c.fill()
  c.beginPath(); c.roundRect(-w/2 + 9, -h/2 + 9, w - 18, h - 18, 6); c.strokeStyle = '#b98f45'; c.lineWidth = 1.5; c.stroke()
  text(c, '手がかり', 0, -h/2 + 36, 16, '#7d5a1c', { font: art.sans })
  text(c, title, 0, -h/2 + 72, 30, '#2b2117')
  line(c, -90, -h/2 + 98, 90, -h/2 + 98, '#b98f45', 1.3); diamond(c, 0, -h/2 + 98, 5, '#b98f45')
  lines.forEach((s, i) => text(c, s, -w/2 + 45, -h/2 + 128 + i*34, 21, '#2b2117', { align: 'left', font: art.sans, weight: 600 }))
  c.restore()
}
const wrapOf = (c, s, w) => wrap(s, w, q => c.measureText(q).width, true)

export const quake = () => ({ name: '震動', dur: 1.3, sounds: [[0, 'low']],
  pose(v, t, o) { const k = pulse(t, 0, .08, .35, 1.2); v.shake = 11*k; v.people.forEach((a, i) => { a.lift += Math.abs(Math.sin(t*16 + i*2))*7*k; a.lean += Math.sin(t*21 + i)*.02*k*o.fx }) },
  over(c, V, v, t, o) { if (!o.fx) return; c.save(); c.fillStyle = 'rgba(190,175,150,.5)'; for (let i = 0; i < 26*o.fx; i++) { const x = ((i*173)%1000)/1000 - .5, p = clamp(t*1.1 - (i%7)*.09); if (p > 0) { c.globalAlpha = (1 - p)*.8; c.fillRect(x*V.w, -V.floor + p*V.floor*.9, 2 + i%3, 5 + i%6) } } c.restore() },
  log: [['sys', '演出：震動']] })
export const darken = on => ({ name: on ? '暗転' : '明転', dur: .9,
  pose(v, t) { v.dark = mix(v.state.dark, on ? .8 : 0, glide(t, 0, .8)); if (!on) v.spotP = 1 - glide(t, 0, .5) },
  apply(s) { s.dark = on ? .8 : 0; if (!on) s.spot = null }, log: [['sys', '演出：' + (on ? '暗転' : '明転')]] })
export const spotlight = id => ({ name: '注目', dur: .8,
  pose(v, t) { v.dark = mix(v.state.dark, .72, glide(t, 0, .5)); v.spot = id; v.spotP = glide(t, .25, .75) },
  apply(s) { s.dark = .72; s.spot = id }, log: [['spot', id]] })

// ---- 戦闘との行き来 ----
const FRONT = { ryuka: [-185, 16], mirei: [-392, 6], kai: [-292, -78] }
export const ambush = (foes, sub = '遺跡の番獣') => ({
  name: '戦闘突入', dur: 5.4, sounds: [[.1, 'low'], [1.5, 'clash'], [3, 'dice']],
  pose(v, t, o) {
    v.speech = v.tell = v.roll = v.ask = null; relax(v, t)
    v.shake = 9*pulse(t, 0, .1, .3, .9)
    const go = i => glide(t, 1.9 + i*.1, 2.9 + i*.1)
    for (const id of party(v.state)) v.reacts.push({ id, kind: 'surprise', t: t - .25 })
    v.people.forEach((a, i) => { const k = go(i), [x, y] = FRONT[a.id]; a.x = mix(a.x, x*v.spread, k); a.y = mix(a.y, y, k); a.h = mix(a.h, 218, k); a.flip = k > .5; if (k > 0 && k < 1) a.lift += Math.abs(Math.sin(t*11 + i))*9 })
    v.foes = foes.map((f, i) => {
      const k = glide(t, 1.9, 2.8 + i*.15), rise = glide(t, .45 + i*.2, 1.1 + i*.2)
      return { ...f, seed: i + 5, look: f.look, x: mix(300 + i*130, f.x, k)*v.spread, y: mix(-66, f.y, k), h: mix(f.h*.9, f.h, k), alpha: rise, dim: 1 - glide(t, 1.95, 2.6), lift: 0, lean: 0, focus: 0, still: o.calm }
    })
    v.cam.z = 1 + .1*pulse(t, .4, 1.5, 1.8, 2.6)
    v.order = { ids: order(v), p: span(t, 3.7, 4.9) }
    if (v.title) v.title.dim = 1 - glide(t, 1.4, 1.8)
    this.eyes = pulse(t, .7, 1.1, 1.9, 2.3)
  },
  back(c, V, v, t) { for (const f of v.foes) glow(c, f.x, f.y - f.h*.5, f.h*.72, '#c8402f', .62*f.dim*f.alpha) },
  world(c, V, v, t) {
    v.foes.forEach((f, i) => { if (i === 0) for (const d of [-.155, -.023]) glow(c, f.x + d*f.h, f.y - f.h*.716, 26, '#ffd36b', this.eyes) })
    // 速度の宝石。敷居のない順に確定し、上の行動順へ並ぶ。
    ;[...v.people, ...v.foes].forEach((a, i) => {
      const k = glide(t, 3 + i*.06, 3.2 + i*.06)*(1 - glide(t, 4.7, 5.2)), stop = 3.65 + i*.09
      if (k <= 0) return
      c.save(); c.globalAlpha = k
      const n = t < stop ? 1 + (Math.floor(t*22) + i*3)%9 : a.speed, pop = 1 + .22*pulse(t, stop, stop + .06, stop + .08, stop + .3)
      c.translate(a.x, a.y - a.h - 36); c.scale(pop, pop); art.jewel(c, 0, 0, 27, a.side === 'enemy' ? '#d3455a' : '#2f8fe0', { number: n })
      c.restore()
    })
  },
  over(c, V, v, t, o) { banner(c, V, '戦闘突入', sub, t - 1.45, 1.35, '#ff8f6e', o) },
  apply(s) {
    clearTalk(s); s.foes = structuredClone(foes); s.dark = 0; s.spot = null; s.mode = 'battle'
    for (const p of s.people) { [p.x, p.y] = FRONT[p.id]; p.h = 218; p.flip = true }
    s.order = order(s); s.acted = []; s.keepTitle = s.title; s.title = null
  },
  log: [['sys', '--- 戦闘突入 ---']]
})
const order = s => [...s.people, ...s.foes].sort((a, b) => b.speed - a.speed).map(a => a.id)

// 画面を斜めに渡る帯。両側から来て中央で止まり、抜ける。
export function banner(c, V, label, sub, t, length, color, o) {
  if (t < 0 || t > length) return
  const k = out(span(t, 0, .3)), leave = glide(t, length - .3, length), y = -V.floor*.67, w = V.w
  c.save(); c.translate((leave - (1 - k))*w, 0); c.globalAlpha = Math.min(1, k*1.4)*(1 - leave)
  const g = c.createLinearGradient(-w/2, 0, w/2, 0); g.addColorStop(0, 'rgba(8,11,22,0)'); g.addColorStop(.25, 'rgba(8,11,22,.94)'); g.addColorStop(.75, 'rgba(8,11,22,.94)'); g.addColorStop(1, 'rgba(8,11,22,0)')
  art.poly(c, [[-w/2 + 30, y - 62], [w/2 + 30, y - 62], [w/2 - 30, y + 62], [-w/2 - 30, y + 62]], g)
  for (const d of [-1, 1]) { const q = c.createLinearGradient(-w/2, 0, w/2, 0); q.addColorStop(0, 'transparent'); q.addColorStop(.5, color); q.addColorStop(1, 'transparent'); c.strokeStyle = q; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-w/2 - d*30, y + d*62); c.lineTo(w/2 - d*30, y + d*62); c.stroke() }
  text(c, label, 0, y - (sub ? 9 : 0), 58, ivory, { stroke: 6, spacing: 10 })
  if (sub) text(c, sub, 0, y + 38, 20, color, { font: art.sans, stroke: 4 })
  c.restore()
}

// 1打ずつ振り、出した威力で当て、積み上がりを見せる。weight が軽い件は溜めと間を省く。
export function strikeTimes(count, heavy) {
  const first = heavy ? 1.3 : .75, step = heavy ? .95 : .7
  const hits = Array.from({ length: count }, (_, i) => first + i*step + (heavy && i === count - 1 ? .35 : 0))
  return { hits, end: hits.at(-1) + (heavy ? 1.7 : .95) }
}
export const strike = (s, { by, to, skill, base, dice, heavy }) => {
  const foe = [...s.foes, ...s.people].find(a => a.id === to), done = blows(base, dice, foe.hp), times = strikeTimes(dice.length, heavy), dead = done.at(-1).hp === 0
  return {
    name: skill, dur: times.end, sounds: times.hits.map((h, i) => [h, dead && i === dice.length - 1 ? 'clash' : 'hit']),
    pose(v, t, o) {
      v.speech = v.tell = null; v.turn = by
      const a = find(v, by), b = find(v, to), dir = Math.sign(b.x - a.x), home = a.x, near = b.x - dir*150, last = times.hits.at(-1)
      const go = glide(t, times.hits[0] - .55, times.hits[0] - .08), leave = glide(t, times.end - .5, times.end)
      a.x = mix(mix(home, near, go), home, leave); a.y = mix(mix(a.y, b.y + 6, go), a.y, leave)
      a.lean += -dir*.1*pulse(t, times.hits[0] - .75, times.hits[0] - .6, times.hits[0] - .5, times.hits[0] - .4)
      times.hits.forEach((h, i) => {
        a.x += dir*46*pulse(t, h - .1, h - .01, h + .1, h + .34) - dir*26*pulse(t, h - .32, h - .16, h - .12, h - .03)
        a.lean += dir*.16*pulse(t, h - .08, h, h + .1, h + .3)
        const hard = i === last ? 1 : .6
        b.x += dir*(30 + 26*hard)*pulse(t, h, h + .05, h + .12, h + .42)
        b.lean += dir*.13*pulse(t, h, h + .05, h + .12, h + .4)
        b.white = Math.max(b.white ?? 0, .75*pulse(t, h - .01, h, h + .03, h + .1)*Math.min(1, .4 + o.fx))
        v.shake = Math.max(v.shake, (h === last && heavy ? 10 : 4)*pulse(t, h, h + .02, h + .06, h + .26))
      })
      if (dead) b.shatter = span(t, last + .12, last + (heavy ? 1.15 : .8))
      const z = (heavy ? .22 : .07)*glide(t, times.hits[0] - .6, times.hits[0])*(1 - glide(t, times.end - .55, times.end))
      v.cam.z += z; v.cam.x += (a.x + b.x)/2*Math.min(1, z*3.2)
      for (const p of [...v.people, ...v.foes]) if (p !== a && p !== b) p.dim = Math.max(p.dim, .45*glide(t, .2, .5)*(1 - leave))
    },
    // 派手では、踏み込みに残像を付ける。
    back(c, V, v, t, o, images) {
      const a = find(v, by), dir = Math.sign(find(v, to).x - a.x)
      if (o.fx > 1) times.hits.forEach(h => { const k = pulse(t, h - .12, h - .03, h + .06, h + .26); if (k > 0) for (const i of [3, 2, 1]) art.actor(c, images, { ...a, x: a.x - dir*i*34, alpha: k*(.42 - i*.1), focus: 0 }, 0) })
    },
    world(c, V, v, t, o) {
      const a = find(v, by), b = find(v, to), dir = Math.sign(b.x - a.x)
      times.hits.forEach((h, i) => {
        slash(c, b.x - dir*8, b.y - b.h*.5, b.h*.5, [-.6, .55, -1.35][i%3]*dir, span(t, h - .09, h + .3), a.color, i === dice.length - 1 && heavy, o)
        // 数字は当たった相手の肩口に出し、打つたびに少しずらして前の数字を残す。
        const n = t - h
        if (n >= 0 && n < 1.05) {
          const k = out(span(n, 0, .14)), x = b.x + dir*(104 + i*12), y = b.y - b.h*.52 - i*44 - 14*out(span(n, .1, 1))
          c.save(); c.globalAlpha = 1 - glide(n, .8, 1.05); c.translate(x, y); c.scale(mix(1.7, 1, k), mix(1.7, 1, k))
          text(c, '−' + done[i].power, 0, 0, (i === dice.length - 1 ? 60 : 46)*(o.fx > 1 ? 1.25 : 1), '#ffe6a6', { stroke: 9, edge: '#2a0d14' }); c.restore()
        }
      })
      let shown = foe.hp
      times.hits.forEach((h, i) => { shown = mix(shown, done[i].hp, out(span(t, h + .04, h + .3))) })
      if (!b.shatter) hpBar(c, b.x, b.y - b.h - 22, shown/foe.max, Math.round(shown))
    },
    over(c, V, v, t, o) {
      const a = find(v, by), k = glide(t, 0, .25)*(1 - glide(t, times.end - .4, times.end - .1)), y = -V.floor + 146
      if (k <= 0) return
      c.save(); c.globalAlpha = k
      const width = 330 + dice.length*66, x0 = -width/2
      plate(c, 0, y, width, 84, { edge: a.color })
      text(c, a.name, x0 + 24, y - 20, 16, '#cfd9ea', { align: 'left', font: art.sans })
      text(c, skill, x0 + 24, y + 12, 27, ivory, { align: 'left' })
      let power = base
      dice.forEach((n, i) => {
        const stop = times.hits[i] - .3, rolling = t >= stop - .38 && t < stop, on = t >= stop
        if (on) power = done[i].power
        const pop = 1 + .25*pulse(t, stop, stop + .05, stop + .07, stop + .24)
        c.save(); c.translate(x0 + 196 + i*62, y); c.scale(pop, pop)
        art.jewel(c, 0, 0, 27, on || rolling ? a.color : '#3b465c', { number: on ? n : rolling ? 1 + Math.floor(t*24 + i)%6 : '' , dim: on || rolling ? 1 : .6 })
        c.restore()
      })
      text(c, '威力', width/2 - 62, y - 24, 15, '#cfd9ea', { font: art.sans })
      text(c, power, width/2 - 62, y + 12, 38, '#fff')
      c.restore()
    },
    apply(n) {
      clearTalk(n); const t = [...n.foes, ...n.people].find(x => x.id === to); t.hp = done.at(-1).hp
      if (dead) { n.foes = n.foes.filter(x => x.id !== to); n.order = n.order?.filter(x => x !== to) }
      n.acted.push(by); n.marks.push([by, dead ? '決着の一撃' : '攻撃', done.at(-1).power])
    },
    log: [['hit', by, skill, to, done]]
  }
}
export function hpBar(c, x, y, ratio, value) {
  c.save(); c.beginPath(); c.roundRect(x - 62, y - 8, 124, 16, 8); c.fillStyle = 'rgba(8,11,20,.9)'; c.fill(); c.strokeStyle = gold; c.lineWidth = 1.4; c.stroke()
  if (ratio > 0) { c.beginPath(); c.roundRect(x - 59, y - 5, 118*ratio, 10, 5); c.fillStyle = ratio > .5 ? '#56d6a4' : ratio > .25 ? '#e9bd55' : '#e8606a'; c.fill() }
  text(c, value, x, y + 1, 15, '#fff', { font: art.sans, stroke: 4 }); c.restore()
}
function slash(c, x, y, r, angle, p, color, big, o) {
  if (p <= 0 || p >= 1) return
  const sweep = out(span(p, 0, .45)), fade = 1 - glide(p, .4, 1), size = r*(big ? 1.45 : 1.05)*(o.fx > 1 ? 1.28 : 1)
  c.save(); c.translate(x, y); c.rotate(angle); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade
  for (const [k, w, tone] of [[1, .3, color], [.98, .14, '#ffffff']]) {
    const a0 = -1.9, a1 = mix(a0, 1.5, sweep)
    c.beginPath(); c.ellipse(0, 0, size*k, size*.62*k, 0, a0, a1); c.ellipse(-size*w*.35, 0, size*(k - w*.55), size*(.62*k - w*.5), 0, a1, a0, true); c.closePath(); c.fillStyle = tone; c.fill()
  }
  c.restore()
  if (o.fx) art.sparks(c, x, y, p, color, Math.round((big ? 30 : 14)*o.fx), r*(big ? 1.6 : 1), 7 + Math.round(angle*10))
}

const REST = { ryuka: -300, mirei: -95, kai: 110 }
export const victory = (next = null) => ({
  name: '制圧', dur: 3.4, sounds: [[.2, 'good']],
  pose(v, t) {
    v.speech = v.tell = null
    v.people.forEach((a, i) => { const k = glide(t, 1.7 + i*.1, 2.8 + i*.1); a.x = mix(a.x, REST[a.id]*v.spread, k); a.y = mix(a.y, 0, k); a.h = mix(a.h, a.id === 'ryuka' ? 262 : 250, k); if (k > .5) a.flip = false; if (k > 0 && k < 1) a.lift += Math.abs(Math.sin(t*9 + i))*7; else if (t < 1.6) a.lift += Math.abs(Math.sin(span(t, .35 + i*.12, .85 + i*.12)*Math.PI))*24 })
    if (v.order) v.order.p = 9
    if (t > 1.5) v.order = null
    if (v.state.keepTitle && t > 2.4) v.title = { ...v.state.keepTitle, corner: 1, p: glide(t, 2.4, 2.9) }
  },
  over(c, V, v, t, o) { banner(c, V, '制圧', next, t - .15, 1.7, v.place[0] === 'hollow' ? '#8fe6ea' : gold, o) },
  apply(s) { clearTalk(s); s.order = null; s.foes = []; s.event = null; s.mode = s.place[0] === 'hollow' ? 'hollow' : 'explore'; for (const p of s.people) { p.x = REST[p.id]; p.y = 0; p.h = p.id === 'ryuka' ? 262 : 250; p.flip = false } s.title = s.keepTitle ?? s.title; s.keepTitle = null },
  log: [['sys', '--- 戦闘終了：制圧 ---']]
})
