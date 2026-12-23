import assert from 'node:assert/strict'
import test from 'node:test'
import { highlights, lengthOf, pace, rateAt, weigh } from './tempo.mjs'

const people = [{ hp: 30, max: 40 }, { hp: 12, max: 40 }, { hp: 58, max: 58 }]
const line = n => { const matches = Array.from({ length: n }, (_, i) => ({ hit: 150 + i*200, back: 200 + i*200 })); return { matches, end: n*200 + 198 } }

test('重みは、撃破・大きな傷・僅差・それ以外・空振りの順に決まる', () => {
  const m = (pair, powers, winner, damage, kind = null) => ({ pair, powers, winner, damage, kind })
  assert.deepEqual(weigh([
    m([0, 1], [14, 9], 0, 6), m([0, 1], [16, 8], 0, 8), m([0, 2], [7, 20], 1, 14),
    m([0, 2], [10, 11], 1, 3), m([0, 2], [10, 14], 0, 0, 'guard'), m([0, 2], [5, null], 0, 3, 'solo')
  ], people), ['normal', 'decisive', 'swing', 'close', 'minor', 'minor'])
})

test('決着は軽い件より長く映り、件数が増えても1件の速さは変わらない', () => {
  const few = line(3), plan = pace(few, ['minor', 'normal', 'decisive'])
  const [a, b, c] = plan.spans.map(s => (s.to - s.from)/s.rate)
  assert.ok(a < b && b < c)
  const many = line(8), levels = [...Array(7).fill('normal'), 'decisive']
  const long = pace(many, levels)
  assert.equal(long.spans[0].rate, plan.spans[1].rate)
  assert.equal(long.spans[7].rate, plan.spans[2].rate)
  assert.ok(lengthOf(long, many.end) < many.end/60)
})

test('締めは重い件を選び、行動順のまま並べる', () => {
  assert.deepEqual(highlights(['minor', 'normal', 'decisive', 'normal', 'close'], [2, 5, 9, 7, 1], 3), [2, 3, 4])
})

test('速さは急に跳ばず、止まらない', () => {
  const t = line(5), plan = pace(t, ['minor', 'decisive', 'normal', 'swing', 'minor'])
  for (let f = 1; f < t.end; f++) {
    assert.ok(rateAt(plan, f) > .3)
    assert.ok(Math.abs(rateAt(plan, f) - rateAt(plan, f - 1)) < .22, f)
  }
})
