const test=require('node:test')
const assert=require('node:assert/strict')
require('./engine.js')
const {fixed,exact,sample}=globalThis.BattleSim
const a={base:5,faces:[0]}, b={base:7,faces:[0]}
const guard={skill:b,role:'guard',speed:2,slot:1,from:1}
test('条件の感度比較と同じ技の能力格差',()=>{
  require('./compare.js')
  const {conditions,factors}=globalThis.BattleCompare
  const c={a,b,mode:'attack'}
  assert.equal(conditions(c,'gap').length,25)
  for(const k of Object.keys(factors)){
    for(const row of conditions(c,k)){
      const r=sample(row.c,4,1)
      assert.equal(r.a.win+r.draw+r.b.win,1)
    }
  }
})
test('回避枯渇から的中までの効果通知と未実行分',()=>{
  const order=[]
  const r=globalThis.BattleSim.play({a:{...a,faces:[0,0]},b:{base:0,faces:[0],hp:1},mode:'evade'},
    ()=>0,{clash:()=>order.push('衝突'),match:()=>order.push('勝敗'),hit:()=>order.push('的中')})
  assert.deepEqual(order,['衝突','勝敗','的中'])
  assert.equal(r.a.skipped,1)
  assert.equal(r.a.reward,1)
})
test('防御は一度、後続と終了時吸収',()=>{
  const r=fixed({a,b,mode:'guard',follow:[{skill:a}],end:1},[])
  assert.equal(r.b.gain,7)
  assert.equal(r.b.absorbed,6)
  assert.equal(r.b.expired,1)
  assert.equal(r.b.barrier,0)
  assert.equal(r.b.uses,1)
})
test('再回避→枯渇した打の後も連撃→次の敵技で待機発動',()=>{
  const r=fixed({a,b:{...b,faces:[1],fear:1},mode:'evade',wait:[guard],
    follow:[{skill:{base:8,faces:[0,0]}},{skill:a}]},[])
  assert.deepEqual([r.a.win,r.b.win,r.b.loss,r.b.uses,r.b.spent,r.b.real,r.b.gain],[1,2,1,2,1,16,7])
  assert.equal(r.b.avoids,2)
  assert.equal(r.b.kept,1)
})
test('不成立確定前と不可を見送り、速度順と番号順、予約解放',()=>{
  const wait=[guard,{...guard,slot:5,speed:6},{...guard,slot:4,speed:6},{...guard,slot:2,speed:8,from:4}]
  const r=fixed({a,b,mode:'free',wait,follow:[{skill:a,skip:true},{skill:a},{skill:a}]},[])
  assert.deepEqual(r.log.filter(x=>x.type==='待機発動').map(x=>x.枠),[4,5])
  assert.equal(r.b.uses,2)
  assert.equal(r.b.real,10)
  assert.equal(r.released,2)
})
test('左右交換、確率保存、算出の内訳、最大衝突数',()=>{
  const x={base:0,faces:[2,2]}, y={base:1,faces:[2]}
  const l=exact({a:x,b:y,mode:'attack'}),r=exact({a:y,b:x,mode:'attack'})
  assert.equal(l.a.win,r.b.win)
  assert.equal(l.a.win+l.b.win+l.draw,1)
  for(const mode of ['attack','guard','free','evade']){
    const z=sample({a:x,b:{...y,hp:1,barrier:1},mode},1000,9)
    assert.ok(Math.abs(z.b.raw-z.b.real-z.b.absorbed-z.b.over)<1e-8)
    assert.ok(z.a.hits.every(h=>h.reach>=h.hit&&h.hit>=h.hp))
  }
  assert.equal(fixed({a:{faces:[3,3,3],base:0},b:{faces:[3,3,3],base:0},mode:'attack'},
    [2,2,2,1,1,1, 1,1,1,2,2, 2,2,1,1, 1,1,3, 2,1]).clashes,5)
})
