'use strict'
const $=id=>document.getElementById(id)
const fmt=x=>x.toFixed(2)
const pct=x=>x==null?'—':(x*100).toFixed(1)+'%'
const ratio=(v,n)=>n?v/n:null
const field=(id,title,v,min=0,max=999)=>`<label>${title}<input id="${id}" type="number" value="${v}" min="${min}" max="${max}"></label>`
const list=(id,title,v)=>`<label>${title}<input id="${id}" value="${v}"></label>`
const presets=[[6,'5'],[3,'4,4'],[1,'3,3,3'],[1,'3,3,3','1:破裂2, 2:破裂2, 3:破裂爆発']]
for(const id of ['a','b']){
  const [base,faces]=presets[id==='a'?2:0]
  $('actors').insertAdjacentHTML('beforeend',`<div class="${id}">
    <div class="name"><strong>${id==='a'?'A　仕掛ける側':'B　受ける側'}</strong>
    <select id="${id}Preset" aria-label="技の例"><option value="">技の例を選択</option><option value="0">単発 6＋1d5</option><option value="1">双撃 3＋2d4</option><option value="2">三連 1＋3d3</option><option value="3">砕晶三連（③破裂爆発）</option></select></div>
    <div class="grid">
      ${field(id+'Base','基礎威力',base,-999)}${list(id+'Faces','各面',faces)}${field(id+'Cap','能力補正',4)}
      ${field(id+'Hp','HP',120,1,99999)}${field(id+'Barrier','バリア',0)}${field(id+'Fear','戦慄',0)}
    </div>
    <details><summary>威力・ダメージの補正</summary><div class="grid">
      ${field(id+'Dice','全技面 ±',0,-999)}${field(id+'M','マッチ ±',0,-999)}${field(id+'Flat','各打 A ±',0,-999)}
      ${list(id+'Out','与増減 %','0')}${list(id+'Inc','被増減 %','0')}${field(id+'R','固定軽減 R',0)}
    </div><p>増減は整数％をカンマで列記。例 30,-20。</p></details>
    <details><summary>状態異常・特殊効果</summary><div class="grid">
      ${field(id+'Fissure','亀裂',0)}${field(id+'Thorn','荊棘',0)}${field(id+'Tangle','荊棘重絡',0)}
      ${field(id+'Rupture','破裂',0)}${list(id+'Hard','強硬の打','')}<label>牽制<select id="${id}Curb"><option value="">なし</option><option value="1">あり</option></select></label>
    </div>${list(id+'On','的中時効果','')}
    <p>「打:種類と値/回数@亀裂」をカンマで列記。打の * は全打、回数はスキルごとの上限、@ は必要な亀裂。種類は 追加・亀裂・破裂・荊棘・重絡・戦慄・破裂爆発・再使用。<br>例　1:亀裂2, *:追加3/1, 2:再使用/2@5。強硬の打は 3 や 1,3 のように指定。</p></details></div>`)
  $(id+'Preset').onchange=e=>{
    if(e.target.value==='')return
    const [b,f,on='']=presets[e.target.value]
    $(id+'Base').value=b
    $(id+'Faces').value=f
    $(id+'On').value=on
    $(id+'Hard').value=''
    $(id+'Curb').value=''
    e.target.value=''
  }
}
for(const [key,[name]] of Object.entries(BattleCompare.factors)) $('factor').add(new Option(name,key))
function num(id){
  const f=$(id)
  if(f.value===''||!f.checkValidity()) throw Error(f.parentElement.textContent+' は '+f.min+'〜'+f.max+' の整数で入力してください')
  return Number(f.value)
}
function array(id,min=0,max=999,limit=8){
  const s=$(id).value.trim()
  if(!s)return []
  const xs=s.split(/[,，、\s]+/)
  if(xs.length>limit||xs.some(x=>! /^-?\d+$/.test(x)||+x<min||+x>max))
    throw Error($(id).parentElement.textContent.trim()+' は '+min+'〜'+max+' の整数を最大'+limit+'個指定してください')
  return xs.map(Number)
}
function actor(id){
  const n=k=>num(id+k)
  const faces=array(id+'Faces')
  if(!faces.length) throw Error('各面を1〜8個指定してください')
  const hard=array(id+'Hard',1,faces.length), on=BattleNotation.parse($(id+'On').value,faces.length)
  return {faces,hard,on,curb:$(id+'Curb').value!=='',fissure:n('Fissure'),thorn:n('Thorn'),tangle:n('Tangle'),rupture:n('Rupture'),base:n('Base'),cap:n('Cap'),hp:n('Hp'),barrier:n('Barrier'),fear:n('Fear'),
    dice:n('Dice'),m:n('M'),flat:n('Flat'),r:n('R'),out:array(id+'Out',-999),inc:array(id+'Inc',-999)}
}
function config(){
  const a=actor('a'),b=actor('b'),mode=$('mode').value
  const c={a,b,mode}, follow=num('follow'),end=num('end'),role=$('wait').value
  if(follow||end||role){
    c.follow=Array.from({length:follow},()=>({skill:a}))
    c.wait=role?[{role,skill:b,slot:1,speed:1,from:1}]:[]
    c.end=end
  }
  return c
}
function table(head,rows,cls=''){
  const row=(xs,t)=>'<tr>'+xs.map(x=>'<'+t+'>'+x+'</'+t+'>').join('')+'</tr>'
  return '<div class="scroll"><table class="'+cls+'"><thead>'+row(head,'th')+'</thead><tbody>'+rows.map(xs=>row(xs,'td')).join('')+'</tbody></table></div>'
}
function stats(){
  const c=config(), seed=num('seed'), n=num('count'), exact=$('method').value==='exact'
  const r=exact?BattleSim.exact(c):BattleSim.sample(c,n,seed)
  const {a,b,draw}=r, m=a.win+b.win+draw
  const rate=v=>pct(ratio(v,m))
  const sideRows=[]
  for(const [id,s] of [['A',a],['B',b]]){
    const attacks=id==='A'||c.mode==='attack'
    if(!attacks) continue
    c[id.toLowerCase()].faces.forEach((_,i)=>{
      const z=s.hits[i]||{reach:0,hit:0,hp:0,all:0,again:0}
      sideRows.push([id+' 第'+(i+1)+'打',...[z.reach,z.hit,z.hp,z.all].map(v=>pct(ratio(v,s.uses))),fmt(ratio(z.again,s.uses)??0)])
    })
  }
  const rows=[['算出','raw'],['通常','normal'],['亀裂','crack'],['荊棘の自傷','prick'],['追加・起爆・終了時','extra'],['バリア吸収','absorbed'],['実HP減少','real'],['過剰','over'],['バリア獲得','gain'],['破壊回数','breaks'],['自然消滅','expired'],['残量','barrier'],['戦慄消費','spent'],['使用数','uses'],['撃破で未実行（攻撃側）','skipped']]
  const win=ratio(a.win,m), loss=ratio(b.win,m)
  const err=!exact&&!c.follow&&m && n*Math.min(win,1-win)>=10?('　A勝率の概算誤差 ±'+(196*Math.sqrt(win*(1-win)/n)).toFixed(2)+'pt（95%・正規近似）'):''
  $('stats').innerHTML=(m?`<div class="totals"><b>A　${rate(a.win)}</b>引分 ${rate(draw)}<b>${rate(b.win)}　B</b></div>
  <div class="bar"><i style="width:${win*100}%"></i><i style="width:${loss*100}%;margin-left:auto"></i></div>`:'<strong>一方攻撃　勝敗なし</strong>')+
    `<p>${exact?'全列挙 '+r.cases+' 経路':'反復 '+n+' 回　種 '+seed}　マッチ進行 平均 ${fmt(r.clashes)} 回　平均マッチ ${fmt(m)} 回${err}</p>`+
    table(['被害と消費の平均','A','B'],rows.map(([name,k])=>[name,fmt(a[k]),fmt(b[k])]).concat([
      ['勝利報酬の回数',fmt(a.reward),fmt(b.reward)],['敗北記録の回数',fmt(a.loss),fmt(b.loss)],
      ['戦闘不能率',pct(a.ko),pct(b.ko)],['敗北時の敵末尾阻止',...[a,b].map(s=>pct(ratio(s.stopped,s.eligible)))],
      ['再回避継続',...[a,b].map(s=>pct(ratio(s.kept,s.avoids)))] ]))+
    '<p>勝率は成立マッチ単位。被害は受けた側で集計。後続ありの場合はラウンド合計の平均。</p>'+
    table(['使用あたり','到達','的中','HP減少','追加込み','再使用回数'],sideRows)
}
function show(r){
  const el=$('events')
  el.replaceChildren()
  for(const {type,...data} of r.log){
    const entry=document.createElement('div')
    entry.className='event'
    const b=document.createElement('b')
    b.textContent=type==='衝突結果'?'マッチ進行':type==='待機発動'?'防御・回避の反応':type
    const t=document.createElement('span')
    t.textContent=Object.entries(data).map(([k,v])=>k+' '+(Array.isArray(v)?'['+v.join(', ')+']':v)).join('　')
    entry.append(b,t)
    el.append(entry)
  }
  el.scrollTop=0
}
function random(seed){
  const {result,values}=BattleSim.replay(config(),seed)
  $('values').value=values.join(',')
  show(result)
}
let generation=0
async function compare(){
  const key=$('factor').value, n=num('count'), seed=num('seed')
  const request=++generation
  const initial=config()
  const jobs=BattleCompare.conditions(initial,key)
  const rows=[]
  for(const {x,y,c} of jobs){
    $('comparison').textContent='比較中　'+(rows.length+1)+' / '+jobs.length
    await new Promise(resolve=>setTimeout(resolve,0))
    if(request!==generation)return
    const {a,b,draw}=BattleSim.sample(c,n,seed)
    rows.push({x,y,w:ratio(a.win,a.win+b.win+draw),a,b})
  }
  const levels=BattleCompare.levels
  const labels=key==='gap'?['A ＼ B',...levels]:['値','A勝率','A与HP','A被HP','A各打到達率']
  const data=key==='gap'?levels.map(x=>[x,...rows.filter(r=>r.x===x).map(r=>pct(r.w))]):
    rows.map(({x,w,a,b})=>[x,pct(w),fmt(b.real),fmt(a.real),initial.a.faces.map((_,i)=>pct(a.hits[i]?.reach??0)).join(' / ')])
  const el=$('comparison')
  el.innerHTML='<p>'+BattleCompare.factors[key][0]+'　各 '+n+' 回　種 '+seed+'</p>'+table(labels,data,key==='gap'?'matrix':'')
  const peak=Math.max(1,...rows.flatMap(r=>[r.a.real,r.b.real]))
  for(const tr of el.querySelectorAll('tbody tr')){
    if(key!=='gap'){
      for(const i of [2,3]){
        const cell=tr.cells[i]
        const width=100*Number(cell.textContent)/peak
        cell.style.background='linear-gradient(to right,'+(i===2?'#d4ece5':'#f3dace')+' '+width+'%,transparent '+width+'%)'
      }
    }
    for(const td of [...tr.cells].slice(1,key==='gap'?6:2)){
      const p=parseFloat(td.textContent)
      if(Number.isFinite(p)) td.style.background='linear-gradient(to right,#b6dfd4 '+p+'%,transparent '+p+'%)'
    }
  }
}
function safe(fn){
  return async()=>{
    $('error').textContent=''
    try{await fn()}catch(e){
      $('error').textContent=e.message
      $('error').scrollIntoView({block:'center'})
    }
  }
}
const controls=[...document.querySelectorAll('input:not([type=file]),select')]
function clear(){
  generation++
  for(const id of ['stats','comparison','events','error']) $(id).replaceChildren()
}
for(const el of controls) el.addEventListener('input',()=>{
  if(el.id==='values') $('events').replaceChildren()
  else if(el.id==='factor') { generation++; $('comparison').replaceChildren() }
  else clear()
})
$('calc').onclick=safe(stats)
$('random').onclick=safe(()=>random(Date.now()))
$('replay').onclick=safe(()=>show(BattleSim.fixed(config(),array('values',1,2000,4096))))
$('sweep').onclick=safe(compare)
$('save').onclick=safe(()=>{
  config()
  const fields=Object.fromEntries(controls.map(el=>[el.id,el.value]))
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify({version:2,fields},null,2)],{type:'application/json'}))
  link.download='gemria-battle.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
})
$('load').onchange=safe(async()=>{
  const file=$('load').files[0]
  $('load').value=''
  if(!file)return
  if(file.size>100000) throw Error('条件ファイルが大きすぎます')
  const {version,fields}=JSON.parse(await file.text())
  if(version!==2||controls.some(el=>typeof fields?.[el.id]!=='string'||(el.options&&![...el.options].some(o=>o.value===fields[el.id]))))
    throw Error('条件ファイルを確認してください')
  const old=controls.map(el=>el.value)
  try{
    for(const el of controls) el.value=fields[el.id]
    config()
    num('seed')
    num('count')
  } catch(e){
    controls.forEach((el,i)=>el.value=old[i])
    throw e
  }
  clear()
  stats()
})
safe(()=>{stats();random(num('seed'))})()
