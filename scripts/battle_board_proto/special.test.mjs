import test from 'node:test'
import assert from 'node:assert/strict'
import { responseSlot, setupSpecial, useNow, resolveSpecial, hidePlans } from './special.mjs'
import { installRound, editor, predict } from './declaration.mjs'

const sample = () => ({round:1,forecasts:{},people:['ally','enemy','ally','enemy'].map((side,i) => ({
  side,id:i,seat:Math.floor(i/2),name:'人'+i,slots:[String(i)],speeds:{[i]:5-i},hp:40,max:40,mp:20,maxMp:20,fp:3,profile:{tags:[]}
}))})
test('広域、自己、場に追加の対象は不要。支援は味方だけ', () => {
  const data = sample()
  setupSpecial(data)
  installRound(data)
  const state = editor()
  for (const skill of data.people[0].skills) {
    state.select('0')
    state.pick(skill)
    if (skill.scope === 'ally') {
      assert.equal(state.ready(),false)
      state.aim('2')
    }
    assert.equal(state.autoReady(),true)
    assert.equal(predict(state).size,0)
  }
})
test('即時と薬の二重消費、予約済みMPの使用を防ぐ', () => {
  const data = sample()
  setupSpecial(data)
  const p = data.people[0]
  assert.ok(!useNow(p,'instant',1))
  assert.ok(useNow(p,'instant',p.mp))
  assert.ok(!useNow(p,'instant',p.mp))
  assert.ok(useNow(p,'item',p.mp))
  assert.ok(!useNow(p,'item',p.mp))
})
test('広域を先に処理し、再生元の値を変えない', () => {
  const d = sample()
  setupSpecial(d)
  const before = structuredClone(d)
  const actions = new Map([['0',{skill:d.people[0].skills.find(s=>s.scope==='ally'),target:'2'}],
    ['2',{skill:d.people[2].skills[0]}]])
  const result = resolveSpecial(d,actions)
  assert.equal(result.steps[0].field.hits.length,2)
  assert.ok(result.changes[2].after[0]>result.changes[2].before[0])
  assert.deepEqual(d,before)
})
test('非公開の敵の技や狙いは表示データに残さない', () => {
  const d = sample()
  d.forecasts.x = {target:'0'}
  d.people[0].locks = {'0':'1'}
  d.people[1].skills = [{name:'秘密'}]
  hidePlans(d)
  assert.deepEqual(d.forecasts,{})
  assert.deepEqual(d.people[0].locks,{'0':'1'})
  assert.deepEqual(d.people[1].skills,[])
})

test('広域への応戦は指定先・速度・同速の順で各人1枠だけ決まる', () => {
  const enemy = {slots:['b','c','a'],speeds:{b:4,c:8,a:4}}
  const plans = {a:{target:'x'},b:{target:'x'},c:{target:'y'}}
  assert.equal(responseSlot(enemy,'x',plans),'a')
  plans.c.target = 'x'
  assert.equal(responseSlot(enemy,'x',plans),'c')
  assert.equal(responseSlot(enemy,'y',plans),undefined)
})

test('合算は対象ごとに一段。敗北は反撃なし、非応戦は衝突なし', () => {
  const d = sample()
  setupSpecial(d)
  const run = () => resolveSpecial(d,new Map([['0',{skill:d.people[0].skills.find(s => s.id==='sum')}]]))
  d.forecasts = {'1':{target:'0'},'3':{target:'0'}}
  const {steps,changes} = run()
  assert.equal(steps.length,2)
  for (const {field} of steps) {
    assert.equal(field.exchange.events.filter(e=>e.type==='clash').length,1)
    assert.equal(field.total,undefined)
  }
  assert.equal(changes[0].after[0],d.people[0].hp)
  assert.equal(changes[0].after[1],d.people[0].mp-4)
  assert.equal(changes[3].after[0],d.people[3].hp)
  d.forecasts['3'].target='2'
  assert.ok(!run().steps[1].field.exchange.events.some(e=>e.type==='clash'))
})
