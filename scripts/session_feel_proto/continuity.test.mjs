import assert from 'node:assert/strict'
import test from 'node:test'
import { fold, locate } from './core.mjs'
import { screenOf, view } from './stage.mjs'
import { initial, tour } from './story.mjs'

const V = { w: 1080, h: 700, floor: 560, s: 1 }, line = fold(initial(), tour), DT = 1/60
function pose(t) {
  const { entry, state, clip, t: at } = locate(line, t), o = { fx: 1, calm: false, time: 0 }, v = view(state, V, 0, o)
  clip?.pose?.(v, at, o)
  const map = state.screen === 'map' && !v.onStage || v.toMap || v.state.screen === 'map' && !v.onStage
  const row = { name: entry.clip.name, t, hidden: v.iris < .02 || v.toEnd || state.screen === 'end', screen: map ? 'map' : 'stage', dark: v.dark*300, zoom: v.cam.z*500, camX: v.cam.x, title: (v.title?.corner ?? 0)*(v.title?.p ?? 0)*(v.title?.dim ?? 1)*100 }
  if (map) return { ...row, zoom: 0, camX: 0, mapY: v.map.y*148, walk: (v.map.p ?? 0)*200 }
  for (const a of [...v.people, ...v.foes]) if (a.alpha > .05 && !(a.shatter > 0)) Object.assign(row, { [a.id + 'X']: a.x, [a.id + 'Y']: a.y - a.lift, [a.id + 'H']: a.h, [a.id + 'Dim']: a.dim*120 })
  return row
}

test('通しの全コマで、人物・カメラ・明るさが飛ばない', () => {
  const jumps = {}
  let before = pose(0)
  for (let t = DT; t < line.end; t += DT) {
    const now = pose(t)
    if (!now.hidden && !before.hidden && now.screen === before.screen) for (const k in now) if (typeof now[k] === 'number' && k !== 't' && k in before) {
      // 命中の踏み込みは速い。1コマ45までは動きとして読める。
      const d = Math.abs(now[k] - before[k]), most = k.endsWith('X') && /斬|火花/.test(now.name) ? 48 : 24
      if (d > most) (jumps[now.name + ' ' + k] ??= []).push([+t.toFixed(2), Math.round(d)])
    }
    before = now
  }
  assert.deepEqual(jumps, {})
})

test('遠征の記録は、地図から始めても記録の画面を描く', () => {
  const { start, clip, before } = line.entries.find(e => e.clip.name === '遠征の記録'), o = { fx: 1, calm: false, time: 0 }
  assert.equal(before.screen, 'map')
  const at = t => { const v = view(before, V, 0, o); clip.pose(v, t, o); return screenOf(before, v) }
  assert.deepEqual([.2, 1, 5].map(at), ['map', 'end', 'end'], start)
})

test('行動順の速い人から攻撃する', () => {
  const hits = line.entries.filter(e => e.clip.log?.[0][0] === 'hit').map(e => [e.before.order, e.clip.log[0][1]])
  assert.deepEqual(hits.map(([order, by]) => order.filter(id => ['mirei', 'ryuka'].includes(id)).indexOf(by)), [0, 1])
})
