const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
const [WIDTH,HEIGHT]=[864,1152]

// 選ぶ項目。options は選択肢の名前と素材の名前（衣装は元の色と握った手、背中へ下ろす髪は back、閉じた目は closed、持ち物は握る点と傾きの度数が続く）、palette は色。'' は元の色（獣の毛は髪の色）に従う。
const fields={
  body:{title:'体',group:'outfit',options:[['女性','female'],['男性','male']]},
  outfit:{title:'衣装',group:'outfit',options:[['魔術師','mage','#60406a'],['革鎧','leather','#425845'],
    ['神官','priest','#276bd7'],['重鎧','armor','#813238','armor'],['軽装','scout','#313c54','scout']]},
  cloth:{title:'衣装の色',group:'outfit',none:'元の色',palette:{紫:'#60406a',藍:'#34487e',青緑:'#2c6670',深緑:'#42603f',深紅:'#84303b',茶:'#74543a',墨:'#3d3f4b',生成り:'#c9bb9d'}},
  hair:{title:'髪型',group:'hair',options:[['ボブ','short-bob'],['ロング','long','back'],['ポニーテール','ponytail'],['ツインテール','twintails'],['ショート','short'],['無造作','medium']]},
  dye:{title:'髪の色',group:'hair',palette:{栗:'#b2593a',金:'#d9ab52',茶:'#76503b',黒:'#373c52',銀:'#b4bcce',紅:'#b33842',桜:'#dc8fa4',藤:'#8d76b8',青:'#4d74ac',緑:'#5a8a62'}},
  eyes:{title:'目',group:'face',options:[['まつ毛あり','calm'],['切れ長','stern'],['笑顔','smile','closed'],['驚き','surprise'],['困り','worry'],['怒り','anger'],['不敵','smirk']]},
  iris:{title:'瞳の色',group:'face',palette:{翠:'#2f8a76',青:'#3a6c9c',鋼:'#46637a',琥珀:'#bd8132',紅:'#b0404c',紫:'#7d59a8',茶:'#80573c',灰:'#75798a'}},
  brow:{title:'眉',group:'face',options:[['おだやか','calm'],['きりり','stern'],['笑顔','smile'],['驚き','surprise'],['困り','worry'],['怒り','anger'],['不敵','smirk']]},
  mouth:{title:'口',group:'face',options:[['微笑み','calm'],['一文字','stern'],['笑顔','smile'],['驚き','surprise'],['困り','worry'],['怒り','anger'],['不敵','smirk']]},
  ears:{title:'獣耳',group:'animal',options:[['なし',''],['狐','fox'],['猫','cat'],['犬','dog'],['兎','rabbit']]},
  tail:{title:'尾',group:'animal',options:[['なし',''],['狐','fox'],['猫','cat'],['犬','dog']]},
  fur:{title:'毛の色',group:'animal',none:'髪に合わせる',palette:{狐色:'#b45a30',茶:'#76503b',黒:'#373c52',灰:'#8d909c',白:'#e2dccf'}},
  weapon:{title:'武器',group:'item',options:[['なし',''],['剣','sword',[110,564,14]],['杖','staff',[110,638,-3]],['槍','spear',[110,688,-4]],['弓','bow',[75,618,6]]]},
  offhand:{title:'盾・魔導書',group:'item',options:[['なし',''],['盾','shield',[108,634,-4]],['魔導書','book',[60,8,3]]]},
  scene:{title:'背景',group:'scene',options:[['紋章','sigil'],['遺跡','ruins'],['なし','']]},
  tone:{title:'紋章の色',group:'scene',palette:{紫:'#563a8c',青:'#465c96',青緑:'#346c70',緑:'#30684c',金:'#80682c',茶:'#785434',紅:'#8c343c',桜:'#96486e'}},
}
const groups={face:'顔',hair:'髪',animal:'獣',outfit:'体・衣装',item:'持ち物',scene:'背景'}
const initial={
  body:0,outfit:0,cloth:'',hair:0,dye:fields.dye.palette.栗,eyes:0,iris:fields.iris.palette.翠,brow:0,mouth:0,
  ears:1,tail:1,fur:'',weapon:0,offhand:0,scene:0,tone:fields.tone.palette.紫,
}
// 衣装ごとの手の位置（親指と他の指のすき間の上端）。女性・男性の順で、画面左の手、画面右の手。
const HANDS={
  mage:[[253,722,612,722],[280,727,581,728]],leather:[[265,722,598,722],[281,727,580,728]],
  priest:[[264,722,600,722],[283,728,580,728]],armor:[[262,722,601,722],[262,722,601,722]],
  scout:[[266,726,598,728],[277,727,585,727]],
}
// 魔導書を下げる腰帯の上端の高さ。
const BELT={mage:593,leather:610,priest:598,armor:609,scout:621}
// 握った手に替えるときに消す、開いた手の範囲（画面左の手の位置から）。画面右の手は左右を逆にする。
const CUT=[[-38,-24],[20,-24],[21,-15],[27,-13],[23,28],[14,40],[8,62],[-42,62]]
let state={...initial}
const part=key=>fields[key].options[state[key]][1]
const closed=()=>fields.eyes.options[state.eyes][2]

const images={}
function image(name){
  return images[name]??=(async()=>{
    const im=new Image()
    im.src=`parts/${name}.webp`
    await im.decode()
    return im
  })()
}

// 灰色の層に色を当てる。0 が線、150 が地の色、255 が光沢。
const LINE=[33,25,18]
const tints=new Map()
async function tint(name,color){
  const key=name+color
  if(!tints.has(key)){
    const im=await image(name)
    const layer=new OffscreenCanvas(WIDTH,HEIGHT),c=layer.getContext('2d')
    c.drawImage(im,0,0)
    const pixels=c.getImageData(0,0,WIDTH,HEIGHT),d=pixels.data
    const base=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
    const ramp=base.map((v,k)=>Uint8ClampedArray.from({length:256},(_,g)=>
      g<150?LINE[k]+(v-LINE[k])*g/150:v+(255-v)*.4*(g-150)/105))
    for(let i=0;i<d.length;i+=4)if(d[i+3])for(let k=2;k>=0;k--)d[i+k]=ramp[k][d[i]]
    c.putImageData(pixels,0,0)
    if(tints.size>40)tints.clear()
    tints.set(key,layer)
  }
  return tints.get(key)
}

// 紋章の背景。頭の後ろに金の輪と宝石、足元に光を置く。
function sigil(c){
  const {width:w,height:h}=canvas,x=w/2,y=400,turn=Math.PI*2,gold='#d9b56a'
  const rgb=[1,3,5].map(i=>parseInt(state.tone.slice(i,i+2),16))
  // k が負なら暗く、正なら明るくする。
  const shade=(k,a=1)=>`rgba(${rgb.map(v=>Math.round(k<0?v*(1+k):v+(255-v)*k))},${a})`
  const at=(r,a,cx=x,cy=y)=>[cx+r*Math.cos(a),cy+r*Math.sin(a)]
  const glow=(cx,cy,r,stops)=>{
    const g=c.createRadialGradient(cx,cy,0,cx,cy,r)
    stops.forEach(([stop,color])=>g.addColorStop(stop,color))
    c.fillStyle=g
    c.fillRect(0,-h,w,h*2)
  }
  const line=(width,alpha,path)=>{
    c.globalAlpha=alpha
    c.lineWidth=width
    c.beginPath()
    path()
    c.stroke()
    c.globalAlpha=1
  }
  const diamond=points=>{
    points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p))
    c.closePath()
  }
  c.save()
  c.fillStyle=shade(-.72)
  c.fillRect(0,0,w,h)
  glow(x,y,640,[[0,shade(.36,.95)],[.45,shade(-.1,.8)],[1,shade(-.6,0)]])
  glow(x,520,860,[[.55,'#04040e00'],[1,'#04040e8c']])
  c.strokeStyle=gold
  for(const [r,width,alpha] of [[345,12,1],[316,4,.8],[262,4,.55]])line(width,alpha,()=>c.arc(x,y,r,0,turn))
  line(4,.7,()=>{
    for(let i=0;i<48;i++){
      c.moveTo(...at(316,i*turn/48))
      c.lineTo(...at(i%2?302:290,i*turn/48))
    }
  })
  for(const tilt of [0,turn/8])line(4,.5,()=>diamond([0,1,2,3].map(i=>at(316,tilt+i*turn/4))))
  for(let i=0;i<8;i++){
    const a=i*turn/8,size=i%2?24:40
    line(7,1,()=>{
      diamond([0,1,2,3].map(k=>at(k%2?size*.6:size,a+k*turn/4,...at(345,a))))
      c.fillStyle=shade(.5)
      c.fill()
    })
  }
  c.translate(0,h-38)
  c.scale(1,.2)
  glow(x,0,420,[[0,shade(.35,.7)],[1,shade(0,0)]])
  line(8,.6,()=>c.arc(x,0,330,0,turn))
  c.restore()
}

// 持ち物を置く所 at と、握る手。side は画面左の手が 1、右の手が -1。盾は手を隠し、魔導書は腰に下げるので、開いた手のままでよい。
function grip(key){
  const [,item,hold]=fields[key].options[state[key]],left=key==='weapon'
  if(!item)return
  if(item==='book')return {item,hold,at:[493,BELT[part('outfit')]]}
  const [x,y]=HANDS[part('outfit')][state.body].slice(left?0:2)
  const side=left?1:-1
  return {item,hold,at:[x-side*4,y-10],x,y,side,hand:item!=='shield' && 'hand-'+(fields.outfit.options[state.outfit][3]??'bare')}
}
// 握った手に替えるために、開いた手を消した衣装。
function cut(cloth,grips){
  const layer=new OffscreenCanvas(WIDTH,HEIGHT),c=layer.getContext('2d')
  for(const im of cloth)c.drawImage(im,0,0)
  c.globalCompositeOperation='destination-out'
  for(const {x,y,side} of grips){
    c.beginPath()
    for(const [dx,dy] of CUT)c.lineTo(x+side*dx,y+dy)
    c.fill()
  }
  return layer
}
// 手のひら、持ち物、指の順に重ねる。手は少し上げて袖口に重ね、手首の曲がりを見せない。
async function held({item,hold:[gx,gy,tilt],at,side,hand}){
  const [thing,palm,fingers]=await Promise.all([image('item-'+item),...hand?[image(hand+'-back'),image(hand)]:[]])
  const layer=new OffscreenCanvas(WIDTH,HEIGHT),c=layer.getContext('2d')
  const put=(im,draw)=>{
    if(!im)return
    c.save()
    c.translate(...at)
    draw()
    c.restore()
  }
  const fist=im=>put(im,()=>{
    c.scale(side,1)
    c.drawImage(im,-60,-60)
  })
  fist(palm)
  put(thing,()=>{
    c.rotate(tilt*Math.PI/180)
    c.drawImage(thing,-gx,-gy)
  })
  fist(fingers)
  return layer
}

async function layers(){
  const outfit=`outfit-${part('outfit')}-${part('body')}`,ears=part('ears'),tail=part('tail'),fur=state.fur||state.dye
  const cloth=await Promise.all([image(outfit),tint(outfit+'-dye',state.cloth||fields.outfit.options[state.outfit][2])])
  const grips=['weapon','offhand'].map(grip).filter(Boolean),fists=grips.filter(g=>g.hand)
  const [,hair,back]=fields.hair.options[state.hair]
  return Promise.all([
    tail && image(`tail-${tail}`),tail && tint(`tail-${tail}-dye`,fur),
    back && tint(`hair-${hair}-back`,state.dye),
    ...fists.length?[cut(cloth,fists)]:cloth,
    ears && image(`ears-${ears}`),ears && tint(`ears-${ears}-dye`,fur),
    image(ears?'head-animal':'head'),
    image('eyes-'+part('eyes')),!closed() && tint('iris-'+part('eyes'),state.iris),
    image('mouth-'+part('mouth')),tint('brow-'+part('brow'),state.dye),tint(`hair-${hair}${ears && '-animal'}`,state.dye),
    ...grips.map(held),
  ])
}

let turn=0
async function draw(){
  const mine=++turn
  $('save').disabled=true
  show()
  const scene=part('scene'),[ruins,list]=await Promise.all([scene==='ruins' && image('scene-ruins'),layers()])
  if(mine!==turn)return   // 後から選んだ姿を先に描いた
  const {width:w,height:h}=canvas
  ctx.clearRect(0,0,w,h)
  if(scene==='sigil')sigil(ctx)
  if(ruins)ctx.drawImage(ruins,0,0)
  if(scene){
    const shadow=ctx.createRadialGradient(0,0,0,0,0,1)
    shadow.addColorStop(0,'#0a0814c0')
    shadow.addColorStop(1,'#0a081400')
    ctx.save()
    ctx.translate(w/2,h-38)
    ctx.scale(250,34)
    ctx.fillStyle=shadow
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  // 素材の左右の中心 431.5 と足元 1128 を、枠の中央と下端に合わせる。
  for(const layer of list)if(layer)ctx.drawImage(layer,w/2-431.5,h-38-1128)
  $('save').disabled=false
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

// アプリの枠の中では、保存の代わりに絵と記録を渡す。渡し先は枠に付いた onPortrait。
// 枠に build が付いていれば、その記録の姿から始める。
const givePortrait=window.frameElement?.onPortrait
if(givePortrait){
  document.body.classList.add('embedded')
  $('save').textContent='この立ち絵を使う'
  $('saveStatus').textContent='背景を付けると、戦闘画面で金枠の駒になります。'
}
$('save').onclick=async()=>{
  const blob=await new Promise(done=>canvas.toBlob(done))
  if(!givePortrait)return download(URL.createObjectURL(blob),`ジェムリア_${title()}.png`)
  const main=document.querySelector('main')
  main.inert=true
  $('save').textContent='登録中…'
  $('saveStatus').textContent=$('saveStatus').dataset.result=''
  try{
    await givePortrait(blob,'工房_'+title(),currentBuild())
  }catch(err){
    $('saveStatus').textContent='登録に失敗しました：'+err.message
    $('saveStatus').dataset.result='error'
  }finally{
    main.inert=false
    $('save').textContent='この立ち絵を使う'
  }
}

const build=window.frameElement?.build
build?openBuild(build):draw()
