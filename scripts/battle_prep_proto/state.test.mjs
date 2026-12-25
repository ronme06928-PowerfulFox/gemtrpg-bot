import assert from 'node:assert/strict'
import test from 'node:test'
import { formations, units, encounters, stages } from './data.mjs'
import { add, changed, crown, MAX, profileOf, remove, swap, unfold } from './state.mjs'

const open = id => { const e = encounters.find(row => row.id === id); return { ...e, seats: unfold(formations.find(f => f.id === e.formation)) } }

test('見本の参照が切れていない', () => {
  for (const f of formations) for (const m of f.members) {
    const u = units.find(row => row.id === m.unit_id)
    assert(u && (m.pattern_id === null || u.patterns.some(p => p.id === m.pattern_id)))
  }
  for (const u of units) for (const p of u.patterns) for (const loop of Object.values(p.profile.loops)) {
    for (const s of loop.steps) assert(s.actions.every(id => u.skills.includes(id)), u.name)
    for (const t of loop.transitions) assert(p.profile.loops[t.to_loop_id])
  }
  for (const e of encounters) assert(stages.some(s => s.id === e.stage))
})
test('遭遇の中の変更は、元の編成とユニットを変えない', () => {
  const before = JSON.stringify([formations, units]), e = open(2), source = formations[1]
  assert.equal(changed(e, source), false)
  e.seats[0].profile = { ...profileOf(e.seats[0], units[2]), enabled: false }
  assert.equal(changed(e, source), true)
  e.seats = unfold(source)
  assert.equal(changed(e, source), false)
  add(e, 'U-01')
  assert.deepEqual(e.seats.map(s => s.unit_id), ['U-03', 'U-01', 'U-01', 'U-02'])
  assert(changed(e, source))
  assert.equal(JSON.stringify([formations, units]), before)
})
test('ボスは先頭の1体。先頭を外すと指定も外れる', () => {
  const e = open(2), [king, scout] = e.seats
  swap(e.seats, king.key, scout.key)
  assert.equal(e.seats[0], scout)
  crown(e, king.key)
  assert(e.boss && e.seats[0] === king)
  crown(e, king.key)
  assert.equal(e.boss, false)
  crown(e, king.key)
  remove(e, king.key)
  assert.equal(e.boss, false)
})
test('10体を超えて足せない', () => {
  const e = open(3)
  while (add(e, 'U-04'));
  assert.equal(e.seats.length, MAX)
})
