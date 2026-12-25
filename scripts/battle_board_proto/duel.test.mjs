import test from 'node:test'
import assert from 'node:assert/strict'
import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}
import { duel, duelAt, statesAt } from './duel.mjs'
import { roundTimeline, roundAt } from './round.mjs'

const steps = Object.fromEntries(records.map(r => [r.id,r.steps.map(s => s.exchange)]))
const make = (id,n=0,sides=[0,1]) => duel(steps[id][n],{sides,names:['甲','乙'],roll:20,clash:154,blow:156})
const blows = d => d.beats.filter(b => b.type === 'blow')
const all = Object.entries(steps).flatMap(([id,list]) => list.map((_,n) => [id,n]))

test('全ての見本で、威力・出目・HPを記録の値どおりに出す', () => {
  for (const [id,n] of all) for (const sides of [[0,1],[1,0]]) {
    const exchange = steps[id][n], d = make(id,n,sides)
    const side = name => sides[name === 'attacker' ? 0 : 1]
    const main = exchange.events.filter(e => ['clash','blow'].includes(e.type))
    assert.equal(d.beats.length,main.length,id)
    for (const [i,e] of main.entries()) {
      const b = d.beats[i], s = duelAt(d,b.hit)
      if (e.type === 'clash') {
        assert.deepEqual(sides.map(k => s.sides[k].power),e.power,id)
        assert.deepEqual(sides.map(k => s.sides[k].dice.filter(v => v.state === 'breaking').length),e.lost.map(v => v.length),id)
      } else assert.equal(s.sides[b.side].power,e.power,id)
    }
    const last = {}
    for (const e of exchange.events) if ('hp_after' in e) last[e.target] = e.hp_after
    for (const [who,hp] of Object.entries(last)) assert.equal(d.vitals[who].at(-1).hp,hp,id)
    const decision = exchange.events.findLast(e => e.type === 'decision')
    if (decision) assert.equal(d.winner,decision.winner ? side(decision.winner) : null,id)
  }
})

test('対決で変わった状態は、記録の最後の値を受けた側に出す', () => {
  let seen = 0
  for (const [id,n] of all) for (const sides of [[0,1],[1,0]]) {
    const {events,attacker} = steps[id][n], d = make(id,n,sides), last = {}
    for (const e of events) if (e.type === 'status') last[e.target+e.name] = e
    for (const e of Object.values(last)) {
      const side = sides[e.target === attacker.actor_id ? 0 : 1]
      assert.equal(statesAt(d,side,d.back).find(s => s.name === e.name)?.value,e.value_after,id)
      assert.deepEqual(statesAt(d,side,d.start-1),[],id)
      seen++
    }
  }
  assert.ok(seen)
})

test('足運びは途切れず、巻き戻しても同じ姿になる', () => {
  for (const [id,n] of all) {
    const d = make(id,n)
    let old = duelAt(d,0)
    for (let f=1; f<=d.back; f++) {
      const s = duelAt(d,f)
      for (const k of [0,1]) {
        assert.ok(Number.isFinite(s.sides[k].step) && Math.abs(s.sides[k].step-old.sides[k].step) < 28,id+' '+f+' '+s.sides[k].step)
        assert.ok(s.sides[k].dice.every(v => v.face == null || Number.isInteger(v.face)),id)
      }
      old = s
    }
    const at = d.beats.at(-1).hit
    assert.deepEqual(duelAt(d,at),duelAt(make(id,n),at))
  }
})

test('連撃は威力を足し、未使用と使用済みのダイスを区別する', () => {
  const d = make('triple_free'), [a,b,c] = blows(d)
  assert.equal(duelAt(d,21).sides[0].power,3)
  assert.deepEqual([a,b,c].map(x => duelAt(d,x.hit).sides[0].power),[10,14,17])
  assert.equal(b.hit-a.hit,60)
  assert.ok(c.hit-b.hit > b.hit-a.hit)
  assert.deepEqual(duelAt(d,b.hit).sides[0].dice.map(v => v.state),['spent','spent','idle'])
  assert.equal(d.total.amount,41)
  assert.ok(d.total.at > c.hit)
  assert.equal(make('clash_basic').total,null)
  const stopped = make('defeat_midway')
  assert.equal(duelAt(stopped,stopped.back).sides[0].dice[2].state,'idle')
  assert.ok(blows(stopped)[1].defeat)
})

test('決着したマッチ進行だけを溜め、勝者の出目を振り直さない', () => {
  const d = make('clash_longest'), clashes = d.beats.filter(b => b.type === 'clash')
  assert.deepEqual(clashes.map(b => b.decided),[false,false,false,false,true])
  assert.equal(make('single_clash').beats[0].decided,false)
  const [blow] = blows(d)
  for (let f=clashes.at(-1).hit; f<blow.hit; f++) {
    assert.ok(!duelAt(d,f).sides[0].dice.some(v => v.state === 'rolling'))
  }
  const reuse = make('reuse'), second = blows(reuse)[1]
  assert.equal(duelAt(reuse,second.roll[0]+2).sides[0].dice[second.die-1].state,'rolling')
})

test('回避・待機・強硬・追加ダメージを記録の順に開く', () => {
  const evade = make('evade_break'), [first,hit] = blows(evade)
  assert.ok(first.evade.evaded && !hit.evade.evaded)
  assert.ok(duelAt(evade,first.hit).sides[1].step < -100)
  assert.equal(evade.label,'回避失敗')
  assert.equal(make('evade_win').label,'回避成功')
  assert.equal(make('guard_win').label,'防御成功')
  assert.equal(make('draw').label,'引き分け')
  assert.equal(make('triple_free').label,'一方攻撃')
  const guard = make('reserved_guard')
  assert.equal(duelAt(guard,30).sides[1].name,'乙')
  assert.ok(duelAt(guard,guard.back).sides[1].barrier > 0)
  const hard = make('hard_loser')
  assert.deepEqual(blows(hard).map(b => b.side),[1,0])
  assert.deepEqual(blows(hard).map(b => b.note),[null,'強硬'])
  const crack = blows(make('fissure'))[0]
  assert.deepEqual(crack.wounds.map(w => w.source),['normal','fissure'])
  const thorns = make('thorns_defeat')
  assert.equal(thorns.beats[0].wounds[0].side,0)
})

test('盤面の時計に載せ、前の対決で減ったHPを引き継ぐ', () => {
  const entry = (id,pair) => {
    const e = structuredClone(steps[id][0])
    return { pair, move:[pair[0],400,490], slots:[7,4], names:['甲','乙'], sides:[0,1], exchange:e }
  }
  const t = roundTimeline('responses',{ homes:[[340,490,210],[860,490,210]],hp:[120,120],ids:['a','b'],
    entries:[entry('triple_free',[0,1]),entry('clash_longest',[0,1])],quickCamera:true })
  const [a,b] = t.matches, hits = blows(a.play)
  assert.equal(roundAt(t,hits[0].hit-.1).damageById[1],0)
  assert.equal(roundAt(t,hits[0].hit).damageById[1],10)
  assert.equal(roundAt(t,hits[2].hit).damageById[1],41)
  assert.equal(roundAt(t,b.play.beats[0].hit).play.beat.type,'clash')
  assert.ok(b.play.beats[0].hit > a.back)
  assert.equal(b.rollStart,b.play.beats[0].roll[0])
})
