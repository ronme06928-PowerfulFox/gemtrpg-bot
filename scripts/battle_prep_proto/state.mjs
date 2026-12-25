// 遭遇の中だけの敵の並び。元の編成とユニットは書き換えない。
export const MAX = 10
let serial = 0
const seat = (unit_id, pattern_id = null) => ({ key: 'e' + ++serial, unit_id, pattern_id, profile: null })

export const unfold = formation => formation.members.flatMap(({ unit_id, count, pattern_id }) =>
  Array.from({ length: count }, () => seat(unit_id, pattern_id)))

export const patternOf = (seat, unit) => unit.patterns.find(p => p.id === (seat.pattern_id ?? unit.default_pattern_id))
export const profileOf = (seat, unit) => seat.profile ?? patternOf(seat, unit).profile

const face = rows => JSON.stringify(rows.map(({ unit_id, pattern_id, profile }) => [unit_id, pattern_id, profile]))
export const changed = (encounter, formation) => !formation || face(encounter.seats) !== face(unfold(formation))

export function swap(list, a, b) {
  const i = list.findIndex(row => row.key === a), j = list.findIndex(row => row.key === b)
  if (i < 0 || j < 0 || i === j) return false
  ;[list[i], list[j]] = [list[j], list[i]]
  return true
}
// ボスの枠は先頭。
export function crown(encounter, key) {
  if (encounter.boss && encounter.seats[0].key === key) encounter.boss = false
  else {
    swap(encounter.seats, encounter.seats[0].key, key)
    encounter.boss = true
  }
}
export function add(encounter, unit_id) {
  if (encounter.seats.length >= MAX) return null
  const row = seat(unit_id)
  const last = encounter.seats.findLastIndex(s => s.unit_id === unit_id)
  encounter.seats.splice(last < 0 ? encounter.seats.length : last + 1, 0, row)
  return row
}
export function remove(encounter, key) {
  const i = encounter.seats.findIndex(s => s.key === key)
  if (i < 0) return
  encounter.seats.splice(i, 1)
  if (i === 0) encounter.boss = false
}
