import test from 'node:test'
import assert from 'node:assert/strict'
import { transparentEdge, hpMotion, critical, fallAngle, remainingHp } from './pieces.mjs'

test('中の穴は判定に使わず外周の透過で選ぶ',()=>{
  const rgba = new Uint8ClampedArray(4*5*3).fill(255)
  rgba[7*4+3] = 0
  assert.equal(transparentEdge(rgba,5,3),false)
  for (const i of [1,5,9,12]) {
    rgba[4*i+3] = 0
    assert.equal(transparentEdge(rgba,5,3),true)
    rgba[4*i+3] = 255
  }
})
test('瀕死の境界と札が倒れる角度',()=>{
  assert.equal(critical(10,40),true)
  assert.equal(critical(11,40),false)
  assert.equal(critical(0,40),false)
  assert.equal(fallAngle(-1),0)
  assert.equal(fallAngle(45),70)
})
test('HPの減少だけで揺れ、再描画と巻き戻しで同じ位置に戻る',()=>{
  for(const heavy of [true,false]){
    const at = (frame,change=-3,enabled=true)=>hpMotion(frame,change,heavy,enabled)
    const start = at(0)
    assert.equal(Math.abs(start.x),heavy?6:3)
    assert.ok(start.scale>1)
    for(const f of [-1,heavy?27:18,60]) assert.equal(at(f).x,0)
    assert.equal(at(0,1).x,0)
    assert.equal(at(0,0).x,0)
    assert.equal(at(0,-3,false).x,0)
    assert.deepEqual(at(0),start)
  }
})
test('残りHPは切り替えなしで揺れ、動きを減らす設定では止まる',()=>{
  const drawnAt = reduced=>{
    globalThis.matchMedia = ()=>({matches:reduced})
    const moves = []
    const gradient = {addColorStop(){}}
    const c = new Proxy({},{get:(_,key)=>({
      translate:(x,y)=>moves.push([x,y]), measureText:()=>({width:30}), createLinearGradient:()=>gradient,
    })[key] ?? (()=>{}), set:()=>true})
    remainingHp(c,100,50,20,40,0,-5,true)
    return moves[0]
  }
  try {
    assert.deepEqual(drawnAt(false),[94,50])
    assert.deepEqual(drawnAt(true),[100,50])
  } finally { delete globalThis.matchMedia }
})
