import test from 'node:test'
import assert from 'node:assert/strict'
import { homes } from './scene.mjs'
import { roundTimeline, roundAt } from './round.mjs'

const t = roundTimeline('field')
test('枠なしは開始時から仕掛け手の技だけを掲げ、到達後に双方を表示する', () => {
  const previous = roundTimeline('pursuit')
  assert.equal(t.end, previous.end)
  for (const m of t.matches) {
    for (let f = m.depart; f <= m.power; f++) {
      const s = roundAt(t, f)
      const lead = s.actors.find(a => a.key === m.lead)
      const label = s.labels[lead.id]
      assert.equal(label.alpha, 1)
      assert.ok(label.x >= 135 && label.x <= 1065 && label.y >= 80)
      assert.ok(label.y + 34 < lead.y - lead.h, '頭上の余白 ' + f)
      assert.ok(Math.abs(label.x - lead.x) < 3, '仕掛け手に追従 ' + f)
      if (f < m.arrive) assert.equal(s.labels[1 - lead.id].alpha, 0)
      if (f > m.depart && f <= m.arrive) {
        const prev = roundAt(t, f - 1).actors[lead.id]
        assert.ok(Math.abs(prev.y - lead.y) < 3, '足元の上下動 ' + f)
      }
    }
    const duel = roundAt(t, m.power)
    for (const [i, label] of duel.labels.entries()) {
      assert.equal(label.alpha, 1)
      assert.ok(label.name && label.min <= m.powers[i] && label.max >= m.powers[i])
    }
    assert.deepEqual(roundAt(t, m.hit).damageById, roundAt(previous, m.hit).damageById)
  }
})
test('仕掛けた一人だけが動き、着地後に開く。前の位置から続ける', () => {
  let positions = homes
  for (const [i, m] of t.matches.entries()) {
    const start = roundAt(t, m.depart)
    const arrived = roundAt(t, m.arrive)
    assert.deepEqual(start.world, positions)
    assert.equal(arrived.window, 0)
    assert.ok(roundAt(t, m.power).window > .99)
    assert.equal(start.lead, [0, 3, 1, 2][i])
    assert.ok(start.zoom > .5)
    assert.deepEqual(positions.flatMap((p,k) => p[0] === arrived.world[k][0] ? [] : [k]), [start.lead])
    if (i === 1) assert.ok(start.world[0][0] > 600)
    positions = arrived.world
  }
  assert.deepEqual(roundAt(t, t.reform).world, positions)
  assert.deepEqual(roundAt(t, t.end).world, homes)
  assert.deepEqual(roundAt(t, t.end).damageById, [6,7,5,0])
})
test('視点の受け渡しで人物が飛ばない', () => {
  let before = roundAt(t, 0)
  for (let f = 1; f <= t.end; f++) {
    const s = roundAt(t, f)
    for (const a of s.actors) {
      const b = before.actors.find(v => v.key === a.key)
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 50, String(f))
    }
    before = s
  }
})
