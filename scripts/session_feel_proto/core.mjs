// 時刻と記録の計算だけを置く。描画と画面には触れない。
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const mix = (a, b, t) => a + (b - a)*t
export const span = (t, a, b) => clamp((t - a)/(b - a))
export const out = t => 1 - (1 - t)**3
export const inOut = t => t*t*(3 - 2*t)
export const back = t => 1 + 2.5*(t - 1)**3 + 1.5*(t - 1)**2
export const glide = (t, a, b) => inOut(span(t, a, b))
// a〜b で現れ、c〜d で消える。
export const pulse = (t, a, b, c, d) => glide(t, a, b)*(1 - glide(t, c, d))

export function rng(seed) {
  let s = seed*7919 % 2147483647 || 1
  return () => (s = s*16807 % 2147483647)/2147483647
}

// 読み終えるまでの待ち。1秒に9文字を目安に、短い文でも1秒は残す。
export const readingTime = text => clamp(.9 + text.length/9, 1, 6)

export function check(dice, level, target) {
  const total = dice.reduce((a, b) => a + b, 0) + level
  return { dice, level, target, total, success: total >= target }
}

// 判定の目盛り。出目1つずつと技能Lvの、始まりと終わり。
export function gaugeParts({ dice, level }) {
  let at = 0
  return [...dice.map(n => ['die', n]), ['level', level]].map(([kind, n]) => {
    const part = { kind, n, from: at, to: at + n }
    at += n
    return part
  })
}

// 複数ダイスの1打ごとの威力。前の打までの出目が積み上がる（計画74）。
export function blows(base, dice, hp) {
  let power = base
  return dice.map(roll => {
    power += roll
    hp = Math.max(0, hp - power)
    return { roll, power, hp }
  })
}

// 場面を先頭から畳み、途中のどの時刻からも同じ画面を描けるようにする。
export function fold(initial, beats) {
  let state = initial, at = 0
  const entries = beats.map(beat => {
    const clip = beat.make(state)
    const hold = beat.hold ?? (clip.text ? readingTime(clip.text) : .5)
    const after = advance(state, clip)
    const entry = { clip, before: state, after, chapter: beat.chapter, start: at, turn: at + clip.dur, end: at + clip.dur + hold }
    state = after
    at = entry.end
    return entry
  })
  return { entries, end: at }
}

export function advance(state, clip) {
  const next = structuredClone(state)
  clip.apply?.(next)
  if (clip.log) next.log.push(...clip.log)
  return next
}

export function locate({ entries }, t) {
  const entry = entries.findLast(e => e.start <= t) ?? entries[0]
  return t < entry.turn ? { entry, state: entry.before, clip: entry.clip, t: t - entry.start }
    : { entry, state: entry.after, clip: null, t: 0 }
}

// 単語の途中では折らず、約物は前の語に付ける。balance は行の長さをそろえる。
const words = new Intl.Segmenter('ja', { granularity: 'word' })
export function wrap(text, width, measure, balance = false) {
  const units = []
  for (const { segment } of words.segment(text)) {
    if (units.length && (/^[、。」』）！？ー…]/.test(segment) || /[「『（]$/.test(units.at(-1)))) units[units.length - 1] += segment
    else units.push(segment)
  }
  const fill = limit => {
    const lines = ['']
    for (const unit of units.flatMap(u => measure(u) > limit ? [...u] : [u])) {
      if (unit === '\n') lines.push('')
      else if (lines.at(-1) && measure(lines.at(-1) + unit) > limit) lines.push(unit.trimStart())
      else lines[lines.length - 1] += unit
    }
    return lines
  }
  let lines = fill(width)
  if (balance && lines.length > 1) for (let w = width*.96; w > width*.5; w *= .96) {
    const next = fill(w)
    if (next.length > lines.length) break
    lines = next
  }
  return lines
}
