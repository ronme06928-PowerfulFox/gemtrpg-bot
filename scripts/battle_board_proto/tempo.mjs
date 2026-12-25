// 対決ごとの時間の配り方（コマ数、毎秒60）。解決記録と立ち位置だけから決めるので、誰の画面でも同じ長さになる。

// 緩急なし。clash はマッチ進行の余韻、carry は振り直さない打で縮める分、tail・sum は最後の打の余韻。
export const steady = { clash:36, carry:0, tail:18, sum:62 }

// 決着・痛打・接戦・通常・軽い、の順。
const rest = { decisive:{tail:40,sum:74}, heavy:{tail:26,sum:62}, close:{tail:18,sum:58}, normal:{tail:12,sum:54}, light:{tail:6,sum:50} }

// 1件の重み。max は人物ごとの最大HP。
export function weigh({ start, events }, max) {
  const lost = {}, now = Object.fromEntries(Object.entries(start).map(([id,s]) => [id,s.hp]))
  let down = false
  for (const e of events) {
    if (!('hp_after' in e)) continue
    if (now[e.target] > e.hp_after) lost[e.target] = (lost[e.target] ?? 0)+now[e.target]-e.hp_after
    if (now[e.target] > 0 && e.hp_after <= 0) down = true
    now[e.target] = e.hp_after
  }
  if (down) return 'decisive'
  const worst = Math.max(0,...Object.entries(lost).map(([id,n]) => n/max[id]))
  if (worst >= .3) return 'heavy'
  const clashes = events.filter(e => e.type === 'clash'), last = clashes.at(-1)
  if (clashes.length >= 3 || (last && Math.abs(last.power[0]-last.power[1]) <= 1)) return 'close'
  return worst < .12 ? 'light' : 'normal'
}

// 結果で変えてよいのは余韻だけ。
export const restOf = level => ({ clash:30, carry:12, ...rest[level] })

// 走り寄る長さ。結果を先に悟らせないため、走り出す時に分かることだけで決める。
// 返すのは、最初の接触と最初の命中までのコマ数。
export function runUp({ before, move:[lead,x,y] }, first) {
  if (first) return [95,97]
  const far = Math.max(0,Math.min(1,(Math.hypot(before[lead][0]-x,before[lead][1]-y)-140)/420))
  return [Math.round(64+far*22),Math.round(72+far*18)]
}
