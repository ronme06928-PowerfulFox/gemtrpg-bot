import { homes, mix, smooth } from './scene.mjs'
import { aimAt, trackField } from './field_camera.mjs'
import { unobscured } from './footing.mjs'

// 仕掛ける人物と到達する足元。画面上の対決位置とは別に保持する。
const moves = [[0, 658, 487], [3, 815, 354], [1, 350, 420], [2, 193, 396]]

// 片側ごとの技名と予告範囲。試写用の固定値で、威力の確定値とは独立。
const skills = [
  [['横振り', 8, 14], ['袈裟斬り', 6, 11]],
  [['切り返し', 6, 12], ['踏み込み斬り', 9, 15]],
  [['月影斬り', 9, 14], ['袈裟斬り', 6, 11]],
  [['切り返し', 6, 12], ['横振り', 8, 14]]
]

export function choreograph(matches, transitions, marks, style, formation = homes) {
  let before = formation
  for (const [i, m] of matches.entries()) {
    const [lead, x, y] = m.move ?? moves[i]
    const after = before.map((p, key) => key === lead ? [x, y, p[2]] : p)
    const dash = m.base.drive
    Object.assign(m, { lead, before, after, depart: m.power - (dash ? 32 : 92),
      arrive: dash ? m.contact - 22 : m.power - 37, reveal: dash ? m.power - 13 : m.power - 37 })
    before = after
  }
  const reform = matches.at(-1).back + 98
  const end = reform + 100
  marks.push(['戦闘後', reform - 28], ['次の陣形', end])
  return { style, matches, transitions, marks, reform, end, formation }
}

// 再生方向に依存しない仮の出目。最後の数回を長く見せて記録上の値で止める。
const turns = [0, 3, 6, 9, 12, 16, 20, 25, 30, 36, 44]
function rollFace(m, id, min, max, elapsed) {
  const value = m.powers[id]
  if (elapsed >= m.rollFrames) return value
  const width = max - min + 1
  if (m.rollFrames === 15) return min + Math.floor((32 + elapsed) / 3) % width
  const step = turns.findLastIndex(at => at <= elapsed)
  const offset = [1,4,2,5,3,1,4,2,5,3,1][step] * (id ? -1 : 1)
  return min + (value - min + offset + width) % width
}

function skillLabels(actors, m, index, phase, elapsed, play) {
  const source = play?.sides.map(p => p.name && [p.name, p.min, p.max]) ?? m.skills ?? skills[index]
  return source.map((skill, id) => {
    if (!skill) return { alpha: 0, y: 0 }
    const [name, min, max] = skill
    const a = actors[id], moving = a.key === m.lead
    const early = m.rollStart < m.power
    const appear = m.quickCamera ? phase(m.rollStart, moving ? 6 : 10) : moving ? phase(m.depart - 25, 22) :
      early ? phase(m.rollStart - 10, 16) : phase(m.reveal, 23)
    // 打ち合い中は頭上の基準位置を固定し、反動や足取りを拾わない。
    const anchor = phase(m.reveal, 30)
    const x = mix(a.x, 600 - a.dir * 194, anchor)
    // 複数のダイスは技名の下に並べるので、その分だけ上げる。
    const y = mix(a.ground - a.h - (play ? 96 : 63), play ? (m.boss ? 88 : 100) : 110, anchor)
    return { name, min, max, face: play ? play.sides[id].power : rollFace(m,id,min,max,Math.max(0,elapsed)),
      alpha: appear * (play?.sides[id].shown ?? 1) * (1 - phase(m.back, m.quickCamera ? 6 : 18)),
      x: Math.min(1065, Math.max(135, x)), y: Math.min(520, Math.max(84, y)) }
  })
}

export function follow(t, s, order) {
  const { match: m, f, index, done } = s
  const dash = m.base.drive
  const field = t.style === 'field' || dash
  const phase = (start, length) => smooth((f - start) / length)
  const { lead, depart, arrive, back } = m
  // 遠いほど前半で距離を稼ぐ。残りをダイスが回る間に詰める。
  const distance = Math.abs(m.before[lead][0] - m.after[lead][0])
  const elapsed = f - m.power
  // 走り出しとロール開始の速度を保ち、従来の残り34コマを緩やかに引き延ばす。
  const extension = m.extension
  const slow = Math.max(0, elapsed) * extension / (34 * (34 + extension))
  const motionFrame = m.power + elapsed / (1 + slow)
  const travel = smooth((motionFrame - depart) / (arrive - depart - extension))
  const run = dash ? 1 - (1 - travel) ** (1.55 + distance / 440) : travel
  const lock = m.quickCamera ? phase(index ? m.rollStart : 0, index ? depart-m.rollStart : depart) : phase(depart - 40, 40)
  const enter = phase(m.reveal, 37)
  const quickExit = m.quickCamera && index + 1 < t.matches.length
  const exit = phase(back, quickExit ? 7 : 38)
  const reform = phase(t.reform, 68)
  const world = m.before.map((point, key) => {
    const at = key === lead ? point.map((n, j) => mix(n, m.after[key][j], run)) : point
    return at.map((n, j) => mix(n, t.formation[key][j], reform))
  })

  // カメラは直前の対決地点から次の仕掛け手に渡し、走る方向へ少し先回りする。
  const center = match => (match.after[match.pair[0]][0] + match.after[match.pair[1]][0]) / 2
  const from = index ? center(t.matches[index - 1]) : 600
  const target = m.pair.find(key => key !== lead)
  const gaze = mix(world[lead][0], world[target][0], .5 * run)
  const aim = mix(mix(from, gaze, lock), 600, done ? exit : 0)
  const base = index ? .7 : 0
  const gain = t.cameraGain ?? .4
  const zoom = mix(mix(base, 1.35, lock), done ? 0 : .7, exit) * gain/.4
  const scale = 1 + .4 * zoom
  const limit = 600 * (scale - 1)
  const clamp = (x, max) => Math.max(-max, Math.min(max, x))
  // 先に両端のカメラ位置を求め、途中で画面端に急停止しないようにする。
  const camera = (x, z) => clamp((600 - x) * (1 + gain*z), 600*gain*z)
  const approach = dash ? run : phase(depart - 5, 76)
  const startX = m.before[lead][0] + (lead % 2 ? -155 : 155)
  const track = mix(camera(startX, 1.35), camera(center(m), 1.35), approach)
  const leadX = 600 + (m.before[lead][0] - 600) * (1 + gain*1.35) + camera(startX, 1.35)
  const pan = field ? mix(mix(camera(from, base), track, lock), done ? 0 : camera(center(m), .7), exit)
    : clamp((600 - aim) * scale, limit)
  const tilt = field ? (487 - m.before[lead][1]) * .7 * lock * (1 - exit)
    : (487 - world[lead][1]) * .82 * lock * (1 - exit)
  const stage = (dash ? smooth((motionFrame - depart - 6) / 60) : field ? phase(depart + 16, 72) : enter) * (1 - exit)
  // カメラが追いついた後も間合いが詰まり続けるよう、最後の数歩を衝突の始動まで残す。
  const remaining = Math.max(0, Math.min(1, (m.contact - 13 - f) / (m.contact - 13 - depart)))
  const gap = (32 + distance * .32) * (1 - run) + 48 * remaining
  const window = phase(m.reveal + 8, 29) * (1 - phase(back, quickExit ? 6 : 24))
  const focus = lock * (1 - exit)
  const cue = lock * (1 - enter)
  const trackedField = t.fieldCamera && trackField(t,s,order,world,run)
  const actors = trackedField ? trackedField.actors : s.actors.map(a => {
    const key = order[a.id], moving = key === lead
    const [x, y, h] = world[key]
    const blend = a.id < 2 ? stage : 0
    const lane = key === 0 ? 58 : key === 1 ? -48 : 0
    const ground = 487 + (y - 487) * scale + tilt + lane * Math.sin(Math.PI * reform)
    const stride = moving ? Math.sin(run * Math.PI * (field ? 2 : 4)) ** 2 : 0
    const trackLead = field && moving ? lock * (1 - exit) : 0
    const feet = mix(ground, 487, trackLead)
    const px = 600 + (x - 600) * scale + pan
    const tracked = mix(px, mix(leadX, a.x, approach), trackLead)
    let screenX = mix(tracked, a.x, blend)
    if (dash && a.id < 2) {
      // 近距離で後列から入る場合にも、相手が寄りに合わせて後退しないようにする。
      const start = 600 + (m.before[key][0] - 600) * (1 + gain*1.35) + camera(startX, 1.35)
      const extra = Math.max(0, (a.x - start) * a.dir)
      const reach = moving ? gap : extra * (1 - run)
      screenX = mix(px, a.x - a.dir * reach, focus)
    }
    return { ...a, key, x: screenX,
      y: mix(feet - stride * (field ? 3 : 12), a.y, blend), ground: mix(feet, a.ground ?? feet, blend),
      h: mix(mix(h * scale, 290, trackLead), a.h, blend), standing: !moving,
      angle: mix(moving ? a.dir * (field ? .065 : .13) * Math.sin(run * Math.PI) : 0, a.angle || 0, blend),
      alpha: a.id >= 2 ? 1 - .96 * focus : moving ? 1 : 1 - .38 * cue * (1 - run) }
  })
  if (s.play && trackedField) {
    // 当たる所は、押された後の姿ではなく足元の位置から決める。
    const {dir} = s.impact, aim = aimAt(actors,dir > 0 ? 0 : 1), [x,y] = actors[dir > 0 ? 1 : 0].home
    s.impact = {...s.impact,x:x-dir*32*aim.size,y:y-137*aim.size,size:s.impact.size*aim.size*1.1}
  }
  // 場面の切り替わりをまたいで、対決に出ている度合いを前の二人から次の二人へ渡す。
  const [gone, comes] = f >= back ? [m, t.matches[index + 1]] : [t.matches[index - 1], m]
  const hand = smooth((f - (gone?.back ?? 0)) / ((comes?.depart ?? t.reform) - (gone?.back ?? 0)))
  const star = world.map((_, key) => mix(gone?.pair.includes(key) ? 1 : 0, comes?.pair.includes(key) ? 1 : 0, hand))
  const arrived = world.map((_, key) => t.matches.findLastIndex((at, i) => i <= index && !at.far && at.lead === key))
  // 控えは、対決が替わる間も薄いまま保つ。
  const quiet = smooth(f / t.matches[0].depart) * (1 - (done ? exit : 0))
  const clear = unobscured(actors, star, arrived).reduce((list, n, i) => (list[actors[i].key] = n, list), [])
  const power = dash ? elapsed + 32 : s.power
  const roll = dash ? f - m.rollStart : power - 32
  const labels = field ? skillLabels(actors, m, index, phase, roll, s.play) : null
  let duel = null
  if (m.hold) {
    const sinceContact = f - m.contact, sinceBreak = f - (m.hit - 22)
    const crack = phase(m.contact + 4, m.hold)
    const force = 1 - m.hold / 48
    const push = (s.winner ? -1 : 1) * (1 - phase(m.hit - 12, 12)) *
      (crack * (10 + 12 * force) + 4 * Math.sin(sinceContact * .62) * phase(m.contact + 4, 6) * (1 - crack))
    duel = { sinceContact, sinceBreak, crack, force, push }
    if (!m.kind) for (const a of actors.slice(0, 2)) a.x += push
  }
  return { ...s, clear, star, quiet, duel, power, roll, world, lead, actors, camera: trackedField?.camera, zoom, pan, tilt, window, focus, cue, labels, step: run,
    u: .36 + .64 * enter, v: exit, bridge: null, next: m, nextIndex: index,
    newRound: f >= t.reform, boardInfo: 1 - phase(48, 15) + phase(t.reform + 55, 25) }
}
