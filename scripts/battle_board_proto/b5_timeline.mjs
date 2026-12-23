// 計画75 B5。勝敗と威力は確定済み。時計と表示用の合計だけを作る。
export function timeline(exchange) {
  const beats = []
  let end = 0, total = 0, absorbed = 0, previous = exchange.attacker.base
  let clash, last
  const target = exchange.start.b
  let before = {hp_after:target.hp, barrier_after:target.barrier}
  const count = exchange.events.filter(e=>e.type==='blow').length
  let number = 0
  for (const e of exchange.events) {
    if (e.type === 'decision') {
      if (clash && beats.length > 1) {
        last.decision = e
        last.length += 22
        end += 22
      }
      continue
    }
    if (e.type === 'damage') {
      last.damage = e
      before = e
      total += e.amount
      absorbed += e.absorbed
      if (e.hp_after === 0) {
        last.defeat = true
        last.load += 8
        last.hit += 8
        last.length += 24
        end += 24
      }
      continue
    }
    if (e.type === 'clash') {
      const hit = clash ? 42 : 64
      clash = e
      last = {type:e.type,start:end,hit,length:hit+36,clash,before}
    } else if (e.type === 'blow') {
      number++
      const finisher = count > 1 && number === count
      const transfer = clash ? 18 : 0
      const hit = finisher ? 66 : clash ? 50 : number === 1 ? 64 : 32
      const fastLink = count >= 3 && number === 1
      last = {type:e.type,start:end,hit,length:hit+(finisher ? 60 : fastLink ? 28 : 38),
        blow:e,previous,load:finisher ? 12 : 0,finisher,clash,before,transfer,fastLink,
        linked:number>1,follow:number<count}
      previous = e.power
    } else continue
    beats.push(last)
    end += last.length
  }
  return {beats,exchange,total,absorbed,fullyAbsorbed:total>0 && absorbed===total,
    summary:end,end:end+(count>1 ? 78 : 0)}
}
