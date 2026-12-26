const $=id=>document.getElementById(id)
const canvas=document.querySelector('#stage canvas'),ctx=canvas.getContext('2d')
// 素材と描き方はアプリと共用する。
const {fields,initial}=PortraitFigure
const record=text=>'/static/portrait_maker/figure.svg#'+text

// 見本に切り出す範囲（完成した絵の座標）と、見本の大きさ。head は、体格で頭が上下にずれる分だけ動かす。
const BODY={box:[0,0,840,1200],size:[168,240]},LOWER={box:[90,350,660,660],size:[184,184]}
const HEAD={box:[215,85,410,410],size:[184,184],head:true},FACE={box:[320,225,200,200],size:[184,184],head:true}
const BUST={box:[110,0,620,620],size:[360,360],head:true}
// 段階ごとの欄。[項目, 見本の範囲, 添える色]。2つ目からの欄を畳む段階は、FOLDED に見出しを書く。
const STEPS={
  体:[['body',BODY],['size',BODY],['shape',BODY]],
  髪:[['hair',HEAD,'dye']],
  顔:[['face',FACE,'iris'],['eyes',FACE],['brow',FACE],['mouth',FACE]],
  獣性:[['beast',BODY,'fur'],['ears',HEAD],['tail',LOWER]],
  衣装:[['outfit',BODY,'cloth']],
  持ち物:[['weapon',LOWER],['offhand',LOWER]],
  背景:[['scene',BODY,'tone']],
}
const FOLDED={顔:'目・眉・口を別々に選ぶ',獣性:'耳と尾を別々に選ぶ'}
const NAMES=Object.keys(STEPS),ORDER=['始まり',...NAMES,'仕上げ']
// いくつかの項目をまとめて選ぶ欄。記録には残らない。
const SETS={
  face:{title:'表情',options:fields.brow.options,to:i=>({eyes:i,brow:i,mouth:i})},
  beast:{title:'獣の種類',options:fields.ears.options,to:i=>({ears:i,tail:Math.max(0,fields.tail.options.findIndex(o=>o[1]===fields.ears.options[i][1]))})},
}
// 雛形。書かない項目は初めの姿と同じ。
const LOOKS=[
  ['狐の魔術師','weapon=staff'],
  ['革鎧の剣士','body=male&outfit=leather&hair=medium&dye=76503b&eyes=stern&brow=stern&mouth=stern&ears=&tail=&weapon=sword&tone=30684c'],
  ['兎の神官','outfit=priest&hair=long&dye=d9ab52&iris=3a6c9c&ears=rabbit&tail=&offhand=book&tone=465c96'],
  ['重鎧の騎士','body=male&size=large&shape=full&outfit=armor&hair=short&dye=373c52&eyes=stern&brow=stern&mouth=stern&ears=&tail=&weapon=spear&offhand=shield&tone=8c343c'],
  ['猫の斥候','size=small&shape=slim&outfit=scout&hair=twintails&dye=dc8fa4&eyes=smirk&brow=smirk&mouth=smirk&ears=cat&tail=cat&tone=96486e'],
  ['犬の狩人','body=male&outfit=travel&cloth=74543a&hair=short&ears=dog&tail=dog&weapon=bow&tone=785434'],
  ['銀髪の魔導師','body=male&cloth=3d3f4b&hair=medium&dye=b4bcce&iris=7d59a8&ears=&tail=&weapon=staff&offhand=book&tone=465c96'],
  ['旅の槍使い','size=large&shape=full&outfit=travel&cloth=42603f&hair=ponytail&dye=b33842&eyes=smile&brow=smile&mouth=smile&ears=&tail=&weapon=spear&tone=80682c'],
]

let state={...initial},past=[],future=[]
// screen は今の画面、last は始まりへ来る前の画面。started は姿を選んだ後、fixing は仕上げから直しに来ている間。
let screen='',last='',started=false,fixing=false
const part=key=>PortraitFigure.part(state,key)
const change=(key,value)=>SETS[key]?.to(value)??{[key]:value}
const chosen=(key,value)=>Object.entries(change(key,value)).every(([k,v])=>state[k]===v)
const options=key=>(SETS[key]??fields[key]).options
const label=key=>options(key).find((_,i)=>chosen(key,i))?.[0]
// 今の姿では使わない色。
const UNUSED={
  iris:()=>!!fields.eyes.options[state.eyes][2],
  fur:()=>!part('ears') && !part('tail'),
  tone:()=>part('scene')!=='sigil',
}

function make(tag,props,...children){
  const el=Object.assign(document.createElement(tag),props)
  el.append(...children)
  return el
}

/* 描く */
async function picture(look){
  const c=new OffscreenCanvas(840,1200)
  PortraitFigure.compose(c.getContext('2d'),look,await PortraitFigure.layers(look))
  return c
}
function copy(el,from,[x,y,w,h]=BODY.box){
  const c=el.getContext('2d')
  c.imageSmoothingQuality='high'
  c.clearRect(0,0,el.width,el.height)
  c.drawImage(from,x,y,w,h,0,0,el.width,el.height)
}
// 描くのは1枚ずつ。続けて選んだら、途中の姿は飛ばして最後の姿を描く。
let turn=0,busy
function draw(){
  const mine=++turn
  delete document.body.dataset.ready
  for(const b of document.querySelectorAll('.save'))b.disabled=true
  return busy=Promise.resolve(busy).catch(()=>{}).then(()=>mine===turn && paint(mine))
}
async function paint(mine){
  const list=await PortraitFigure.layers(state)
  if(mine!==turn)return
  const scene=PortraitScene.backdrop(PortraitFigure.scene(state))
  PortraitFigure.compose(ctx,state,list)
  canvas.style.background=scene
  canvas.style.setProperty('--head',PortraitFigure.stature(state).up/-canvas.height*100+'%')
  for(const el of document.querySelectorAll('.copy')){
    if(!el.offsetParent)continue
    copy(el,canvas)
    if(!el.classList.contains('framed'))continue
    el.style.background=scene
    el.classList.toggle('bare',!part('scene'))
  }
  for(const b of document.querySelectorAll('.save'))b.disabled=b.id==='saveScene' && !part('scene')
  for(const {look,crop,firstChild:el} of document.querySelectorAll('main>:not([hidden]) .cell')){
    if(el.closest('details:not([open])'))continue
    const s=look(),from=await picture(s),[x,y,w,h]=crop.box
    if(mine!==turn)return
    copy(el,from,[x,y+(crop.head?PortraitFigure.stature(s).up:0),w,h])
    if(crop===BUST || el.parentElement.dataset.key==='scene')el.style.background=PortraitScene.backdrop(PortraitFigure.scene(s))
  }
  document.body.dataset.ready=''
}

/* 画面を組む */
// 姿の見本のボタン。look は見本に描く姿。
function cell(text,crop,look,onclick){
  const [width,height]=crop.size
  return make('button',{className:'cell',crop,look,onclick},make('canvas',{width,height}),make('span',{textContent:text}))
}
// 選ぶボタン。on は、今選ばれているか。
function choice(b,on){
  b.on=on
  b.setAttribute('aria-pressed',false)
  return b
}
function colors(key){
  const {title,none,palette}=fields[key]
  const button=(props,value)=>choice(make('button',{...props,onclick:()=>pick({[key]:value})}),()=>state[key]===value)
  const box=make('div',{id:key,className:'colors'})
  if(none)box.append(button({className:'text',textContent:none},''))
  for(const [name,color] of Object.entries(palette)){
    const b=button({className:'swatch',title:name,ariaLabel:name},color)
    b.style.background=color
    box.append(b)
  }
  // 自由な色は、選んでいる間も絵に出し、決めた時に1回分の変更として残す。
  let before
  const input=make('input',{type:'color',title:title+'を自由に選ぶ',ariaLabel:title+'を自由に選ぶ'})
  input.oninput=()=>{
    before??=state
    state={...state,[key]:input.value}
    draw()
  }
  input.onchange=()=>{
    state=before??state
    before=undefined
    pick({[key]:input.value})
  }
  box.append(input)
  return box
}
function field([key,crop,color]){
  const cells=options(key).map(([text],i)=>{
    const b=choice(cell(text,crop,()=>({...state,...change(key,i)}),()=>pick(change(key,i))),()=>chosen(key,i))
    b.dataset.key=key
    return b
  })
  return make('section',{},make('h2',{textContent:(SETS[key]??fields[key]).title}),make('div',{className:'cells'},...cells),...color?[colors(color)]:[])
}
function step(name){
  const list=STEPS[name].map(field)
  if(!FOLDED[name])return list
  return [list[0],make('details',{ontoggle:e=>e.target.open && draw()},make('summary',{textContent:FOLDED[name]}),...list.slice(1))]
}
const SUMMARY={
  体:()=>['body','size','shape'].map(label).join('・'),
  髪:()=>label('hair'),
  顔:()=>label('face')??'目・眉・口を別々に選択',
  獣性:()=>label('beast')??`耳 ${label('ears')}・尾 ${label('tail')}`,
  衣装:()=>label('outfit'),
  持ち物:()=>['weapon','offhand'].map(label).filter(v=>v!=='なし').join('・')||'なし',
  背景:()=>label('scene'),
}
function finish(){
  const view=(className,text)=>make('figure',{},make('canvas',{className:'copy '+className,width:180,height:256}),make('small',{textContent:text}))
  const rows=NAMES.map(name=>make('div',{},make('dt',{textContent:name}),make('dd',{text:SUMMARY[name]}),make('button',{textContent:'直す',ariaLabel:name+'を直す',onclick:()=>go(name)})))
  return [
    make('h2',{textContent:'見え方'}),
    make('div',{className:'views'},view('framed','戦闘の駒'),view('plain','探索'),make('div',{className:'saves'},
      make('button',{id:'keep',textContent:'控えに残す',onclick:keep}),
      make('button',{id:'savePlain',className:'save',textContent:'画像を保存（背景なし）',onclick:()=>download(canvas,'')}),
      make('button',{id:'saveScene',className:'save',textContent:'画像を保存（背景つき）',onclick:downloadScene}))),
    make('small',{id:'status',role:'status'}),
    make('dl',{id:'sum'},...rows),
  ]
}
function start(){
  $('looks').replaceChildren(...LOOKS.map(([name,text])=>{
    const look=PortraitFigure.read(record(text))
    return cell(name,BUST,()=>look,()=>begin(look,'体'))
  }))
  const list=keeps()
  $('kept').hidden=!list.length
  $('keeps').replaceChildren(...list.map(url=>{
    const look=PortraitFigure.read(url)
    const drop=make('button',{className:'drop',textContent:'✕',title:'控えを消す',ariaLabel:'控えを消す',onclick:()=>{
      if(!confirm('この控えを消しますか？'))return
      store(keeps().filter(v=>v!==url))
      start()
      draw()
    }})
    return make('div',{className:'keep'},cell(fields.outfit.options[look.outfit][0],BUST,()=>look,()=>begin(look,'体')),drop)
  }))
  $('resume').hidden=!started
}

/* 段階を移る */
$('tabs').append(...ORDER.map((name,i)=>make('button',{onclick:()=>go(name)},...NAMES.includes(name)?[make('i',{textContent:i})]:[],name)))
function go(to,fix=screen==='仕上げ'){
  const from=ORDER.indexOf(screen),at=ORDER.indexOf(to),middle=NAMES.includes(to)
  if(to==='始まり' && screen!==to)last=screen
  fixing=middle && (fixing || fix)
  screen=to
  $('start').hidden=at>0
  for(const el of [$('view'),$('tabs'),$('panel'),document.querySelector('footer')])el.hidden=!at
  if(at){
    $('panel').replaceChildren(...middle?step(to):finish())
    $('panel').scrollTop=0
    $('panel').className=''
    void $('panel').offsetWidth   // 続けて移っても、動きを初めから出す
    $('panel').className=at<from?'enter back':'enter'
  }else start()
  ;[...$('tabs').children].forEach((b,i)=>{
    b.className=i<at?'done':''
    if(i===at)b.setAttribute('aria-current','step')
    else b.removeAttribute('aria-current')
  })
  if(at)$('tabs').children[at].scrollIntoView({block:'nearest',inline:'center'})
  $('piece').hidden=$('again').hidden=!middle
  $('skip').hidden=!middle || fixing || to==='背景'
  $('next').hidden=!middle && !frame
  $('next').textContent=!middle?'この立ち絵を使う':fixing || to==='背景'?'仕上げへ':'次へ：'+ORDER[at+1]
  zoom(to==='髪' || to==='顔')
  show()
}
$('back').onclick=()=>go(fixing?'仕上げ':ORDER[ORDER.indexOf(screen)-1],false)
$('skip').onclick=()=>go('仕上げ')
$('next').onclick=()=>screen==='仕上げ'?frame.onPortrait(PortraitFigure.url(state)):go(fixing?'仕上げ':ORDER[ORDER.indexOf(screen)+1])
$('resume').onclick=()=>go(last)

/* 姿を変える */
// 今の姿に合わせて、印・色の欄・一覧を直し、描き直す。
function show(){
  for(const b of $('panel').querySelectorAll('[aria-pressed]'))b.setAttribute('aria-pressed',b.on())
  for(const box of $('panel').querySelectorAll('.colors')){
    box.hidden=!!UNUSED[box.id]?.()
    box.lastChild.value=state[box.id]||'#808080'
  }
  for(const el of $('panel').querySelectorAll('dd'))el.textContent=el.text()
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  draw()
}
function pick(change){
  past.push(state)
  future=[]
  state={...state,...change}
  show()
}
$('undo').onclick=()=>{
  future.push(state)
  state=past.pop()
  show()
}
$('redo').onclick=()=>{
  past.push(state)
  state=future.pop()
  show()
}
// 始まりで選んだ姿から進む。
function begin(look,to){
  if(started)past.push(state)
  future=[]
  started=true
  state={...look}
  go(to)
}
const any=list=>list[Math.floor(Math.random()*list.length)]
function random(names){
  const look={}
  for(const [key,,color] of names.flatMap(name=>FOLDED[name]?STEPS[name].slice(0,1):STEPS[name])){
    // 背景の「なし」は枠なしの駒になるので、おまかせでは選ばない。
    Object.assign(look,change(key,any([...options(key).keys()].filter(i=>key!=='scene' || options(key)[i][1]))))
    if(color)look[color]=any([...Object.values(fields[color].palette),...fields[color].none?['']:[]])
  }
  return look
}
$('again').onclick=()=>pick(random([screen]))
$('blank').onclick=()=>begin({...initial,...change('beast',0)},'体')
$('roll').onclick=()=>begin(random(NAMES),'仕上げ')

function zoom(on){
  $('stage').classList.toggle('zoom',on)
  $('zoom').textContent=on?'全身に戻す':'顔を拡大'
}
$('zoom').onclick=()=>zoom(!$('stage').classList.contains('zoom'))
// 絵の、押した所の段階を開く。
$('stage').onclick=e=>{
  const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*840-420,y=(e.clientY-box.top)/box.height*1200
  const head=y-PortraitFigure.stature(state).up
  go(head<130?'獣性':head<430?head>270 && Math.abs(x)<90?'顔':'髪':x>140 && y<760?'獣性':x<-120?'持ち物':'衣装')
}

/* 残す */
// 控えは、姿の記録をこのブラウザに持つ。新しい順。
const keeps=()=>JSON.parse(localStorage.getItem('portraitKeeps')||'[]')
const store=list=>localStorage.setItem('portraitKeeps',JSON.stringify(list))
function keep(){
  const url=PortraitFigure.url(state)
  store([url,...keeps().filter(v=>v!==url)])
  $('status').textContent='控えに残しました。「始まり」から選べます。'
}
async function download(from,suffix){
  const url=URL.createObjectURL(await new Promise(done=>from.toBlob(done)))
  make('a',{href:url,download:`ジェムリア_${label('outfit')}${suffix}.png`}).click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
  $('status').textContent='画像の保存を開始しました。'
}
async function downloadScene(){
  const whole=canvas.cloneNode(),scene=new Image(),c=whole.getContext('2d')
  scene.src=canvas.style.background.match(/url\("?([^")]+)/)[1]
  await scene.decode()
  c.drawImage(scene,0,0,whole.width,whole.height)
  c.drawImage(canvas,0,0)
  await download(whole,'_背景つき')
}

// アプリの枠の中では、「この立ち絵を使う」で姿の記録を枠に付いた onPortrait へ渡す。
// 枠に portrait が付いていれば、その記録の姿を仕上げから直す。
const frame=window.frameElement?.onPortrait && window.frameElement
document.body.classList.toggle('embedded',!!frame)
if(frame?.portrait)begin(PortraitFigure.read(frame.portrait),'仕上げ')
else go('始まり')
