import test from 'node:test'
import assert from 'node:assert/strict'
import records from '../../tests/fixtures/multi_dice/samples.json' with {type:'json'}
import { duel, duelAt } from './duel.mjs'
import { restOf, runUp, weigh } from './tempo.mjs'

const all = records.flatMap(r => r.steps.map(s => [r.id,s.exchange]))
const max = x => Object.fromEntries(Object.entries(x.start).map(([id,s]) => [id,Math.max(60,s.hp)]))
const record = (hp, events) => ({ start:{a:{hp},b:{hp}}, events })
const hit = (hp_after, target = 'b') => ({ type:'damage',target,hp_after })
const clash = (...power) => ({ type:'clash',power })
const level = (hp, ...events) => weigh(record(hp,events),{a:50,b:50})

test('重みは、戦闘不能・減ったHP・競り合いから決まる', () => {
  assert.equal(level(4,hit(0)),'decisive')
  assert.equal(level(50,hit(34)),'heavy')
  assert.equal(level(50,hit(42),hit(34)),'heavy','連撃は合計で見る')
  assert.equal(level(50,clash(7,6),hit(40)),'close')
  assert.equal(level(50,clash(9,2),clash(9,2),clash(9,2),hit(48)),'close')
  assert.equal(level(50,clash(9,2),hit(41)),'normal')
  assert.equal(level(50,clash(9,2),hit(46)),'light')
  assert.equal(level(0,hit(0)),'light','初めから倒れている人は数えない')
})
test('走り寄る長さは結果を受け取らず、距離だけで変わる', () => {
  const at = x => ({ before:[[0,0,100]], move:[0,x,0] })
  assert.deepEqual(runUp(at(100),true),runUp(at(700),true))
  const row = [100,300,500,700].map(x => runUp(at(x),false)[0])
  assert.ok(row.every((n,i) => !i || n >= row[i-1]) && row[0] < row[3])
  // 出目は15コマ目に止まる。どんなに近くても、読む時間を残して当てる。
  assert.ok(runUp(at(0),false).every(n => n-15 >= 45))
})
test('重いほど余韻が長く、緩急を付けても記録の値と足運びは変わらない', () => {
  const tails = ['light','normal','close','heavy','decisive'].map(k => restOf(k).tail)
  assert.ok(tails.every((n,i) => !i || n > tails[i-1]))
  for (const [id,x] of all) {
    const opts = { sides:[0,1],names:['甲','乙'],roll:20,clash:154,blow:156 }
    const plain = duel(x,opts), paced = duel(x,{...opts,pace:restOf(weigh(x,max(x)))})
    assert.deepEqual(paced.beats.map(b => [b.type,b.power]),plain.beats.map(b => [b.type,b.power]))
    assert.ok(paced.last <= plain.last,id)
    let old = duelAt(paced,0)
    for (let f=1; f<=paced.back; f++) {
      const now = duelAt(paced,f)
      for (const k of [0,1]) assert.ok(Math.abs(now.sides[k].step-old.sides[k].step) < 28,id+' '+f)
      old = now
    }
    // 肩口の数字は、次の対決へ移る前に読み終える。
    for (const b of paced.beats) assert.ok(paced.back-b.hit >= 46,id)
  }
})
