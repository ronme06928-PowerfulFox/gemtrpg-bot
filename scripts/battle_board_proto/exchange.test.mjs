import test from 'node:test'
import assert from 'node:assert/strict'
import { samples, sequence, frameAt } from './exchange.mjs'

const timeline = id => sequence(samples[id][0])
test('最短と最長は衝突数で伸縮し、最後の出目を保持', () => {
  const a = timeline('single_clash'), b = timeline('clash_longest')
  assert.equal(a.beats.filter(e=>e.type==='clash').length,1)
  assert.equal(b.beats.filter(e=>e.type==='clash').length,5)
  assert.deepEqual([a.end,b.end],[198,518])
  for (const t of [a,b]) {
    const beat = t.beats.find(b=>b.type==='blow')
    assert.equal(frameAt(t,beat.start).rolling,false)
    assert.equal(t.beats.at(-1).type,'blow')
    for (const b of t.beats.filter(b=>b.type==='clash')) {
      assert.equal(frameAt(t,b.start+b.hit-23).rolling,false)
    }
  }
})
test('一方三連では後続の出目と威力を先に見せない', () => {
  const t = timeline('triple_free')
  const blows = t.beats.filter(b=>b.type==='blow')
  assert.deepEqual(blows.map(b=>frameAt(t,b.start).power),[3,5,9])
  assert.deepEqual(blows.map(b=>frameAt(t,b.start).faces),[[null,null,null],[2,null,null],[2,4,null]])
  assert.deepEqual(blows.map(b=>frameAt(t,b.start+b.hit).power),[5,9,12])
  assert.deepEqual(blows.map(b=>b.damage.amount),[5,9,17])
  assert.equal(t.beats.length,3)
  assert.equal(t.end,294)
})
test('勝利後は3つの目を振り直さず基礎から加算し、防壁の吸収を区別', () => {
  const t = timeline('guard_lose')
  const blows = t.beats.filter(b=>b.type==='blow')
  assert.deepEqual(blows.map(b=>frameAt(t,b.start).power),[1,3,6])
  for (const b of blows) {
    const f = frameAt(t,b.start)
    assert.deepEqual(f.faces,[2,3,4])
    assert.equal(f.rolling,false)
  }
  assert.equal(blows[0].damage.absorbed,3)
})

test('能力補正は同じ対象の最後の命中に一度だけ重ね、記録を変更しない', () => {
  const exchange = structuredClone(samples.guard_lose[0])
  const before = structuredClone(exchange)
  const t = sequence(exchange)
  assert.deepEqual(t.beats.filter(b=>b.blow).map(b=>b.damage.amount-b.damage.absorbed),[0,1,13])
  assert.deepEqual(exchange,before)
  assert.equal(t.end,350)
  exchange.events.at(-1).target = 'other'
  assert.equal(sequence(exchange).beats.at(-1).damage.amount,10)
  assert.equal(sequence(samples.mass_summation[3]).beats.at(-1).damage.amount,15)
})
