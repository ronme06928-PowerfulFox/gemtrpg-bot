import test from 'node:test'
import assert from 'node:assert/strict'
import { formation, parts } from './formation.mjs'
import { setParty, people, friendly, allies } from './declaration.mjs'

// 1280×720・1600×900・1920×1080 からドックと手札の帯を除いた盤面。本は帯なし。
const boards = [[1220,510],[1540,656],[1860,828],[1220,674]]
const sizes = [[1,1],[2,2],[3,3],[4,4],[5,5],[6,6],[4,6],[6,2],[1,6]]
const apart = (a, b, gap = 0) => a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x ||
  a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y
const within = (r, width, height) => r.x >= 0 && r.y >= 0 && r.x + r.w <= width && r.y + r.h <= height

test('非対称編成で速度と情報が収まり、獣王は味方より大きい', () => {
  for (const [width,height] of [[964,450],...boards]) for (const enemies of [1,3,4,6,10]) {
    const boss = enemies === 1 || enemies === 3
    const {places} = formation({allies:4,enemies,width,height,boss})
    assert.equal(places.length,4+enemies)
    if (boss) assert.ok(places[4].portrait >= places[0].portrait*1.6)
    const targets = places.flatMap(p => [parts(p).slots,parts(p).info])
    for (const [i,r] of targets.entries()) {
      assert.ok(within(r,width,height))
      for (const other of targets.slice(i+1)) assert.ok(apart(r,other,2))
    }
  }
})

test('味方と敵の人数は別々に選べ、陣営は名前の順でなく人物の側で決まる', () => {
  setParty(4,6)
  assert.equal(people.length, 10)
  assert.equal(people.filter(p => friendly(p.slots[0])).length, 4)
  assert.deepEqual(allies, [...allies].sort((a,b) => b-a))
  assert.equal(allies.length, 8)
  setParty(6)
  assert.equal(people.length, 12)
  assert.ok(people.filter(p => p.side === 'enemy').every(p => !friendly(p.slots[0])))
  setParty(2)
})


test('三角と千鳥は中央側から埋め、奥ほど縮小する', () => {
  for (const n of [3,6]) {
    const {places,unit} = formation({allies:n,enemies:n,width:1860,height:828})
    assert.equal(unit.portrait,n === 3 ? 150 : 112)
    assert.deepEqual(places.slice(0,n).map(p => p.row),n === 3 ? [0,1,0] : [0,0,1,1,2,2])
    for (const p of places) {
      assert.equal(p.scale,[1,.92,.85][p.row])
      assert.equal(p.x < 930,p.side === 'ally')
    }
  }
})

test('6人でも速度の段を44px取り、縦の余りを段の間、横の余りを列の間へ回す', () => {
  const {places} = formation({allies:6,enemies:6,width:1220,height:510})
  const [front,next,middle,,back] = places.slice(0,6).map(p => ({...p,...parts(p)}))
  assert.equal(front.slots.h,44)
  assert.ok(front.slots.y - (back.info.y+back.info.h) >= 14)
  assert.ok(middle.slots.x - (back.info.x+back.info.w) >= 8 || back.info.x - (middle.slots.x+middle.slots.w) >= 8)
  assert.ok(front.x - next.x > .84*places[0].portrait + 112 + 8)
})

test('天幕と手札の間で、速度と情報が他人の体や数字に触れない', () => {
  for (const [width,height] of [[964,450],...boards]) {
    for (const [allies,enemies,boss] of [...sizes,[4,1,true],[4,3,true],[4,10]]) {
      const {places} = formation({allies,enemies,boss,width,height})
      const boxes = places.map(parts)
      for (const [i,a] of boxes.entries()) {
        const message = [width,height,allies,enemies,i].join('/')
        assert.ok(a.slots.y >= 84 && a.info.y+a.info.h <= height-26,message)
        for (const r of [a.slots,a.info]) {
          assert.ok(within(r,width,height),message)
          for (const [j,b] of boxes.entries()) if (i !== j) {
            assert.ok([b.slots,b.info,b.body].every(o => apart(r,o)),message+' vs '+j)
          }
        }
      }
    }
  }
})
