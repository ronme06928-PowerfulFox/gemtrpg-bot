import { homes, timeline, sceneAt, mix, smooth } from './scene.mjs'
import { choreograph, follow } from './pursuit.mjs'
import { responses, respond } from './responses.mjs'
import { duel, duelAt, floating, vitalAt } from './duel.mjs'
import { leadOf } from './arts.mjs'
import { restOf, runUp, weigh } from './tempo.mjs'

// 左右は陣営固定。pairの値は人物、winnerはその対決内の左右を表す。
// 比較用の記録は解決済みの順で渡し、映像側で判定や並べ替えをしない。
const sample = [
  { pair: [0, 1], slots: [8, 7], powers: [12, 8], winner: 0, damage: 4 },
  { pair: [0, 3], slots: [5, 6], powers: [8, 14], winner: 1, damage: 6 },
  { pair: [2, 1], slots: [4, 3], powers: [13, 10], winner: 0, damage: 3 },
  { pair: [2, 1], slots: [1, 2], powers: [9, 14], winner: 1, damage: 5 }
]

const duels = [
  { powers: [12,8], damage: 4, hold: 20, label: '標準' },
  { powers: [11,12], damage: 1, hold: 38, label: '接戦' },
  { powers: [14,6], damage: 8, hold: 8, label: '大差' },
  { powers: [9,14], damage: 5, hold: 14, label: '再戦' }
]

export function roundTimeline(style = 'linked', recording) {
  const compare = style === 'shatter' || style === 'plain'
  const early = compare || style === 'early' || style === 'responses'
  const dash = early || style === 'dash' || style === 'quick'
  const reset = style === 'reset', pursuit = dash || style === 'field' || style === 'pursuit'
  const leadIn = dash ? 32 : 92
  const quickCamera = !!recording?.quickCamera
  const transfer = quickCamera ? 14 : 78
  const matches = [], transitions = [], marks = [['全景', 0]]
  let power = pursuit ? (quickCamera ? 16 : 88) + leadIn : timeline().power
  const entries = recording?.entries ?? (style === 'responses' ? responses : sample)
  for (const [i, entry] of entries.entries()) {
    const base = timeline({ enemy: recording ? entry.winner === 1 : entry.move ? entry.move[0] === entry.pair[1] : entry.winner === 1 })
    base.drive = dash
    const before = matches.at(-1)
    if (before) {
      const stay = entry.pair.filter(key => before.pair.includes(key))
      const label = ['総交代', '相手交代', '再戦'][stay.length]
      const length = pursuit ? transfer + leadIn : reset ? 208 : [124, 88, 36][stay.length]
      const start = before.back
      const middle = start + (quickCamera ? transfer/2 : pursuit ? 38 : reset ? 82 : Math.round(length / 2))
      power = start + length
      transitions.push({ start, middle, end: power, stay, label })
      if (!pursuit) marks.push([label, middle])
    }
    const rollFrames = style === 'dash' || early ? 54 : 15
    const rollStart = early ? power + 15 - rollFrames : power
    const extension = rollStart + rollFrames - (power + 15)
    const hold = style === 'shatter' ? duels[i].hold : entry.hold ?? 0
    const contact = power + base.last - base.power - (dash ? 32 : 0) + extension - 26
    const hit = contact + hold + 26
    if (entry.exchange) {
      // 走り寄る間に最初の出目を読ませ、以降は記録の数だけ延ばす。
      // 遠隔は走らないので、目が決まったらすぐに撃つ。
      const [clash,blow] = entry.far ? [58,39+leadOf(entry.arts[entry.sides[0]])] : recording.paced ? runUp(entry,!i) : [95,97]
      const level = recording.max && weigh(entry.exchange,recording.max)
      const play = duel(entry.exchange, { sides:entry.sides, names:entry.names, arts:entry.arts,
        roll:rollStart, clash:power + clash, blow:power + blow,
        ...(recording.paced && { pace:restOf(level) }) })
      matches.push({ ...entry, play, level, base, power, rollFrames, rollStart, extension, quickCamera, hold:0,
        kind:play.label === '一方攻撃' ? 'solo' : null, winner:play.winner,
        contact:play.contact, hit:play.last, back:play.back })
      continue
    }
    matches.push({ ...entry, ...(compare ? duels[i] : {}), base, power, rollFrames, rollStart, extension,
      quickCamera, hold, contact, hit, back: hit + (entry.kind ? 55 : base.back - base.last) })
    if (entry.kind) {
      marks.push([entry.label, power - leadIn])
      continue
    }
    const number = '①②③④'[i]
    if (compare) {
      marks.push(['マッチ進行' + number, contact], [(hold ? '破砕' : '突破') + number, hit - 16])
    } else {
      if (pursuit) marks.push(['追跡' + number, power - leadIn])
      marks.push(['対決' + number, power])
    }
    marks.push(['命中' + number, hit])
  }
  const final = matches.at(-1)
  if (pursuit) return Object.assign(choreograph(matches, transitions, marks, style, recording?.homes),
    { hp:recording?.hp, ids:recording?.ids })
  const end = final.back + final.base.end - final.base.back
  marks.push(['復帰', final.back + 30], ['終了', end])
  return { style, matches, transitions, marks, end }
}

// 比較モードを変えても攻撃中の時刻と交代の折り返しを揃える。
export function syncRound(from, to, f) {
  if (from.matches.length !== to.matches.length) return 0
  const anchors = t => [0, ...t.matches.flatMap((m, i) =>
    [m.power, m.contact, m.hit - 22, m.hit, m.back, ...(t.transitions[i] ? [t.transitions[i].middle] : [])]), t.end]
  const a = anchors(from), b = anchors(to)
  const i = a.findIndex(n => n > f)
  return i < 0 ? to.end : Math.round(mix(b[i - 1], b[i], (f - a[i - 1]) / (a[i] - a[i - 1])))
}

function transitionAt(b, f, reset) {
  const entering = f >= b.middle
  const p = entering ? (f - b.middle) / (b.end - b.middle) : (b.middle - f) / (b.middle - b.start)
  const keep = reset ? [] : b.stay
  const weight = smooth(1 - p)
  return { entering, p, keep, weight,
    caption: smooth((1 - p) * 3), label: b.label }
}

function localFrame(base, bridge, f, offset, reset) {
  if (!bridge) return f - offset
  const { keep, entering, p } = bridge
  if (keep.length === 2) return entering ? base.power : base.back
  // 全景版には退場・入場の間に44コマの静止時間を置く。
  if (reset) return entering ? base.start + Math.max(0, 126 * p - 18) : base.back + Math.min(56, 82 * (1 - p))
  return entering ? base.start + p * base.entry : base.back + (1 - p) * 56
}

function place(s, key, a, bridge) {
  const [x, y, h] = homes[key]
  const dir = key % 2 ? -1 : 1
  if (a.id >= 2) {
    return { ...a, key, x: x - dir * s.zoom * 130, y: y - s.zoom * 35, h: h * (1 + .21 * s.zoom) }
  }
  // 元の接近の軌道を各駒の足元から始め、攻撃の前には共通の舞台に着地する。
  const [baseX, baseY, baseH] = homes[a.id]
  const away = 1 - s.step
  const pose = { ...a, key, x: a.x + (x - baseX) * away,
    y: a.y + (y - baseY) * away, ground: a.ground + (y - baseY) * away,
    h: a.h + (h - baseH) * away }
  if (bridge?.keep.length === 1 && bridge.keep.includes(key)) {
    const w = bridge.weight
    return { ...pose, x: 600 - dir * mix(193.75, 163, w), y: 490 - w * 6,
      h: mix(dir > 0 ? 294 : 312, 246, w), ground: 490 - w * 6, angle: 0, standing: true }
  }
  return pose
}

// 解決記録の打ごとの姿勢・当たり・向きを、共通の追跡に渡す。
function perform(s, plan, f) {
  const now = s.play = duelAt(plan,f), { beat, age } = now
  const blow = beat.type === 'blow', side = blow ? beat.side : beat.winner
  s.marks = floating(plan,f)
  s.age = age
  s.winner = side
  s.damage = blow ? beat.wounds.filter(w => w.side === 1-side).reduce((n,w) => n + w.amount - w.absorbed,0) : 0
  for (const [i,a] of s.actors.slice(0,2).entries()) {
    const { step, lift } = now.sides[i]
    a.x = 600 - a.dir * (193.75 - step)
    a.y = 490 - lift
    a.angle = a.dir * step / (step > 0 ? 970 : 400)
  }
  const dir = blow ? s.actors[side].dir : 1
  const again = blow && plan.beats.filter(b => b.type === 'blow' && b.side === side).indexOf(beat) % 2
  s.impact = { x:600 + dir*165, y:366, dir, rotation:-.55, flip:again ? -1 : 1, size:beat.finisher || beat.defeat ? 1.22 : 1 }
  s.slip = beat.evade?.evaded ? Math.max(0,-now.sides[1-side].step) : 0
}

export function roundAt(t, f) {
  const i = t.transitions.filter(b => f >= b.middle).length
  const m = t.matches[i]
  const boundary = t.transitions.find(b => f >= b.start && f < b.end)
  const reset = t.style === 'reset'
  const bridge = boundary && transitionAt(boundary, f, reset)
  const pursuit = Boolean(t.reform)
  // 接触した姿勢だけを延ばす。火花と破片は停止させず実際の経過で進める。
  const delay = Math.min(m.hold, Math.max(0, m.contact + m.hold - f))
  const local = localFrame(m.base, pursuit ? null : bridge, f + delay, m.hit - m.base.last, reset)
  // 枠なしでは接近と離脱を追跡側で描く。共通の斬撃には対決中の姿勢だけを使う。
  const s = sceneAt(m.base, pursuit && t.style !== 'pursuit' ? Math.max(m.base.power, Math.min(m.base.back, local)) : local)
  if (m.play) perform(s, m.play, f)
  else if (m.kind) respond(s, m)
  // 左右の控えも必ず同じ陣営の人物にする。
  const order = [...m.pair, ...m.before?.map((_,k) => k).filter(k => !m.pair.includes(k)) ?? m.pair.map(key => (key + 2) % 4)]
  if (pursuit) s.actors = order.map((key,id) => id < 2 ? s.actors[id] :
    { ...s.actors[2 + key % 2], id, key })
  const actors = pursuit ? s.actors : s.actors.map(a => place(s, order[a.id], a, bridge))
  const nextIndex = boundary ? t.transitions.indexOf(boundary) + 1 : i
  const next = t.matches[nextIndex]
  if (!pursuit && bridge?.keep.length === 1) {
    s.zoom = .38 + .62 * s.zoom
    s.focus = .45 + .55 * s.focus
    for (const a of actors) {
      if (next.pair.includes(a.key)) a.alpha = Math.max(a.alpha, bridge.weight)
      else a.alpha = mix(a.id < 2 ? 1 : .11, .32, bridge.weight)
    }
  }
  const damageById = order.map(() => 0), bleedById = order.map(() => 0)
  if (m.play) t.hp.forEach((hp,key) => { damageById[key] = hp - vitalAt(t,key,f).hp })
  else for (const match of t.matches) {
    if (match.hit > f) break
    if (!match.damage) continue
    const key = match.pair[1 - match.winner]
    damageById[key] += match.damage
    if (!match.kind) bleedById[key] += 5
  }
  const done = f >= t.matches.at(-1).back
  const frame = { ...s, f, actors, bridge, damageById, bleedById, match: m, index: i, done,
    next, nextIndex, matches: t.matches, damage: m.play ? s.damage : m.damage,
    vitals: m.play && m.pair.map(key => vitalAt(t,key,f)) }
  return pursuit ? follow(t, frame, order) : frame
}
