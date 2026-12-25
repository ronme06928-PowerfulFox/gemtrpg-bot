import test from 'node:test'
import assert from 'node:assert/strict'
import { changeSequence, changeAt } from './changes.mjs'

test('倒れた時点と再整列を分け、任意の再生位置で同じ人物だけを表示する', () => {
  const t = { reform:400, matches:[{play:{vitals:{0:[{at:-1,hp:5},{at:100,hp:0}]}}}] }
  const events = ['down','phase','reinforce','summon','reserve'].map((kind,id) => ({kind,id}))
  const seq = changeSequence(t,[{id:0,hp:5},{id:1,hp:240}],events)
  assert.equal(seq[0].at,100)
  assert.equal(seq[2].at,seq[3].at)
  assert.ok(seq[1].at < seq[2].at && seq[3].at < seq[4].at)
  assert.ok(seq[1].at > t.reform)
  assert.equal(changeAt(seq[0],99),0)
  assert.equal(changeAt(seq[0],200),1)
  assert.equal(changeAt(seq.at(-1),400),0)
  assert.equal(changeAt(seq.at(-1),900),1)
  assert.equal(changeAt(seq.at(-1),400),0)
  const late = changeSequence({...t,matches:[]},[],events)
  assert.ok(late[0].at < t.reform && late[1].at > t.reform)
})

test('召喚体は消滅の時刻まで残る', () => {
  const [e] = changeSequence({reform:200,matches:[]},[],[{kind:'vanish',id:'s'}])
  assert.equal(changeAt(e,200),0)
  assert.equal(changeAt(e,400),1)
})
