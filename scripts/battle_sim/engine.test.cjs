const test = require('node:test')
const assert = require('node:assert/strict')
require('./engine.js')
const { play, fixed, sample, exact, fear, damage } = globalThis.BattleSim
const skill = (base, faces = [0], rest = {}) => ({base, faces, ...rest})
const run = (a,b,mode='attack', rolls=[],rest={}) => fixed({a,b,mode,...rest},rolls)
const zero = skill(0)
test('1 同値は敗北ではない。0面でも打数が残る',()=>{
  const r = run(zero,zero)
  assert.equal(r.draw,1)
  assert.equal(r.clashes,1)
  assert.equal(r.a.loss,0)
  assert.equal(r.a.hits.length,0)
  assert.equal(run(skill(0,[0,0]),zero).a.hits[0].hit,true)
})
test('2 防御同値で消える直前の値',()=>{
  const r = run(skill(14),skill(5,[4],{cap:2,m:3}),'guard',[4,2])
  assert.equal(r.draw,1)
  assert.equal(r.b.gain,11)
})
test('3 防御敗北・完全吸収・超過',()=>{
  const r = run(skill(5,[1,7]),skill(11),'guard',[1,7])
  assert.deepEqual(r.a.hits.map(h=>[h.hit,h.left,h.real]),[[true,5,0],[true,0,8]])
})
test('4 回避は累積を消さず同値成功、最後の的中より先に勝利',()=>{
  const r = run(skill(4,[1,4,7],{m:99}),skill(0,[12],{m:30}),'evade',[1,4,7,8,9,12])
  assert.deepEqual(r.a.hits.map(h=>h.hit),[false,false,true])
  assert.equal(r.a.win,1)
  assert.equal(r.b.loss,1)
  assert.deepEqual(r.log.map(e=>e.type).filter(t=>['衝突結果','決着','的中'].includes(t)),['衝突結果','衝突結果','衝突結果','決着','的中'])
})
test('5 0面と消滅、能力補正は最後に別枠で一度',()=>{
  const a=skill(1,[2,3,0],{cap:4,on:[{die:3,type:'追加',value:3}]})
  const f=run(a,zero,'free',[2,3,4])
  assert.deepEqual(f.a.hits.map(h=>h.p),[3,6,6])
  assert.equal(f.b.real,22)
  const r=run(a,skill(10),'attack',[2,3,4])
  assert.deepEqual(r.a.hits.map(h=>h.p),[3,6])
  assert.equal(r.b.real,13)
})
test('6 倍率、7 固定軽減、8 固定値と別途追加、9 零点で的中',()=>{
  assert.equal(damage(20,0,[30,20],[30,-20],0),33)
  assert.equal(damage(20,0,[-200],[-200],0),0)
  for(const [faces,total] of [[[18],15],[[7,4],12],[[3,3,3],9]]){
    const r=run(skill(0,faces),skill(0,[0],{r:3}),'free',faces)
    assert.equal(r.b.real,total)
    assert.equal(r.a.hits[0].hit,true)
  }
  for(const [flat,extra,total] of [[4,0,18],[0,4,16]]){
    const r=run(skill(10,[0],{flat,on:[{type:'追加',value:extra}],out:[50]}),skill(9,[0],{r:3}),'evade')
    assert.equal(r.a.hits[0].p,10)
    assert.equal(r.b.real,total)
  }
  const r=run(skill(0,[0],{on:[{type:'追加',value:3}]}),skill(0,[0],{barrier:2}),'free')
  assert.equal(r.b.real,1)
  assert.equal(r.b.breaks,1)
})
test('戦慄配分と平均',()=>{
  for(const [f,n,e] of [[[6],8,[3]],[[3],8,[0]],[[4,4],8,[1,1]],[[4,4,4],5,[3,2,2]],[[3,3,3],8,[1,0,0]],[[3,3,3],10,[0,0,0]],[[0],5,[0]]]){
    assert.deepEqual(fear(f,n).faces,e)
    assert.equal(fear(f,n).spent,f.reduce((s,x,i)=>s+x-e[i],0))
  }
  for(const [i,x] of [11.5,10.5,8.5,5.5].entries()){
    assert.equal(exact({a:skill(1,[3,3,3],{fear:i+6,cap:4}),b:zero,mode:'free'}).b.real,x)
  }
})
test('撃破、過剰、復活と攻撃者戦闘不能',()=>{
  const c={a:skill(5,[0,0,0],{cap:6,on:[{die:1,type:'追加',value:2}]}),b:{...zero,hp:3},mode:'free'}
  const r=fixed(c,[6])
  assert.equal(r.b.over,4)
  assert.equal(r.a.skipped,2)
  assert.equal(r.a.hits[0].p,5)
  assert.equal(play(c,()=>6,{hit:({target})=>{target.hp=10}}).a.skipped,0)
  assert.equal(play(c,()=>6,{hit:({actor})=>{actor.hp=0}}).a.skipped,2)
})
test('全列挙と反復・固定指定の検査',()=>{
  const c={a:skill(0,[2]),b:skill(0,[2]),mode:'attack'}
  const x=exact(c)
  assert.deepEqual([x.a.win,x.draw,x.b.win],[.25,.5,.25])
  const y=sample(c,10000,42)
  assert.ok(Math.abs(y.a.win-.25)<.015)
  assert.deepEqual(y,sample(c,10000,42))
  for(const rolls of [[],[0,1],[2,2,1]])assert.throws(()=>fixed(c,rolls))
})
