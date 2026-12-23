import test from 'node:test'
import assert from 'node:assert/strict'
import { roundTimeline, roundAt, syncRound } from './round.mjs'

const linked = roundTimeline()
const reset = roundTimeline('reset')
const actor = (frame, key) => frame.actors.find(a => a.key === key)

for (const t of [linked, reset]) {
  test(t.style + ' 交代中も人物が重複せず、全員元の位置に戻る', () => {
    const start = roundAt(t, 0)
    let old = start
    for (let f = 1; f <= t.end; f++) {
      const s = roundAt(t, f)
      assert.deepEqual(s.actors.map(a => a.key).sort(), [0, 1, 2, 3])
      for (const a of s.actors) {
        const prev = actor(old, a.key)
        assert.equal(a.id % 2, a.key % 2, '控えに戻っても向きは固定 ' + f)
        assert.ok(Math.abs(prev.x - a.x) < 38 && Math.abs(prev.y - a.y) < 28, '位置 ' + f)
        assert.ok(Math.abs(a.alpha - prev.alpha) < .17, '透明度 ' + f)
        assert.ok(Math.abs(a.h - prev.h) < 25, '高さ ' + f)
      }
      assert.ok(Math.abs(s.zoom - old.zoom) < .1, '倍率 ' + f)
      old = s
    }
    for (const a of old.actors) {
      const b = actor(start, a.key)
      assert.deepEqual([a.x, a.y, a.h], [b.x, b.y, b.h])
    }
  })
  test(t.style + ' 別スロットで4回決着し、人物ごとの結果を命中時にだけ反映', () => {
    assert.deepEqual(t.matches.map(m => m.pair), [[0,1],[0,3],[2,1],[2,1]])
    assert.equal(new Set(t.matches.flatMap(m => m.slots)).size, 8)
    const damage = [0, 0, 0, 0], bleed = [...damage]
    for (const m of t.matches) {
      const before = roundAt(t, m.hit - 1)
      assert.deepEqual(before.damageById, damage)
      const key = m.pair[1 - m.winner]
      damage[key] += m.powers[m.winner] - m.powers[1 - m.winner]
      bleed[key] += 5
      const hit = roundAt(t, m.hit)
      assert.deepEqual(hit.damageById, damage)
      assert.deepEqual(hit.bleedById, bleed)
      assert.equal(hit.actors[hit.winner].key, m.pair[m.winner])
      assert.equal(hit.age, 0)
      assert.deepEqual(roundAt(t, m.hit - 1), before)
    }
    assert.deepEqual(roundAt(t, t.end).damageById, damage)
    assert.equal(roundAt(t, t.end).bleedById[1], 10)
  })
}
test('一人残留、総交代、再戦で視点を変える。比較版は必ず全景を経る', () => {
  const [one, both, same] = linked.transitions.map(b => roundAt(linked,b.middle))
  assert.ok(one.zoom > 0 && one.zoom < 1)
  assert.ok(actor(one, 0).x > 385)
  assert.equal(both.zoom, 0)
  assert.equal(same.zoom, 1)
  assert.equal(same.window, 1)
  for (const b of reset.transitions) assert.equal(roundAt(reset, b.middle).zoom, 0)
  assert.ok(linked.end < reset.end)
})
test('相手交代で次の二人を先に照らし、待機中の味方を光らせない', () => {
  const b = linked.transitions[0]
  for (let f = b.start; f < b.end; f++) {
    const s = roundAt(linked, f)
    assert.ok(actor(s, 2).alpha < .4)
    if (Math.abs(f - b.middle) <= 7) {
      assert.ok(actor(s, 1).alpha < .6)
      assert.ok(actor(s, 3).alpha > .85)
    }
  }
})
test('比較の切替時は対応する命中と交代を維持', () => {
  linked.matches.forEach((m, i) => assert.equal(syncRound(linked, reset, m.hit), reset.matches[i].hit))
  linked.transitions.forEach((b, i) => assert.equal(syncRound(linked, reset, b.middle), reset.transitions[i].middle))
  assert.equal(syncRound(reset, linked, reset.end), linked.end)
})
