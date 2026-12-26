const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
// 素材と描き方はアプリと共用する。
const {fields,initial,image,HANDS,BELT}=PortraitFigure

const groups={face:'顔',hair:'髪',animal:'獣',outfit:'体・衣装',item:'持ち物',scene:'背景'}
let state={...initial}
const part=key=>PortraitFigure.part(state,key),grip=key=>PortraitFigure.grip(state,key)
const closed=()=>fields.eyes.options[state.eyes][2]
function ready(on){
  $('save').disabled=$('savePlain').disabled=!on
  $('saveScene').disabled=!on || !part('scene')
}
let turn=0
async function draw(){
  const mine=++turn
  ready(false)
  show()
  const list=await PortraitFigure.layers(state)
  if(mine!==turn)return   // 後から選んだ姿を先に描いた
  canvas.style.background=PortraitScene.backdrop(PortraitFigure.scene(state))
  PortraitFigure.compose(ctx,state,list)
  canvas.style.setProperty('--head',PortraitFigure.stature(state).up/-canvas.height*100+'%')
  ready(true)
}

// 表情は、目・眉・口がそろっている時の番号。
const chosen=key=>key!=='face'?state[key]:state.brow===state.eyes && state.mouth===state.eyes?state.eyes:null
function show(){
  for(const key of ['face',...Object.keys(fields)])for(const btn of $(key).querySelectorAll('button')){
    const on=btn.value===String(chosen(key))
    btn.classList.toggle('on',on)
    btn.setAttribute('aria-pressed',on)
  }
  for(const key in fields)if(fields[key].palette)$(key).querySelector('input').value=state[key]||'#808080'
  $('fur').parentElement.hidden=!part('ears') && !part('tail')
  $('iris').parentElement.hidden=!!closed()
  $('tone').parentElement.hidden=part('scene')!=='sigil'
}
function choose(key,value){
  if(key==='face')state.eyes=state.brow=state.mouth=value
  else state[key]=value
  return draw()
}
function button(key,label,value){
  const btn=document.createElement('button')
  btn.textContent=label
  btn.value=value
  btn.onclick=()=>choose(key,value)
  $(key).append(btn)
  return btn
}
function field(key,title,options){
  const box=document.createElement('div')
  box.innerHTML=`<h2>${title}</h2><div class="options" id="${key}"></div>`
  $('fields').append(box)
  options?.forEach(([label],i)=>button(key,label,i))
}
for(const [key,{title,options,palette,none}] of Object.entries(fields)){
  if(key==='eyes')field('face','表情',fields.brow.options)
  field(key,title,options)
  if(!palette)continue
  if(none)button(key,none,'')
  for(const [name,color] of Object.entries(palette)){
    const btn=button(key,'',color)
    btn.className='swatch'
    btn.title=name
    btn.setAttribute('aria-label',name)
    btn.style.background=color
  }
  const input=document.createElement('input')
  input.type='color'
  input.title=title+'を自由に選ぶ'
  input.setAttribute('aria-label',input.title)
  input.oninput=()=>choose(key,input.value)
  $(key).append(input)
}

for(const [key,title] of Object.entries(groups)){
  const label=document.createElement('label')
  label.innerHTML=`<input type="checkbox" value="${key}">${title}`
  $('locks').append(label)
}
const locks=[...$('locks').querySelectorAll('input')]
const locked=()=>locks.map(input=>input.checked)
function updateLocks(values){
  locks.forEach((input,i)=>input.checked=values[i])
  $('reroll').disabled=values.every(Boolean)
}
for(const input of locks)input.onchange=()=>updateLocks(locked())
let previousRoll
function setUndo(value){
  previousRoll=value
  $('undoRoll').disabled=!value
}
function buildStatus(message,result=''){
  $('buildStatus').textContent=message
  $('buildStatus').dataset.result=result
}
const pick=list=>list[Math.floor(Math.random()*list.length)]
$('reroll').onclick=()=>{
  setUndo({...state})
  const kept=locks.filter(input=>input.checked).map(input=>input.value)
  for(const [key,{group,options,palette,none}] of Object.entries(fields)){
    // 背景の「なし」は枠なしの駒になるので、抽選では選ばない。
    if(!kept.includes(group))state[key]=options?pick([...options.keys()].filter(i=>key!=='scene' || options[i][1])):pick([...Object.values(palette),...(none?['']:[])])
  }
  // 眉と口は目と同じ表情に、尾は獣耳と同じ獣にそろえる。
  if(!kept.includes('face'))state.brow=state.mouth=state.eyes
  if(!kept.includes('animal'))state.tail=Math.max(0,fields.tail.options.findIndex(o=>o[1]===part('ears')))
  buildStatus('抽選前の姿に一度だけ戻せます。')
  draw()
}
$('undoRoll').onclick=()=>{
  state=previousRoll
  setUndo(null)
  buildStatus('抽選前の姿に戻しました。')
  draw()
}

const title=()=>fields.outfit.options[state.outfit][0]
const currentBuild=()=>({format:'maker77',parts:{...state},locks:locked()})
function download(url,name){
  const a=document.createElement('a')
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
const toBlob=from=>new Promise(done=>from.toBlob(done))
async function downloadPortrait(from,label){
  download(URL.createObjectURL(await toBlob(from)),`ジェムリア_${title()}${label}.png`)
  buildStatus('画像の保存を開始しました。')
}
$('savePlain').onclick=()=>downloadPortrait(canvas,'')
$('saveScene').onclick=async()=>{
  const whole=canvas.cloneNode(),scene=new Image()
  scene.src=canvas.style.background.match(/url\("?([^")]+)/)[1]
  await scene.decode()
  const c=whole.getContext('2d')
  c.drawImage(scene,0,0,whole.width,whole.height)
  c.drawImage(canvas,0,0)
  await downloadPortrait(whole,'_背景つき')
}
$('exportBuild').onclick=()=>{
  download(URL.createObjectURL(new Blob([JSON.stringify(currentBuild(),null,2)],{type:'application/json'})),`立ち絵の工房_${title()}.json`)
  buildStatus('編集データの保存を開始しました。')
}
function validBuild(data){
  const parts=data?.parts
  return data?.format==='maker77' && Array.isArray(data.locks) && data.locks.length===locks.length &&
    data.locks.every(v=>typeof v==='boolean') && !!parts && Object.keys(parts).length===Object.keys(fields).length &&
    Object.entries(fields).every(([key,{options,none}])=>options
      ?Number.isInteger(parts[key]) && !!options[parts[key]]
      :typeof parts[key]==='string' && (/^#[0-9a-f]{6}$/i.test(parts[key]) || !!none && parts[key]===''))
}
async function openBuild(data){
  if(!validBuild(data)){
    buildStatus('読み込めません。今の工房で保存した編集データを選んでください。','error')
    return draw()
  }
  state={...data.parts}
  updateLocks(data.locks)
  setUndo(null)
  await draw()
  buildStatus('保存した姿と、再抽選で残す部分を復元しました。','ok')
}
$('importBuild').onclick=()=>$('buildFile').click()
$('buildFile').onchange=async event=>{
  const file=event.target.files[0]
  if(!file)return
  event.target.value=''
  let data
  try{
    if(file.size<=16384)data=JSON.parse(await file.text())
  }catch{}
  await openBuild(data)
}
function zoom(on){
  $('stage').classList.toggle('zoom',on)
  $('zoom').textContent=on?'全身に戻す':'顔を拡大'
}
$('zoom').onclick=()=>zoom(!$('stage').classList.contains('zoom'))
$('reset').onclick=()=>{
  updateLocks(locks.map(()=>false))
  setUndo(null)
  zoom(false)
  buildStatus('初期状態に戻しました。')
  state={...initial}
  draw()
}

// アプリの枠の中では、保存の代わりに、姿の記録を枠に付いた onPortrait へ渡す。
// 枠に portrait が付いていれば、その記録の姿から始める。
const frame=window.frameElement?.onPortrait && window.frameElement
if(frame){
  document.body.classList.add('embedded')
  $('save').textContent='この立ち絵を使う'
  $('saveStatus').textContent='背景は、戦闘画面の金枠の駒などで後ろに重なります。探索では背景なしで立ちます。'
  if(frame.portrait)state=PortraitFigure.read(frame.portrait)
}
$('save').onclick=()=>frame?frame.onPortrait(PortraitFigure.url(state)):downloadPortrait(canvas,'')
draw()
