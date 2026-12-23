export function sectionFor({ match, f, index, done }) {
  if (done) return '復帰'
  if (f < match.depart) return index ? '交代' : '寄り'
  if (f < match.contact) return '追跡'
  return f < match.back ? '対決' : '交代'
}

function stats(name, spans) {
  const sorted = spans.slice().sort((a,b) => a-b)
  const count = sorted.length
  const percentile = n => sorted[Math.ceil(n*count)-1]
  const fps = 1000*count / sorted.reduce((a,b) => a+b, 0)
  // 30Hz付近の小数丸めを許容する。
  return { name, fps, median:percentile(.5), p95:percentile(.95), max:sorted[count-1],
    slow:sorted.filter(ms => ms > 1000/30 + .2).length, count }
}

export function frameMeter() {
  const groups = new Map()
  let last, start, n = 0
  return {
    breakChain() { last = start = undefined; n = 0 },
    sample(now, name) {
      const ms = now - last
      last = now
      start ??= now
      if (!(ms > 0)) return
      for (const key of ['全体',name]) {
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(ms)
      }
      n++
      if (now - start < 500) return
      const fps = n*1000 / (now-start)
      start = now
      n = 0
      return fps
    },
    summary() { return [...groups].map(([name,spans]) => stats(name,spans)) }
  }
}
