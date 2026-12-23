import fixtures from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}

export const samples = Object.fromEntries(fixtures.filter(s =>
  ['single_clash','clash_longest','triple_free','guard_lose','mass_summation'].includes(s.id))
  .map(s => [s.id,s.steps.map(step=>step.exchange)]))

// 60fps換算。strike の合計を先読みせず、打の記録を順番に開く。
export function sequence(exchange) {
  let end = 0, previous = exchange.attacker.base, last, clash, barrier, lastHit
  const beats = []
  function add(type,length,hit,detail) {
    last = {type,start:end,length,hit,...detail}
    beats.push(last)
    end += length
  }
  for (const e of exchange.events) {
    if (e.type === 'clash') {
      const first = !clash
      clash = e
      add('clash',first ? 98 : 80,first ? 62 : 46,{clash})
    } else if (e.type === 'barrier') barrier = e.barrier_after
    else if (e.type === 'strike') {
      previous = exchange[e.side].base
      lastHit = null
    }
    else if (e.type === 'blow') {
      const hit = clash ? 40 : beats.length ? 50 : 62
      add('blow',hit+36,hit,{blow:e,previous,barrier,clash})
      previous = e.power
    } else if (e.type === 'evade') last.evade = e
    else if (e.type === 'damage' && e.source === 'normal') {
      last.damage = {...e}
      lastHit = last.damage
      barrier = e.barrier_after
    } else if (e.type === 'damage' && e.source === 'stat' && lastHit?.target === e.target) {
      // 画面用にだけまとめる。威力・命中数・元の記録はそのまま。
      lastHit.amount += e.amount
      lastHit.absorbed += e.absorbed
      lastHit.hp_after = e.hp_after
      lastHit.barrier_after = barrier = e.barrier_after
    }
  }
  if (last?.blow) {
    last.finisher = true
    last.hit += 8
    last.length += 24
    end += 24
  }
  return {beats,end,exchange}
}

export { frameAt } from './exchange_frame.mjs'
