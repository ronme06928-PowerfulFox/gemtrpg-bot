import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installRound, editor, predict, allies, initiative, accepts } from './declaration.mjs'
import { fillRemaining, orders } from './play.mjs'

test('同速の別行動を区別し、手動の指定を自動補完で消さない', () => {
  const skill = { id:'Ps-01', scope:'enemy', fp:1 }
  installRound({
    people: [
      { side:'ally', slots:['a','b'], speeds:{ a:5,b:5 }, skills:[{ id:'Ps-00',scope:'enemy' },skill], fp:1, mp:2 },
      { side:'enemy', slots:['c','d'], speeds:{ c:5,d:4 } }
    ],
    forecasts:{ c:{ target:'a', skill }, d:{ target:'a', skill } }
  })
  const state = editor()
  assert.equal(initiative('a'), 5)
  assert.deepEqual(allies, ['a','b'])
  state.select('b')
  state.pick(skill)
  state.aim('c')
  assert.equal(predict(state).size, 0)
  state.aim('d')
  assert.equal(predict(state).get('b'), '引き寄せ')
  state.commit()
  fillRemaining(state)
  assert.deepEqual(orders(state), [
    { slot:'b', target:'d', skill:'Ps-01' },
    { slot:'a', target:'c', skill:'Ps-00' }
  ])
})

test('敵の引き寄せを受けた行動は固定された相手に向ける', () => {
  const skill = { id:'Ps-00', scope:'enemy' }
  installRound({
    people: [
      { side:'ally', slots:['a'], speeds:{ a:3 }, locks:{ a:'d' }, skills:[skill], fp:0, mp:2 },
      { side:'enemy', slots:['c','d'], speeds:{ c:3,d:5 } }
    ],
    forecasts:{ c:{ target:'a', skill }, d:{ target:'a', skill } }
  })
  const state = editor()
  state.select('a')
  assert.equal(accepts('a','c',skill), false)
  state.pick(skill)
  assert.equal(state.draft.target, 'd')
  fillRemaining(state)
  assert.equal(state.saved.get('a').target, 'd')
})
