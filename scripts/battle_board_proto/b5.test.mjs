import test from 'node:test'
import assert from 'node:assert/strict'
import { cases } from './b5_data.mjs'
import { timeline } from './b5_timeline.mjs'
import { frameAt } from './exchange_frame.mjs'

test('記録の各打だけを再生し、合計は最後の命中後に出す', () => {
  assert.equal(cases.length,5)
  for (const {id, exchange} of cases) {
    const t = timeline(exchange)
    const hits = t.beats.filter(b => b.blow)
    const expected = {barrier_absorb:[5,8], triple_free:[10,14,17], clash_longest:[7], defeat_midway:[5,8], clash_basic:[9]}
    assert.deepEqual(hits.map(b => frameAt(t,b.start+b.hit).power), expected[id])
    assert.deepEqual(hits.map(b => b.damage.amount), expected[id])
    assert.equal(t.total,expected[id].reduce((a,b)=>a+b))
    assert.ok(t.summary > hits.at(-1).start + hits.at(-1).hit)
    assert.equal(t.end-t.summary,hits.length===1 ? 0 : 78)
    if (id === 'clash_basic') {
      assert.equal(t.absorbed,3)
      assert.equal(hits[0].transfer,18)
    }
    if (id === 'triple_free') {
      assert.equal(hits[1].start+hits[1].hit-hits[0].hit,60)
    }
    if (id === 'barrier_absorb') assert.deepEqual(hits.map(b=>b.damage.absorbed),[5,8])
    if (id === 'defeat_midway') assert.equal(frameAt(t,t.end).faces[2],null)
    if (id === 'triple_free') assert.ok(hits[1].length < hits[0].length)
    if (id === 'clash_longest') {
      assert.deepEqual(t.beats.slice(0,5).map(b=>b.hit),[64,42,42,42,42])
      assert.equal(frameAt(t,hits[0].start).rolling,false)
      assert.equal(hits[0].finisher,false)
    }
    console.log(id,t.end/60)
  }
})

test('最後の打だけ全吸収でも全打吸収ではない', () => {
  const e = structuredClone(cases[0].exchange)
  e.events.find(row=>row.type==='damage').absorbed = 1
  const t = timeline(e)
  assert.equal(t.absorbed,9)
  assert.equal(t.fullyAbsorbed,false)
  assert.equal(timeline(cases[0].exchange).fullyAbsorbed,true)
})
