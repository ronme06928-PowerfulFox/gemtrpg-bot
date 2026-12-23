import test from 'node:test'
import assert from 'node:assert/strict'
import { roundAt, roundTimeline, syncRound } from './round.mjs'
import { homes } from './scene.mjs'

const t = roundTimeline('responses')
test('防壁の色は勝敗にかかわらず守る側の陣営で決まる', () => {
  const sides = t.matches.slice(0,2).map(m => roundAt(t,m.contact).guardSide)
  assert.deepEqual(sides,[1,0])
})

test('回避は直前の10コマで抜け、着地してから戻る。ロールの尺は保つ', () => {
  const dodge = age => roundAt(t,t.matches[2].hit + age)
  assert.equal(dodge(-14).slip,0)
  assert.equal(dodge(-4).slip,152)
  assert.equal(dodge(12).actors[0].y,490)
  assert.equal(dodge(30).slip,0)
  for (const m of t.matches) {
    assert.equal(m.rollFrames,54)
    assert.equal(m.back - m.hit,55)
  }
})

test('6場面をつなぎ、命中した瞬間だけ対象のHPを減らす', () => {
  assert.deepEqual(t.matches.map(m => m.label), ['防御成功','防御失敗','回避成功','回避失敗','引き分け','一方攻撃'])
  const damage = [0,0,0,0]
  for (const [i,m] of t.matches.entries()) {
    assert.deepEqual(roundAt(t,m.hit-1).damageById, damage)
    damage[m.pair.find(k => k !== m.lead)] += [0,4,0,12,0,12][i]
    const s = roundAt(t,m.hit)
    assert.deepEqual(s.damageById, damage)
    assert.deepEqual(s.bleedById,[0,0,0,0])
    assert.equal(s.winner,[1,1,0,0,null,1][i])
    assert.deepEqual(s.world, m.after)
    if (i) assert.deepEqual(m.before,t.matches[i-1].after)
  }
  assert.deepEqual(roundAt(t,t.end).world,homes)
  const positions = roundAt(t,t.reform-1).world.map(p => p[0]).sort((a,b) => a-b)
  assert.ok(positions.slice(1).every((x,i) => x - positions[i] >= 150))
  assert.equal(syncRound(t, roundTimeline('shatter'),t.end-10),0)
})

test('防御で止まり、回避は空振りと被弾で移動量が変わる。引き分けと一方攻撃は破砕なし', () => {
  const [guard,broken,dodge,late,draw,solo] = t.matches.map(m => roundAt(t,m.hit))
  assert.ok(guard.actors[0].x < 500)
  assert.ok(broken.actors[1].x < 650)
  assert.ok(406 - dodge.actors[0].x > late.actors[1].x - 794)
  assert.equal(draw.duel,null)
  assert.equal(solo.duel,null)
  assert.equal(solo.labels[0].alpha,0)
  assert.equal(solo.labels[1].face,12)
  assert.equal(solo.clash,0)
})
