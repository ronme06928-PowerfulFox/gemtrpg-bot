// 技の数値案を比べる。技は「基礎+面数(カンマ区切り)」。末尾に「!3」で最後の打へ追加3点を付ける。
// node matrix.cjs table [技...]   総当たり。行がA、列がB、値は「Aの純勝率/Aの平均与−被」
// node matrix.cjs rank 段階 技...  同じ段階の単発を相手にした成績。段階は 弱 標準 強 大技
// 環境変数 N は試行数、CAP は双方の能力補正の面数、R は双方の各打の固定軽減。
require('./engine.js')
const {sample}=globalThis.BattleSim
const [mode,...args]=process.argv.slice(2)
const n=Number(process.env.N??4000), cap=Number(process.env.CAP??4), r=Number(process.env.R??0)
const singles={弱:'4+5',標準:'6+5',強:'7+7',大技:'9+9'}
const current=['4+5','6+5','7+7','9+9','2+3,3','3+4,4','4+5,5','5+7,7','0+3,3,3','1+3,4,4','2+4,4,4','3+5,5,5']
const skill=spec=>{
  const [base,rest]=spec.split('+'), [list,extra]=rest.split('!')
  const faces=list.split(',').map(Number)
  return {base:+base,faces,cap,r,hp:9999,on:extra?[{die:faces.length,type:'追加',value:+extra}]:[]}
}
const name=spec=>spec.replaceAll(',','・')
const run=(a,b,mode)=>sample({a:skill(a),b:skill(b),mode},n,42)
const pct=x=>(100*x).toFixed(0)
if(mode==='table'){
  const specs=args.length?args:current
  console.log(['A＼B',...specs.map(name),'平均'].join(','))
  for(const a of specs){
    const row=specs.map(b=>{ const r=run(a,b,'attack'); return [r.a.win,r.b.real-r.a.real] })
    const mean=[0,1].map(i=>row.reduce((s,x)=>s+x[i],0)/row.length)
    console.log([name(a),...[...row,mean].map(([w,d])=>pct(w)+'/'+d.toFixed(1))].join(','))
  }
}else if(mode==='rank'&&singles[args[0]]){
  const [rank,...specs]=args, single=singles[rank]
  console.log('段階,技,勝率,引分,与,被,差,一方攻撃,防御後%,回避後%,回避1打目%,末尾到達%')
  for(const a of specs){
    const m=run(a,single,'attack'), free=run(a,'0+0','free').b.real
    const g=run(a,single,'guard').b.real, e=run(a,single,'evade')
    console.log([rank,name(a),pct(m.a.win),pct(m.draw),...[m.b.real,m.a.real,m.b.real-m.a.real,free].map(x=>x.toFixed(1)),
      pct(g/free),pct(e.b.real/free),pct(e.a.hits[0].hit),pct(m.a.hits[skill(a).faces.length-1]?.reach??0)].join(','))
  }
}else throw Error('table か「rank 段階 技...」を指定してください')
