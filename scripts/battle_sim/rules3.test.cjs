// 第3回の規則。番号は試作計画 §5 の照合表と同じ。
const test=require('node:test')
const assert=require('node:assert/strict')
require('./engine.js')
const {fixed}=globalThis.BattleSim
const skill=(base,faces=[0],rest={})=>({base,faces,...rest})
const run=(a,b,mode='attack',rolls=[],rest={})=>fixed({a,b,mode,...rest},rolls)
const zero=skill(0)
const ps=s=>s.hits.map(h=>h.p)

test('10〜12 能力補正は倍率・軽減・回避判定の外で、的中時だけ',()=>{
  assert.equal(run(skill(10,[0],{cap:5,out:[100]}),zero,'free',[5]).b.real,25)
  const r=run(skill(3,[0],{cap:5}),skill(0,[0],{r:6}),'free',[5])
  assert.deepEqual([r.b.normal,r.b.bonus,r.b.real],[0,5,5])
  // 回避側の能力補正は振らない（出目の指定はAの補正だけ）。
  const e=run(skill(10,[0],{cap:5}),skill(12,[0],{cap:4}),'evade',[5])
  assert.deepEqual([e.a.hits[0].hit,e.b.real],[false,0])
})
test('13 強硬ダイスは面数0で元の位置に復帰する',()=>{
  const a=skill(3,[4,4,4],{cap:6,hard:[3]})
  const cases=[[zero,'free',[2,4,3,5],31],[skill(17),'attack',[2,4,3,5],28],
    [skill(9),'attack',[1,1,1,1,1,1,1,2,5],15],[skill(18),'attack',[2,4,3,5,2,4,5,2,5],8]]
  for(const [b,mode,rolls,total] of cases) assert.equal(run(a,b,mode,rolls).b.real,total)
})
test('14 ダイス再使用は累積し、能力補正は最後に一度',()=>{
  const r=run(skill(3,[4,4],{cap:5,on:[{die:2,type:'再使用',limit:2}]}),zero,'free',[2,4,5,3,1])
  assert.deepEqual(ps(r.a),[5,9,12,13])
  assert.equal(r.b.real,44)
  assert.throws(()=>run(skill(3,[4],{on:[{die:1,type:'再使用'}]}),zero,'free',[1]),/上限/)
  assert.throws(()=>run(skill(3,[4],{on:[{type:'再使用',limit:1}]}),zero,'free',[1]),/打/)
})
test('復帰した強硬ダイスの再使用は面数0のまま',()=>{
  const r=run(skill(3,[4],{hard:[1],on:[{die:1,type:'再使用',limit:1}]}),skill(9),'attack',[4])
  assert.deepEqual(ps(r.a),[3,3])
})
test('15 荊棘は衝突と打のたびに自傷し、重絡が消滅を防ぐ',()=>{
  const r=run(skill(10,[0,0,0],{thorn:5,tangle:2}),skill(0,[0,0,0]))
  assert.deepEqual([r.a.real,r.a.thorn,r.a.tangle],[15,0,0])
  const e=run(skill(1,[0,0],{thorn:5,tangle:1}),skill(9),'evade')
  assert.deepEqual([e.a.real,e.a.thorn,e.b.real],[10,0,0])
  // 防御は自傷なしで、使用につき一度だけ消滅処理。
  const g=run(zero,skill(5,[0],{thorn:5,tangle:1}),'guard')
  assert.deepEqual([g.b.real,g.b.thorn,g.b.tangle],[0,5,0])
})
test('16 回数制限は発動した時だけ数え、的中時点の亀裂を見る',()=>{
  const on=[{die:1,type:'亀裂',value:2},{die:2,type:'亀裂',value:2},{type:'追加',value:3,fissure:1,limit:1}]
  const r=run(skill(0,[0,0,0],{on}),zero,'free')
  assert.equal(r.b.extra,3)
  assert.deepEqual(r.log.filter(x=>x.type==='追加').length,1)
  assert.equal(run(skill(0,[0,0,0],{on:[{type:'追加',value:3,fissure:1}]}),skill(0,[0],{fissure:1}),'free').b.extra,9)
})
test('17 亀裂は次の打から効き、倍率と軽減を受けない',()=>{
  const on=[{die:1,type:'亀裂',value:2},{die:2,type:'亀裂',value:2},{die:3,type:'追加',value:3}]
  const r=run(skill(0,[0,0,0],{on,out:[100]}),skill(0,[0],{fissure:2,r:9}),'free')
  assert.deepEqual([r.b.crack,r.b.real,r.b.fissure],[12,15,6])
})
test('18 破裂は同じ技の後の打で起爆し、起爆の打が消えると残る',()=>{
  const a=skill(5,[0,0,0],{on:[{die:1,type:'破裂',value:2},{die:2,type:'破裂',value:2},{die:3,type:'破裂爆発'}]})
  const r=run(a,zero,'free')
  assert.deepEqual([r.b.extra,r.b.rupture],[4,0])
  const lost=run(a,skill(5))
  assert.deepEqual([lost.b.extra,lost.b.rupture],[0,4])
})
test('19 牽制の半減は与増減に加算し、強硬を持つ相手には働かない',()=>{
  const a=skill(10,[0],{cap:5,curb:true,out:[50]})
  assert.equal(run(a,zero,'attack',[5]).b.real,15)
  assert.equal(run(a,skill(0,[0],{hard:[1]}),'attack',[5]).b.real,20)
})
test('牽制との衝突で消えた強硬は同値でも復帰しない。マッチの勝ちは不要',()=>{
  const b=skill(5,[0,0],{hard:[2]})
  assert.equal(run(skill(5),b).b.hits.length,2)
  const r=run(skill(5,[0],{curb:true}),b)
  assert.deepEqual([r.b.win,r.b.hits.length],[1,1])
})
test('20 自傷で倒れたら相手の勝ち。同時なら引き分け。強硬も出ない',()=>{
  const a=skill(9,[0,0],{hp:5,thorn:5,hard:[1,2]})
  const r=run(a,skill(0,[0,0]))
  assert.deepEqual([r.clashes,r.b.win,r.a.hits.length,r.b.hits.length],[1,1,0,0])
  assert.equal(run(a,skill(0,[0,0],{hp:1,thorn:1})).draw,1)
  // 連撃の途中なら残りと能力補正を失う。
  const f=run(skill(1,[0,0],{cap:4,hp:5,thorn:5}),zero,'free',[4])
  assert.deepEqual([f.b.real,f.a.skipped],[1,1])
})
test('21 防御に敗れても強硬は出る',()=>{
  const r=run(skill(3,[0,0,0],{cap:5,hard:[3]}),skill(11),'guard',[5,5,5])
  assert.deepEqual([r.b.win,r.b.gain,r.b.real,r.b.barrier],[1,11,0,3])
})
test('敗者の強硬は勝者の攻撃の後。引き分けでは出ず、守備は回避だけが反応する',()=>{
  const a=skill(1,[0],{hard:[1]}), b=skill(7)
  const r=run(a,b)
  assert.deepEqual(r.log.filter(x=>x.type==='攻撃').map(x=>x.側),['B','A'])
  assert.deepEqual([r.b.real,r.a.real],[1,7])
  assert.equal(run(a,skill(1,[0],{hard:[1]})).a.hits.length,0)
  // 待機の防御は使われずに残り、次の一方攻撃で発動する。
  const slot=(role,speed)=>({role,skill:skill(5),speed,slot:speed,from:0})
  const guard=run(a,b,'attack',[],{wait:[slot('guard',1)]})
  assert.deepEqual([guard.b.real,guard.b.uses],[1,1])
  const next=run(a,b,'attack',[],{wait:[slot('guard',1)],follow:[{skill:skill(1)}]})
  assert.deepEqual([next.b.real,next.b.uses],[1,2])
  // 待機の回避は、速い防御があっても先に反応し、残れば再回避する。
  const evade=run(a,b,'attack',[],{wait:[slot('guard',2),slot('evade',1)]})
  assert.deepEqual([evade.b.real,evade.b.win,evade.b.uses,evade.b.gain],[0,2,2,0])
  const again=run(a,b,'attack',[],{wait:[slot('evade',1)],follow:[{skill:skill(1)}]})
  assert.deepEqual([again.b.real,again.b.uses,again.b.avoids],[0,2,2])
  // 既存のバリアは強硬も吸収する。
  const g=run(a,{...b,barrier:3})
  assert.deepEqual([g.b.barrier,g.b.real],[2,0])
})
test('効果の書き方',()=>{
  require('./notation.js')
  const {parse}=globalThis.BattleNotation
  assert.deepEqual(parse('1:亀裂2、３：破裂爆発, *:追加3/1@1 2:再使用/2回@5',3),
    [{type:'亀裂',die:1,value:2},{type:'破裂爆発',die:3},{type:'追加',value:3,limit:1,fissure:1},{type:'再使用',die:2,limit:2,fissure:5}])
  assert.deepEqual(parse('',1),[])
  for(const bad of ['追加3','4:追加3','1:追加','1:破裂爆発2','1:再使用','*:再使用/1','1:毒2','1:再使用/0']) assert.throws(()=>parse(bad,3),/的中時効果/)
})
test('回避の残存率と再使用の平均は手計算と一致する',()=>{
  const {exact}=globalThis.BattleSim
  const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' '+y)
  for(const [base,faces,rate] of [[6,[5],.6],[3,[4,4],.75],[1,[3,3,3],8/9]])
    near(exact({a:skill(base,faces),b:skill(6,[5]),mode:'evade'}).b.kept,rate)
  for(const [limit,mean] of [[1,26.5],[2,39.5],[3,55]])
    near(exact({a:skill(3,[4,4],{cap:4,on:[{die:2,type:'再使用',limit}]}),b:zero,mode:'free'}).b.real,mean)
})
test('全規則を混ぜても内訳と確率が合う',()=>{
  const {sample}=globalThis.BattleSim
  const on=[{die:1,type:'亀裂',value:2},{die:2,type:'破裂',value:3},{die:3,type:'破裂爆発'},{type:'荊棘',value:1},{type:'重絡',value:1,limit:1},{die:2,type:'再使用',limit:1,fissure:1}]
  const s=skill(1,[3,3,3],{cap:4,on,hard:[3],hp:40,thorn:2,tangle:2,barrier:3,fear:2})
  for(const mode of ['attack','guard','free','evade']) for(const curb of [false,true]) {
    const r=sample({a:s,b:{...s,curb},mode,follow:[{skill:s}],wait:[{role:'guard',skill:s,speed:1,slot:1,from:0}]},2000,5)
    for(const t of [r.a,r.b]) {
      assert.ok(Math.abs(t.raw-t.real-t.absorbed-t.over)<1e-8)
      assert.ok(Math.abs(t.raw-t.normal-t.bonus-t.crack-t.prick-t.extra)<1e-8)
    }
    assert.ok(r.a.hits.every(h=>h.reach>=h.hit&&h.hit>=h.hp))
  }
})
