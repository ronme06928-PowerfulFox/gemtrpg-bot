// 防御と回避の数値を変え、12種の攻撃を1〜3回受けたときの被害率をCSVで出す。
// 使い方: node defense.cjs guard 8+5 10+5 / node defense.cjs evade 4+5 3+4,4
// 数値は無対抗を100とした割合で「HP減少/的中数」。2つ目以降の引数は「基礎+面数(カンマ区切り)」。
// 環境変数 CAP は能力補正の面数「攻撃側,受ける側」、N は試行数。
require('./engine.js')
const {sample}=globalThis.BattleSim
const [mode,...specs]=process.argv.slice(2)
if(!['guard','evade'].includes(mode)||!specs.length) throw Error('guard か evade と、8+5 のような数値を指定してください')
const [atk,def]=(process.env.CAP??'4,4').split(',').map(Number), n=Number(process.env.N??3000)
const ranks=['弱','標準','強','大技']
const skills={単発:[[4,[5]],[6,[5]],[7,[7]],[9,[9]]],双撃:[[2,[3,3]],[3,[4,4]],[4,[5,5]],[5,[7,7]]],三連:[[0,[3,3,3]],[1,[3,4,4]],[2,[4,4,4]],[3,[5,5,5]]]}
console.log('対応,回数,'+Object.keys(skills).flatMap(k=>ranks.map(r=>k+r)).join(',')+',平均')
for(const spec of specs){
  const [base,faces]=spec.split('+')
  const b={base:+base,faces:faces.split(',').map(Number),cap:def,hp:9999}
  for(const count of [1,2,3]){
    const row=Object.values(skills).flat().map(([base,faces])=>{
      const a={base,faces,cap:atk}, follow=Array.from({length:count-1},()=>({skill:a}))
      const [x,y]=[mode,'free'].map(mode=>{
        const r=sample({a,b,mode,follow},n,42)
        return [r.b.real,r.a.hits.reduce((s,h)=>s+(h?.hit??0),0)]
      })
      return x.map((v,i)=>100*v/y[i])
    })
    row.push([0,1].map(i=>row.reduce((s,x)=>s+x[i],0)/row.length))
    console.log([mode+' '+spec.replaceAll(',','・'),count,...row.map(x=>x.map(v=>v.toFixed(0)).join('/'))].join(','))
  }
}
