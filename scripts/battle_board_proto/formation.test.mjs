import test from 'node:test'
import assert from 'node:assert/strict'
import { formation, parts, GAP } from './formation.mjs'
import { setParty, people, friendly, allies } from './declaration.mjs'

// 1280×720・1600×900・1920×1080 からドックと手札の帯を除いた盤面。本は帯なし。
const boards = [[1220,510],[1540,656],[1860,828],[1220,674]]
const sizes = [[1,1],[2,2],[3,3],[4,4],[5,5],[6,6],[4,6],[6,2],[1,6]]
const looks = ['tiny','small','medium','large'].flatMap(size => ['plain','card','band'].map(info => ({ size, info })))

const apart = (a, b, gap = GAP) => a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x ||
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

test('段差の陣形：人物の外枠は12px以上離れ、盤面に収まる', () => {
  for (const [width,height] of boards) for (const [a,e] of sizes) {
    const { places } = formation({ allies:a, enemies:e, width, height, style:'tier' })
    assert.equal(places.length, a+e)
    for (const p of places) assert.ok(within(p, width, height), JSON.stringify({width,height,a,e,p}))
    places.forEach((p,i) => places.slice(i+1).forEach(q => assert.ok(apart(p,q), JSON.stringify({width,height,a,e,p,q}))))
  }
})

test('段差の陣形：4人以上は前後2列。後列は小さく、前列より上に立つ', () => {
  const { places } = formation({ allies:6, enemies:6, width:1540, height:656, style:'tier' })
  const front = places.filter(p => p.side === 'ally' && p.row === 0)
  const back = places.filter(p => p.side === 'ally' && p.row === 1)
  assert.equal(front.length, 3)
  assert.equal(back.length, 3)
  assert.ok(back.every(b => b.scale < 1 && front.every(f => b.y + b.h <= f.y)))
})

test('奥行きの陣形：情報と速度は12px以上離れて盤面に収まり、立ち絵だけが重なる', () => {
  for (const look of looks) for (const [width,height] of boards) for (const [a,e] of sizes) {
    const { places } = formation({ allies:a, enemies:e, width, height, ...look })
    const huds = places.map(p => parts(p)).map(r => [r.slots, r.info])
    for (const p of places) assert.ok(within(p, width, height), JSON.stringify({width,height,a,e,p}))
    huds.forEach((h,i) => huds.slice(i+1).forEach(k => {
      for (const r of h) for (const s of k) assert.ok(apart(r,s), JSON.stringify({width,height,a,e,r,s}))
    }))
  }
})

test('奥行きの陣形：速度と情報は他の人物の立ち絵（体）にかからない', () => {
  for (const look of looks) for (const [width,height] of boards) for (const [a,e] of sizes) {
    const all = formation({ allies:a, enemies:e, width, height, ...look }).places.map(p => ({ p, r: parts(p) }))
    for (const { p, r } of all) for (const o of all) {
      if (o.p === p) continue
      for (const hud of [r.slots, r.info]) assert.ok(apart(hud, o.r.body, 0), JSON.stringify({ look, width, height, a, e, p, o: o.p }))
    }
  }
})

test('奥行きの陣形：後列は前列から立ち絵の25%以上奥に立つ', () => {
  for (const look of looks) for (const [width,height] of boards) {
    const { places } = formation({ allies:6, enemies:6, width, height, ...look })
    const f = parts(places.find(p => p.row === 0)).portrait, b = parts(places.find(p => p.row === 1)).portrait
    assert.ok(f.y + f.h - (b.y + b.h) >= .25*f.h - 1, JSON.stringify({ look, width, height }))
  }
})

test('奥行きの陣形：顔は他人の情報・速度にも、手前の人物の立ち絵にも隠れない', () => {
  for (const look of looks) for (const [width,height] of boards) for (const [a,e] of sizes) {
    const { places } = formation({ allies:a, enemies:e, width, height, ...look })
    const all = places.map(p => ({ p, r: parts(p) }))
    for (const { p, r } of all) for (const other of all) {
      if (other.p === p) continue
      for (const cover of [other.r.slots, other.r.info]) assert.ok(apart(r.face, cover, 0), JSON.stringify({width,height,a,e,p,other:other.p}))
      if (other.p.depth < p.depth) assert.ok(apart(r.face, other.r.body, 0), JSON.stringify({width,height,a,e,p,other:other.p}))
    }
  }
})

test('どの陣形・どの列でも、速度は頭のすぐ上、情報は足元', () => {
  for (const style of ['tier','depth']) for (const look of looks) for (const [width,height] of boards) for (const [a,e] of sizes) {
    for (const p of formation({ allies:a, enemies:e, width, height, style, ...look }).places) {
      const r = parts(p)
      assert.equal(r.slots.y + r.slots.h, r.portrait.y, JSON.stringify({style,width,height,a,e,p}))
      assert.equal(r.info.y, r.portrait.y + r.portrait.h, JSON.stringify({style,width,height,a,e,p}))
    }
  }
})

test('奥行きの陣形：前列の頭が後列の脚に重なる。6対6の大では、幅1540px以上で前列150px以上、幅1220pxでも96px以上', () => {
  for (const [width,height] of boards) {
    const { places } = formation({ allies:6, enemies:6, width, height, size:'large' })
    const front = places.filter(p => p.row === 0), back = places.filter(p => p.row === 1)
    assert.ok(front.every(f => f.portrait >= (width >= 1540 ? 150 : 96)), width + ' 前列 ' + front[0].portrait)
    assert.ok(back.every(b => b.scale < 1 && b.depth > 0))
    const [f, b] = [parts(front[0]), parts(back[0])]
    assert.ok(b.portrait.y + b.portrait.h > f.portrait.y, '前後が重ならない')
    assert.ok(b.portrait.y + b.portrait.h < f.portrait.y + f.portrait.h, '後列の足が前列より奥にない')
  }
})

test('奥行きの陣形：3人以下は1列で、1人おきに少し奥へ下がる', () => {
  const { places } = formation({ allies:3, enemies:3, width:1540, height:656 })
  assert.ok(places.every(p => p.row === 0))
  const ally = places.filter(p => p.side === 'ally')
  assert.deepEqual(ally.map(p => p.scale), [1, .92, 1])
  assert.ok(parts(ally[1]).portrait.y + parts(ally[1]).portrait.h < parts(ally[0]).portrait.y + parts(ally[0]).portrait.h)
})

test('どちらの陣形も味方は左、敵は右。人数の多い側に合わせて寸法をそろえ、先頭ほど中央の前', () => {
  for (const style of ['tier','depth']) {
    const { places } = formation({ allies:4, enemies:6, width:1540, height:656, style })
    for (const p of places) assert.ok(p.side === 'ally' ? p.x + p.w <= 770 : p.x >= 770, style)
    assert.equal(new Set(places.map(p => p.w)).size, 1)
    const ally = formation({ allies:6, enemies:6, width:1540, height:656, style }).places.filter(p => p.side === 'ally')
    assert.equal(ally[0].row, 0)
    assert.ok(ally[0].x > ally[1].x && ally[1].x > ally[2].x)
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

test('立ち絵の大きさは極小・小・中・大の4段。極小・小・中は盤面の高さの20%・26%・32%までで、陣営は中央へ固まる', () => {
  for (const [width,height] of boards) {
    const make = size => formation({ allies:6, enemies:6, width, height, size }).places.filter(p => p.side === 'ally')
    const [tiny, small, medium, large] = ['tiny','small','medium','large'].map(make)
    const front = list => list.find(p => p.row === 0).portrait
    assert.ok(front(tiny) <= front(small) && front(tiny) <= .2*height, [width, front(tiny), front(small)].join(' '))
    if (width >= 1540) assert.ok(front(tiny) < front(small), [width, front(tiny), front(small)].join(' '))
    assert.ok(front(small) <= front(medium) && front(medium) <= front(large), [width, front(small), front(medium), front(large)].join(' '))
    if (width >= 1860) assert.ok(front(small) < front(medium), [width, front(small), front(medium)].join(' '))
    assert.ok(front(small) <= .26*height && front(medium) <= .32*height)
    const extent = list => Math.max(...list.map(p => p.x + p.w)) - Math.min(...list.map(p => p.x))
    assert.ok(extent(small) <= extent(large), width + ' 小のほうが横に広がる')
  }
})

test('標準は極小の立ち絵（拡大して見る前提）と枠のない情報（幅112px・高さ44px）', () => {
  for (const [width,height] of boards) {
    const { places } = formation({ allies:6, enemies:6, width, height })
    const tiny = formation({ allies:6, enemies:6, width, height, size:'tiny' }).places
    assert.deepEqual(places.map(p => p.portrait), tiny.map(p => p.portrait))
    assert.ok(places.every(p => p.portrait <= .2*height))
    assert.ok(places.map(p => parts(p).info).every(r => r.w === 112 && r.h === 44))
  }
})

test('小さな情報の札は幅136px・高さ52px。第9回の帯は人物の幅いっぱいで高さ70px', () => {
  const card = formation({ allies:6, enemies:6, width:1540, height:656, info:'card' }).places.map(p => parts(p).info)
  assert.ok(card.every(r => r.w === 136 && r.h === 52))
  const band = formation({ allies:6, enemies:6, width:1540, height:656, info:'band' }).places.map(p => ({ r: parts(p).info, p }))
  assert.ok(band.every(({ r, p }) => r.w === p.w && r.h === 70))
})

test('陣形は盤面の上下の中ほど（やや下）に置く', () => {
  for (const [width,height] of boards) for (const [a,e] of [[2,2],[6,6]]) {
    const { places } = formation({ allies:a, enemies:e, width, height, size:'small' })
    const all = places.map(p => parts(p))
    const above = Math.min(...all.map(r => r.slots.y)), below = height - Math.max(...all.map(r => r.info.y + r.info.h))
    assert.ok(below <= above, JSON.stringify({ width, height, a, e, above, below }))
    if (above + below > 80) assert.ok(below >= .25*(above + below), JSON.stringify({ width, height, a, e, above, below }))
  }
})
