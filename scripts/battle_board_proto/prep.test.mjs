import test from 'node:test'
import assert from 'node:assert/strict'
import { lineup, exchange, arrange } from './prep.mjs'

test('同じ側だけを交換し、大型枠と通常枠を次のラウンドに引き継ぐ', () => {
  const people = ['ally','enemy','ally','enemy'].map((side,id) => ({side,id}))
  const order = lineup(people)
  assert.equal(exchange(order,0,3),false)
  assert.equal(exchange(order,0,2),true)
  assert.equal(exchange(order,3,1),true)
  const next = structuredClone(people).reverse()
  arrange(order,next)
  assert.deepEqual(next.map(p => p.seat),[0,0,1,1])
  assert.deepEqual(next.filter(p => p.boss).map(p => p.id),[3])
  assert.deepEqual(lineup(people),{ally:[0,2],enemy:[1,3]})
})
