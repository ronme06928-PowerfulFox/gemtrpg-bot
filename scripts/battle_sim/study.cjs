// 三連の能力格差と、一要因ずつ変えたときの成績をCSVで標準出力する。
require('./engine.js')
require('./compare.js')
const {sample}=globalThis.BattleSim
const {conditions,factors}=globalThis.BattleCompare
const a={base:1,faces:[3,3,3],cap:4,out:[]}
const b={base:6,faces:[5],cap:4,inc:[]}
console.log('factor,x,y,win,draw,reach1,reach2,reach3,given,taken')
for(const key of Object.keys(factors)){
  const from=key==='tangle'?{...a,thorn:5}:a
  for(const {x,y,c} of conditions({a:from,b,mode:'attack'},key)){
    const r=sample(c,10000,42)
    const row=[r.a.win,r.draw,...[0,1,2].map(i=>r.a.hits[i]?.reach??0),r.b.real,r.a.real]
    console.log([key,x,y??'',...row.map(v=>v.toFixed(4))].join(','))
  }
}
// 守備は同じ仮の数値で、敵技1回と2回を比較する。
for(const mode of ['free','guard','evade']){
  for(const count of [1,2]){
    const c={a,b,mode}
    if(count===2) c.follow=[{skill:a}]
    const r=sample(c,10000,42)
    const row=[r.a.win/(r.a.win+r.b.win+r.draw||1),r.draw,...r.a.hits.map(h=>h.reach/r.a.uses),r.b.real,r.a.real]
    console.log([mode,count,'',...row.map((v,i)=>mode==='free'&&i<2?'':v.toFixed(4))].join(','))
  }
}
// 手数ごとに、回避・亀裂・荊棘・再使用の効き方を比べる。
const skills=[['単発',{...b,out:[]}],['双撃',{base:3,faces:[4,4],cap:4}],['三連',a]]
const zero={base:0,faces:[0]}
console.log('skill,evade_kept,evade_hp,free,free_crack3,free_thorn5_tangle2_self,free_again_last1')
for(const [name,s] of skills){
  const free=x=>sample({a:{...s,...x.a},b:{...zero,...x.b},mode:'free'},10000,42)
  const evade=sample({a:s,b,mode:'evade'},10000,42)
  const last=s.faces.length
  const row=[evade.b.kept,evade.b.real,free({}).b.real,free({b:{fissure:3}}).b.real,free({a:{thorn:5,tangle:2}}).a.real,
    free({a:{on:[{die:last,type:'再使用',limit:1}]}}).b.real]
  console.log([name,...row.map(v=>v.toFixed(3))].join(','))
}
// 三連の③に強硬を付けた場合と、相手が牽制の場合。
console.log('hard,win,given,taken,reach3')
for(const [name,hard,curb] of [['なし',[],false],['③強硬',[3],false],['③強硬・相手牽制',[3],true],['なし・相手牽制',[],true]]){
  const r=sample({a:{...a,hard},b:{...b,curb},mode:'attack'},10000,42)
  console.log([name,...[r.a.win,r.b.real,r.a.real,r.a.hits[2]?.reach??0].map(v=>v.toFixed(3))].join(','))
}
