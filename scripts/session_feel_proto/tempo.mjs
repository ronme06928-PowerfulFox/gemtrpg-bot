// 計画73の再生に重ねる緩急。解決済みの記録だけから件ごとの重みを決め、コマを進める速さを配る。
// 勝敗・出目・軌道には触れない。同じ記録なら全員の画面で同じ速さになる。
import { glide } from './core.mjs'

export const LEVELS = {
  decisive: { label: '決着', rate: .95 },
  swing: { label: '痛打', rate: 1.05 },
  close: { label: '接戦', rate: 1.1 },
  normal: { label: '', rate: 1.35 },
  minor: { label: '', rate: 1.65 },
}

// powers は [左, 右]、winner は左右のどちらか。damage は負けた側が受けた量。
export function weigh(matches, people) {
  const hp = people.map(p => p.hp)
  return matches.map(({ pair, powers, winner, damage, kind }) => {
    if (winner !== null && damage > 0) {
      const lost = pair[1 - winner], before = hp[lost]
      hp[lost] = Math.max(0, before - damage)
      if (before > 0 && hp[lost] === 0) return 'decisive'
      if (damage >= people[lost].max*.3) return 'swing'
    }
    if (powers[0] !== null && powers[1] !== null && Math.abs(powers[0] - powers[1]) <= 1) return 'close'
    return !damage || (kind === 'solo' && damage < 6) ? 'minor' : 'normal'
  })
}

// 締めで見せる件。重い順に選び、並びは行動した順のまま返す。
export function highlights(levels, damages, most = 8) {
  const order = Object.keys(LEVELS)
  return levels.map((_, i) => i).sort((a, b) => order.indexOf(levels[a]) - order.indexOf(levels[b]) || damages[b] - damages[a]).slice(0, most).sort((a, b) => a - b)
}

// 件ごとの重みで速さを配る。1ラウンドの長さに上限は置かず、件数が増えても1件の速さは変えない。
export function pace({ matches, end }, levels) {
  const spans = matches.map((m, i) => ({ from: i ? matches[i - 1].back : 0, to: m.back, level: levels[i], rate: LEVELS[levels[i]].rate }))
  spans.push({ from: matches.at(-1).back, to: end, rate: 1.6 })
  return { spans, hits: matches.filter((_, i) => levels[i] === 'decisive').map(m => m.hit) }
}

// 速さは急に切り替えず、10コマでつなぐ。決着の命中だけ、前後を短く溜める。
export function rateAt({ spans, hits }, frame) {
  const i = Math.max(0, spans.findIndex(s => frame < s.to)), s = spans[i], before = spans[i - 1]
  const rate = before ? before.rate + (s.rate - before.rate)*glide(frame, s.from, s.from + 10) : s.rate
  const hold = hits.reduce((k, f) => Math.max(k, glide(frame, f - 5, f)*(1 - glide(frame, f + 5, f + 14))), 0)
  return rate*(1 - .62*hold)
}

export function lengthOf(plan, end) {
  let seconds = 0
  for (let f = 0; f < end; f += .5) seconds += .5/60/rateAt(plan, f)
  return seconds
}
