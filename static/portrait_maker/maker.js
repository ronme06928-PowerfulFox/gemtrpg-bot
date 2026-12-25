const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true})
const names={
  eyes:['通常','半目','笑い','見開き','片目閉じ','切れ長','うるみ','にらみ','にこやか','細める','たれ目','つり目','笑み目'],
  brow:['自然','強気','困り','上がり','平行'],
  mouth:['微笑み','開き笑い','への字','丸口','真一文字','猫口','食いしばり','震え','片笑い','八重歯','小さな口'],
  cheek:['なし','赤面','涙','汗','薄紅']
}
const presets={
  通常顔:[0,0,0,4],笑顔:[0,0,1,4],含み笑い:[12,0,1,4],喜び:[2,3,1,1],
  怒り:[11,1,2,0],悲しみ:[10,2,2,0],驚き:[3,3,3,3],
  ウインク:[4,0,9,1],得意げ:[5,1,8,0],困惑:[1,2,4,3],
  照れ:[0,2,0,1],真剣:[5,4,4,0],無表情:[0,4,10,0]
}
const palette={hair:{紅:'#d84036',栗:'#89432e',金:'#edb455',銀:'#d5dbed',墨:'#393449',藤:'#a381d0',藍:'#386595',桜:'#ee91ad'},iris:{翡翠:'#219b89',琥珀:'#d2922a',青:'#3474c9',紫:'#905bd2',赤:'#ce3655',若草:'#8ca928',灰:'#758090'}}
palette.fur={銅:'#ce6038',白雪:'#f6e8de',灰白:'#adb4c4',黒茶:'#49363b',蜂蜜:'#e5a347',薄紅:'#e892a4',紺:'#38568a'}
palette.cloth={深紅:'#ad334a',若竹:'#499875',群青:'#354da4',菫:'#80599e',山吹:'#eaa63b',夜色:'#313247',白練:'#f4e8d9'}
palette.stone={ルビー:'#e52950',琥珀石:'#f4a31b',エメラルド:'#13b885',サファイア:'#347ddd',アメシスト:'#a24aea',水晶:'#c6edfa'}
const initial={bodyType:0,gloss:0,left:0,right:0,cloth:'',clip:0,gem:0,stone:palette.stone.ルビー,outfit:0,ears:0,tail:0,fur:palette.fur.銅,sync:false,front:5,side:0,back:0,eyeHeight:0,mouthHeight:0,spacing:0,size:100,eyes:0,brow:0,mouth:0,cheek:4,hair:palette.hair.栗,iris:palette.iris.翡翠}
let state={...initial},revision=0
const base=new Image(), robe=document.createElement('canvas')
robe.width=robe.height=1254
function prepareRobe(){
  // 魔術師は頭と衣装が一枚なので、襟から下だけを使う。元絵の髪と尾は除外し、衣装の輪郭をつなぐ。
  const g=robe.getContext('2d',{willReadFrequently:true})
  g.save()
  g.clip(new Path2D('M0 330 H1254 V651 H917 V656 H850 L749 677 L745 690 L818 759 Q832 778 799 790 L845 827 Q860 842 854 856 Q889 883 871 911 Q859 937 791 932 L875 1077 Q856 1110 818 1130 L815 1254 H0Z'))
  g.clip(new Path2D('M505 627 H743 L749 638 L737 664 L759 690 H1254 V1254 H0 V690 H485 L507 663 L505 644Z'))
  g.drawImage(base,0,0)
  g.restore()
  g.strokeStyle='#2e0d09'
  g.lineWidth=10
  g.lineJoin='round'
  g.stroke(new Path2D('M818 759 Q832 778 799 790 L845 827 Q860 842 854 856 Q889 883 871 911 Q859 937 791 932 L875 1077 Q856 1110 818 1130'))
}
function rgb(hex){return hex.slice(1).match(/../g).map(x=>parseInt(x,16))}
const hairSheet=new Image(),backLayer=document.createElement('canvas')
const bc=backLayer.getContext('2d',{willReadFrequently:true})
const extraHair=new Image()
let backColor=''
function colorBack(){
  if(state.hair===backColor)return
  backColor=state.hair
  backLayer.width=hairSheet.width
  backLayer.height=hairSheet.height+extraHair.height
  bc.drawImage(hairSheet,0,0)
  bc.drawImage(extraHair,0,hairSheet.height)
  // 紫のリボンは残す。
  dyeHair(bc,(r,g,b)=>b>g+10&&r-b<30)
}
// 髪の素材の赤を、線・髪色・光沢の混ざり具合に分けて塗り直す。
function dyeHair(g,keep){
  const p=g.getImageData(0,0,g.canvas.width,g.canvas.height),d=p.data,c=rgb(state.hair),ink=[33,17,10]
  for(let i=0;i<d.length;i+=4){
    if(!d[i+3]||keep?.(d[i],d[i+1],d[i+2]))continue
    const mix=Math.max(0,Math.min(1,(d[i]-50)/170))
    const light=Math.max(0,Math.min(1,(d[i+1]-66)/160))
    for(let k=0;k<3;k++)d[i+k]=(ink[k]*(1-mix)+c[k]*mix)*(1-light)+255*light
  }
  g.putImageData(p,0,0)
}
function paintTies(){
  const y=hairSheet.height
  // 獣耳とぶつからないよう、お団子を外と下へずらす。
  const [dx,dy]=earFrames[state.ears]?[100,250]:[0,0]
  for(const side of [-1,1]){
    ctx.save()
    ctx.translate(622,0)
    ctx.scale(side,1)
    if(state.back===3)ctx.drawImage(backLayer,135,y+740,375,380,125+dx,91+dy,217,220)
    if(state.back===4)ctx.drawImage(backLayer,822,y+645,278,606,188,484,217,473)
    ctx.restore()
  }
}
const ink='#311923'
function path(d,fill=ink,stroke='none',w=0){return '<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>'}
function pair(part){return part+'<g transform="translate(1244 0) scale(-1 1)">'+part+'</g>'}
const sheet=new Image(), expressive=new Image()
const eyesCanvas=document.createElement('canvas')
const ec=eyesCanvas.getContext('2d',{willReadFrequently:true})
let eyeKey=''
function softenReflections(){
  const top=sheet.height
  // 素材ごとの副光点の中心。下側の反射を含む範囲だけを色補正する。
  const spots=[
    [383,293],[713,293],[387,643],[717,643],[383,1345],[711,1345],
    [395,top+258],[752,top+252],[392,top+650],[754,top+664],
    [392,top+1046],[751,top+1036],[393,top+1385],[755,top+1379]
  ]
  for(const [cx,cy] of spots){
    const wide=cy>=top
    const x=cx-(wide?68:16),y=cy-12,w=wide?80:32,h=wide?90:24
    const patch=ec.getImageData(x,y,w,h)
    const d=patch.data
    for(let i=0;i<d.length;i+=4){
      const dx=i/4%w+x-cx,dy=Math.floor(i/4/w)+y-cy
      const dot=wide && dx*dx+dy*dy<100
      // 白目と暗部を除外し、反射の明るさに応じて元の青緑になじませる。
      if(!dot && (d[i+1]-d[i]<24 || d[i+2]-d[i]<15))continue
      const amount=Math.min(1,Math.max(0,(d[i]-110)/62))
      d[i]-=amount*(dot?150:68)
      d[i+1]-=amount*(dot?62:14)
      d[i+2]-=amount*(dot?68:18)
    }
    ec.putImageData(patch,x,y)
  }
}
const softEyes=new Image(),roundEyes=new Image(),smileEyes=new Image()
// 男性の左目の輪郭。[上まぶた, 残す目の範囲] の組で、右目は左右を反転して使う。
const maleLids={
  round:[
    ['M405 226 C388 164 340 112 281 112 C232 112 190 132 163 166 L130 182 Q136 200 142 214 C140 245 155 270 187 293 L210 240 L280 180 L370 195Z',
      'M187 291 Q205 318 245 330 L300 345 Q418 335 396 228 L370 170 L180 180Z'],
    ['M407 606 C388 558 345 525 290 511 C240 501 180 499 122 500 Q132 516 140 532 C148 580 170 620 200 645 L215 600 L300 560 L375 580Z',
      'M200 643 Q215 675 250 684 L300 698 Q418 690 397 606 L370 550 L170 530Z'],
    ['M407 923 C382 888 330 876 270 876 C220 877 170 884 118 890 Q128 905 141 917 C146 950 163 975 186 988 L200 940 L300 930 L385 915Z',
      'M186 986 Q205 1018 250 1028 L300 1040 Q415 1035 398 924 L380 900 L160 905Z'],
    ['M404 1288 C388 1216 340 1174 283 1174 C232 1174 190 1200 163 1238 L130 1258 Q136 1276 141 1292 L141 1315 C146 1345 160 1365 180 1380 L200 1320 L280 1230 L365 1250Z',
      'M180 1378 Q200 1415 250 1430 L300 1445 Q418 1435 395 1290 L365 1215 L200 1215Z']
  ],
  shut:[['M453 977 C440 920 390 881 331 881 C280 881 240 905 203 962 Q210 974 220 980 C250 945 290 927 333 926 C380 927 420 945 453 977Z','']],
  smile:[['M868 372 C820 220 700 143 555 143 C430 143 330 215 285 285 L212 320 Q226 352 246 385 C250 460 300 530 370 563 L400 400 L560 300 L820 340Z',
    'M370 560 L360 590 L920 590 L866 372 L800 285 L560 250 L330 300Z']]
}
let maleEyes
function trimLashes(img,shapes,color){
  // 上まぶたを塗り、その上に元の絵を輪郭の内側だけ重ねる。跳ねと下まつ毛は残らない。
  const cut=document.createElement('canvas'),lid=document.createElement('canvas')
  cut.width=lid.width=img.width
  cut.height=lid.height=img.height
  // 読み取りの設定を他と揃える。揃えないと、後で描く女性の目の色がわずかに変わる。
  const c=cut.getContext('2d',{willReadFrequently:true}),l=lid.getContext('2d',{willReadFrequently:true})
  l.fillStyle=color
  for(const side of [1,-1]){
    for(const g of [c,l])g.setTransform(side,0,0,1,side===1?0:img.width,0)
    for(const [upper,eye] of shapes){
      l.fill(new Path2D(upper))
      c.fill(new Path2D(upper))
      c.fill(new Path2D(eye))
    }
  }
  c.resetTransform()
  c.globalCompositeOperation='source-in'
  c.drawImage(img,0,0)
  l.resetTransform()
  l.drawImage(cut,0,0)
  return lid
}
function colorEyes(){
  const key=state.bodyType?state.iris:state.iris+':'+state.gloss
  if(eyeKey===key)return
  eyeKey=key
  eyesCanvas.width=sheet.width
  maleEyes??=[trimLashes(sheet,maleLids.shut,'#2b1912'),trimLashes(roundEyes,maleLids.round,'#3e2118'),trimLashes(smileEyes,maleLids.smile,'#3e2118')]
  const [shut,open,smile]=state.bodyType?maleEyes:[sheet,[expressive,expressive,softEyes,roundEyes][state.gloss],smileEyes]
  eyesCanvas.height=sheet.height+open.height+342
  ec.drawImage(shut,0,0)
  ec.drawImage(open,0,sheet.height)
  ec.drawImage(smile,0,sheet.height+open.height,sheet.width,342)
  if(state.gloss===1&&!state.bodyType)softenReflections()
  if(state.iris===initial.iris)return
  const pixels=ec.getImageData(0,0,sheet.width,eyesCanvas.height)
  const d=pixels.data,col=rgb(state.iris)
  for(let i=0;i<d.length;i+=4){
    // 青緑の虹彩だけを着色し、白目と光点は残す。
    const intensity=d[i+1]-d[i]
    if(intensity<12 || d[i+2]-d[i]<8)continue
    const light=d[i]/255
    for(let k=0;k<3;k++)d[i+k]=light*255+intensity*col[k]/153
  }
  ec.putImageData(pixels,0,0)
}
function paintEyes(){
  colorEyes()
  // 原画の左目の範囲と、素体に置いたときの幅・高さ・中心の高さ。
  const top=sheet.height
  const gloss=state.bodyType?3:state.gloss
  const frames=gloss===3?[
    [82,top+102,342,245,152,109,501,113],
    [90,top+868,344,177,141,73,507,111],
    [164,874,300,130,119,46,496,109],
    [83,top+1165,331,286,145,125,499,113],
    null,
    [94,top+484,338,215,142,90,501,112,4],
    [82,top+102,342,245,146,105,503,113,12],
    [94,top+484,338,215,148,94,503,113,-7],
    [82,top+102,342,245,139,100,499,111,6],
    [82,top+102,342,245,142,102,501,112,3],
    [82,top+102,342,245,149,107,501,113,9],
    [82,top+102,342,245,149,107,501,113,-12]
  ]:gloss===2?[
    [91,top+108,354,238,158,106,501,117],
    [90,top+882,364,166,148,68,507,111],
    [164,874,300,130,119,46,496,109],
    [84,top+1168,359,281,156,122,499,117],
    null,
    [90,top+470,364,242,146,97,501,116,4],
    [91,top+108,354,238,146,105,503,117,12],
    [90,top+470,364,242,148,98,503,117,-7],
    [91,top+108,354,238,139,100,499,111,6],
    [91,top+108,354,238,142,102,501,112,3],
    [91,top+108,354,238,149,107,501,117,9],
    [91,top+108,354,238,149,107,501,117,-12]
  ]:[
    [76,top+94,378,275,148,112,503,121],
    [130,524,333,184,124,78,504,118],
    [164,874,300,130,119,46,496,109],
    [135,1145,310,285,118,112,496,118],
    null,
    [120,135,332,226,129,104,499,118],
    [95,top+465,354,304,141,110,499,115],
    [75,top+873,385,263,148,96,505,114],
    [74,top+1215,377,266,144,103,498,115],
    [76,top+94,378,275,148,99,504,121,3],
    [76,top+94,378,275,148,103,505,121,9],
    [76,top+94,378,275,148,96,505,121,-12]
  ]
  frames.push([58,eyesCanvas.height-280,372,218,144,84,497,112,4])
  ctx.imageSmoothingQuality='high'
  for(const side of [-1,1]){
    const n=state.eyes===4?(side===-1?0:2):state.eyes
    const [x,y,w,h,width,height,cy,offset,angle=0]=frames[n]
    const scale=state.size/100*(state.bodyType?(n===5?1.15:1.055):1)
    // 男性の開いた目は高さを1割詰める。
    const tall=scale*(state.bodyType&&n!==2?.9:1)
    const cx=622+side*(offset+state.spacing-8)
    ctx.save()
    ctx.translate(cx,cy)
    ctx.rotate(side*(angle-(state.bodyType?5:0))*Math.PI/180)
    ctx.drawImage(eyesCanvas,side===-1?x:sheet.width-x-w,y,w,h,
      -width*scale/2,-height*tall/2,width*scale,height*tall)
    ctx.restore()
  }
}
const mouthSheet=new Image()
// Source rectangle and displayed size in the order of names.mouth.
const mouthFrames=[
  [93,189,214,98,54,18], [455,164,174,148,62,42], [777,182,213,85,44,15],
  [132,493,135,162,27,33], [448,551,186,42,37,8], [782,537,207,76,56,19],
  [91,851,217,101,55,23], [433,869,213,63,46,13], [795,847,186,94,48,20],
  [92,1169,215,142,60,36], [475,1194,129,64,26,11]
]
function paintMouth(){
  const [x,y,w,h,mw,mh]=mouthFrames[state.mouth]
  const factor=state.bodyType?1.12:1
  const width=mw*factor,height=mh*factor
  ctx.drawImage(mouthSheet,x,y,w,h,622-width/2,581-state.mouthHeight-height/2,width,height)
}
function layers(){
  const {brow,cheek}=state
  const maleBrows=[
    'M484 437 Q513 399 574 435 Q519 424 484 437',
    'M483 395 Q519 398 581 448 Q525 431 483 395',
    'M486 437 Q528 426 569 393 Q556 443 486 437',
    'M490 429 Q528 362 576 424 Q534 402 490 429',
    'M481 417 Q514 391 580 444 Q522 421 481 417'
  ]
  const b=state.bodyType?pair(path(maleBrows[brow],'#411f17')):pair(path([
    'M488 437 Q523 405 570 434 Q527 418 488 437',
    'M484 409 Q521 412 578 447 Q527 428 484 409',
    'M486 437 Q534 435 566 401 Q552 440 486 437',
    'M493 425 Q533 377 576 421 Q534 394 493 425',
    'M489 430 Q528 413 577 428 Q539 426 489 430'
  ][brow],'#69332b'))
  const blush=pair('<ellipse cx="496" cy="558" rx="32" ry="17" fill="url(#rose)"/>')
  const c=[
    '',
    blush+pair(path('M479 561 l5 -8 M491 563 l5 -9 M503 563 l5 -8','none','#e88f7d',2.5)),
    blush+pair(path('M477 526 C469 540 466 550 476 552 C493 552 487 537 477 526','#b1e4f8','#6995ac',2)+
      '<circle cx="475" cy="544" r="4" fill="white"/>'),
    path('M738 350 C730 363 716 381 735 385 C761 385 744 364 738 350','#c7efff','#598799',3),
    pair('<ellipse cx="489" cy="554" rx="18" ry="11" fill="#ff9081" opacity=".42"/>')
  ][cheek]
  const rose='<defs><radialGradient id="rose"><stop stop-color="#ff796d" stop-opacity=".72"/><stop offset="1" stop-color="#ff9380" stop-opacity="0"/></radialGradient></defs>'
  return [b,rose+c].map(s=>'<svg xmlns="http://www.w3.org/2000/svg" width="1254" height="1254">'+s+'</svg>')
}
const outfits=new Image()
// 上端は襟の中央、下端は靴底でそろえる。肩当てのある鎧だけ幅を広く取る。
const suits=new Image()
const wardrobe=[
  {name:'魔術師',group:'冒険の装い'},
  {name:'冒険者',rect:[80,55,404,415],width:574,collar:83,sole:460},
  {name:'騎士',rect:[530,34,476,436],width:664,collar:87,sole:461},
  {name:'盗賊',rect:[1056,55,410,415],width:574,collar:83,sole:460},
  {name:'治療師',rect:[78,540,408,440],width:586,collar:566,sole:969},
  {name:'街着',group:'暮らしと行事',rect:[564,540,408,440],width:571,collar:562,sole:969},
  {name:'礼服',rect:[1030,539,460,441],width:648,collar:561,sole:969},
  {name:'街の上着',sheet:suits,rect:[214,20,660,680],collar:65,sole:690},
  {name:'燕尾服',sheet:suits,rect:[1298,20,660,680],collar:65,sole:690}
]
const props=new Image()
// 衣装順に右手・左手の中心と、柄を隠す指の半径。
const grips=[
  [383,852,892,31],[401,846,940,33],[388,859,941,32],
  [402,845,939,34],[395,851,885,34],[398,848,893,33],[403,843,891,34],
  [363,883,931,40],[358,888,928,40]
]
// 原画の切り出し範囲、原画の握り位置、倍率、右手での角度。
const items=[
  {name:'なし'},
  {name:'剣',box:[112,5,138,305],hold:[181,259],scale:1.67,angle:-132},
  {name:'短剣',box:[418,60,110,251],hold:[473,249],scale:1.27,angle:-132},
  {name:'槍',box:[749,0,69,313],hold:[784,202],scale:2.85,angle:-27},
  {name:'斧',box:[988,5,172,308],hold:[1115,239],scale:1.5,angle:-27},
  {name:'杖',box:[108,313,115,315],hold:[165,503],scale:2.45,angle:-22},
  {name:'魔導書',box:[365,348,217,256],hold:[475,475],scale:1.18,angle:-14,front:true},
  {name:'浮遊石',box:[699,342,169,260],hold:[784,470],scale:.85,angle:0,front:true,offset:[-140,-198]},
  {name:'盾',box:[985,320,226,298],hold:[1096,469],scale:1.39,angle:-8,front:true},
  {name:'鞄',box:[30,648,268,266],hold:[164,677],scale:1.13,angle:10},
  {name:'本',box:[372,659,198,248],hold:[469,785],scale:1.02,angle:-13,front:true},
  {name:'ランタン',box:[685,629,185,294],hold:[779,657],scale:1.07,angle:9},
  {name:'花束',box:[971,626,246,307],hold:[1095,872],scale:1.18,angle:-32},
  {name:'傘',box:[94,938,114,314],hold:[151,1006],scale:1.22,angle:26},
  {name:'かご',box:[339,954,253,280],hold:[462,989],scale:1.17,angle:13},
  {name:'筆',box:[738,934,90,318],hold:[784,1144],scale:1.6,angle:-29},
  {name:'小瓶',box:[1008,984,178,247],hold:[1096,1035],scale:.85,angle:22}
]
function paintItem(hand){
  const item=items[state[hand]]
  if(!item.box)return
  const [right,left,y,r]=grips[state.outfit]
  const [sx,sy,w,h]=item.box
  const [ox,oy]=item.offset||[0,0]
  ctx.save()
  const grip=hand==='right'?right:left
  ctx.translate(grip,y)
  if(hand==='left')ctx.scale(-1,1)
  if(!item.front){
    ctx.beginPath()
    ctx.rect(-1254,-1254,2508,2508)
    ctx.moveTo(r,0)
    ctx.arc(0,0,r,0,2*Math.PI)
    ctx.clip('evenodd')
  }
  ctx.translate(ox,oy)
  ctx.rotate(item.angle*Math.PI/180)
  ctx.scale(item.scale,item.scale)
  ctx.drawImage(props,sx,sy,w,h,sx-item.hold[0],sy-item.hold[1],w,h)
  ctx.restore()
}
for(const hand of ['right','left']){
  items.forEach((item,i)=>button(hand,item.name,i,()=>state[hand]=i))
}
$('emptyHands').onclick=()=>{state.left=state.right=0;draw()}
$('swapHands').onclick=()=>{[state.left,state.right]=[state.right,state.left];draw()}
const clips=new Image()
function paintClip(){
  if(!state.clip)return
  const w=clips.width/3
  const size=state.clip===3?194:165
  ctx.drawImage(clips,(state.clip-1)*w,0,w,clips.height,823-size/2,205,size,size)
}
const fabric=document.createElement('canvas')
fabric.width=fabric.height=1254
const fabricCtx=fabric.getContext('2d',{willReadFrequently:true})
// 色替えする領域と、その中で基準となる明るさ。肌と縁飾りは残す。dark は、線と見なして塗らない暗さ（既定は31）。
const materials=[
  {name:'ローブ',light:52,dark:16,match:(r,g,b,x,y)=>(y<1050||Math.abs(x-623)>80)&&b>g+15&&r>g+10&&b>r*.86},
  {name:'ケープ',light:78,match:(r,g,b,x,y)=>y<824&&g>b+4&&g>r-12},
  {name:'マント',light:62,match:(r,g,b,x,y)=>(y>954||Math.abs(x-623)>158)&&y>850&&r>g*1.65&&b>g*.78&&b<g*1.8},
  {name:'襟巻き',light:70,match:(r,g,b,x,y)=>y<810&&b>r+9&&g>=r},
  {name:'縁取り',light:206,match:(r,g,b)=>g>r+3&&g>b-3},
  {name:'カーディガン',light:174,match:(r,g,b,x,y)=>y<970&&r>g+12&&g>b+32&&g>80},
  {name:'ドレス',light:82,dark:16,match:(r,g,b)=>b>r+11&&b>g+12||b>g-4&&b>r-28&&r+g+b>200&&r+g+b<450},
  {name:'上着',light:86,match:(r,g,b)=>g>r+8&&b>r+6},
  {name:'燕尾服',light:65,dark:16,match:(r,g,b,x,y)=>b>r+2&&b>g+6||y<800&&b>g-3&&b>r-16&&r+g+b>150&&r+g+b<330}
]
const brooch=[[625,707,48],[623,699,50],[623,694,51],[623,696,49],[623,681,43],[623,673,31],[623,669,38],[623,716,37],[623,675,42]]
function dye(){
  const m=materials[state.outfit],color=rgb(state.cloth)
  const width=720
  const pixels=fabricCtx.getImageData(265,635,width,619)
  const d=pixels.data,source=d.slice(),dyed=new Uint8Array(d.length/4)
  const skip=(x,y)=>Math.abs(x-cx)+Math.abs(y-cy)<radius+7||!state.outfit&&y<668&&(x<505||x>740)
  const [cx,cy,radius]=brooch[state.outfit]
  for(let i=0;i<d.length;i+=4){
    if(d[i+3]<32)continue
    const x=265+(i/4)%720,y=635+Math.floor(i/2880)
    if(skip(x,y))continue
    const r=d[i],g=d[i+1],b=d[i+2]
    const lum=.3*r+.55*g+.15*b
    if(lum<(m.dark??31)||!m.match(r,g,b,x,y))continue
    dyed[i/4]=1
    const t=lum/m.light
    for(let j=0;j<3;j++){
      d[i+j]=t<1?color[j]*t:color[j]+(255-color[j])*Math.min(1,(t-1)*.65)
    }
  }
  // 布と、隣の縁飾りや線が混ざった境目は、布の分だけ色を替える。
  for(let n=0;n<dyed.length;n++){
    const x=n%width,y=(n-x)/width
    if(dyed[n]||source[n*4+3]<32||x<4||x>=width-4||y<4||y>=615)continue
    if(![1,2,width,width*2,width+1,width-1].some(k=>dyed[n-k]||dyed[n+k])||skip(265+x,635+y))continue
    const cloth=[0,0,0],after=[0,0,0]
    let count=0
    for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){
      const j=n+v*width+u
      if(!dyed[j])continue
      count++
      for(let k=0;k<3;k++){cloth[k]+=source[j*4+k];after[k]+=d[j*4+k]}
    }
    let best=Infinity,share=0
    for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){
      const j=n+v*width+u
      if(dyed[j]||source[j*4+3]<32)continue
      // 相手の色の候補。布から遠い色で、2色の混ぜ合わせがこの画素に近くなるものを選ぶ。
      let along=0,length=0
      for(let k=0;k<3;k++){
        const axis=cloth[k]/count-source[j*4+k]
        along+=(source[n*4+k]-source[j*4+k])*axis
        length+=axis*axis
      }
      if(length<900)continue
      const part=Math.max(0,Math.min(1,along/length))
      let miss=0
      for(let k=0;k<3;k++)miss+=(source[n*4+k]-source[j*4+k]-part*(cloth[k]/count-source[j*4+k]))**2
      const cost=Math.sqrt(miss)-.3*Math.sqrt(length)
      if(cost<best){best=cost;share=part}
    }
    for(let k=0;k<3;k++)d[n*4+k]=source[n*4+k]+share*(after[k]-cloth[k])/count
  }
  fabricCtx.putImageData(pixels,265,635)
}
function jewel(c){
  if(!state.gem||(state.gem===1&&[5,7].includes(state.outfit)))return
  const [x,y,r]=brooch[state.outfit]
  c.save()
  c.translate(x,y)
  c.scale(r/50,r/50)
  const diamond=new Path2D('M0 -53 L51 0 L0 53 L-51 0Z')
  const gold=c.createLinearGradient(-30,-30,28,35)
  gold.addColorStop(0,'#fff0ae')
  gold.addColorStop(.5,'#d48d39')
  gold.addColorStop(1,'#ffe9a3')
  c.fillStyle=gold
  c.lineWidth=5
  c.lineJoin='round'
  c.strokeStyle='#371910'
  c.fill(diamond)
  c.stroke(diamond)
  if(state.gem===1){
    c.fillStyle='#68331c'
    c.fill(new Path2D('M0 -34 Q6 -6 32 0 Q6 5 0 34 Q-6 5 -32 0 Q-6 -6 0 -34'))
  }else{
    c.scale(.84,.84)
    c.fillStyle=state.stone
    c.fill(diamond)
    c.fillStyle='#fff8'
    c.fill(new Path2D('M0 -53 L-51 0 L-13 -8 L0 -12Z'))
    c.fillStyle='#28002366'
    c.fill(new Path2D('M0 53 L51 0 L12 5 L0 15 L-51 0Z'))
    c.fillStyle='#fff'
    c.fill(new Path2D('M-12 -31 L-9 -20 L1 -16 L-10 -12 L-13 -1 L-16 -12 L-26 -16 L-16 -20Z'))
    c.stroke(diamond)
  }
  c.restore()
}
const shortHairSheet=new Image()
shortHairSheet.src='parts/hair-short.webp'
const headSheet=new Image()
headSheet.src='parts/head.webp'
const externalHair=Array.from({length:5},()=>new Image())
const externalParts=document.createElement('canvas')
const bobParts=document.createElement('canvas')
externalParts.width=externalParts.height=bobParts.width=bobParts.height=1024
let externalKey='',bobColor=''
function hasBob(){return state.bodyType===0 && state.back===0}
function colorExternal(target,image){
  const g=target.getContext('2d',{willReadFrequently:true})
  g.clearRect(0,0,1024,1024)
  g.drawImage(image,0,0)
  dyeHair(g)
}
// 横髪まで一体の前髪。選択肢の番号から素材の番号を引く。
const wholeHair={0:0,1:1,2:2,5:3,6:4}
function prepareExternalHair(){
  const index=wholeHair[state.front]
  const key=index+':'+state.hair
  if(key===externalKey)return
  externalKey=key
  colorExternal(externalParts,externalHair[index])
}
function paintHead(){
  prepareHeadParts()
  if(state.front in wholeHair)prepareExternalHair()
  paintFace()
  paintShadow()
  if(hasBob()){
    if(state.front<5)paintBobSides()
  }else if(canChooseSides())paintSides()
}
// ボブの絵で、前髪と顔が入る範囲。残りを横髪として使う。
const bobOpening=new Path2D('M0 0 H1024 V1024 H0Z M271 640 V590 C276 500 290 420 334 354 L340 100 H680 L689 354 C735 420 752 500 751 590 V640Z')
function paintBobSides(){
  if(bobColor!==state.hair){
    bobColor=state.hair
    colorExternal(bobParts,externalHair[3])
  }
  ctx.save()
  ctx.translate(242,0)
  ctx.scale(760/1024,760/1024)
  // ぱっつん以外は、毛先の間から頭頂側の線がのぞかない高さで切る。
  ctx.beginPath()
  ctx.rect(0,state.front===3?0:470,1024,1024)
  ctx.clip()
  ctx.clip(bobOpening,'evenodd')
  ctx.drawImage(bobParts,0,0)
  ctx.restore()
}
const headParts=document.createElement('canvas')
let partsColor=''
function prepareHeadParts(){
  if(partsColor===state.hair)return
  partsColor=state.hair
  headParts.width=headSheet.width
  headParts.height=headSheet.height
  const g=headParts.getContext('2d',{willReadFrequently:true})
  g.drawImage(headSheet,0,0)
  const p=g.getImageData(0,0,headParts.width,headParts.height)
  const d=p.data,c=rgb(partsColor),ink=[33,17,10]
  prepareShadowAssets()
  for(let i=0;i<d.length;i+=4){
    if(tousledShadowMask[i+3]){d[i+3]=0;continue}
    if(!d[i+3])continue
    const x=(i/4)%p.width,y=Math.floor(i/4/p.width)
    if(x<605 && y<620){
      // 顔の原画の暗部だけを衣装の焦げ茶に合わせる。肌の階調は保つ。
      const weight=Math.min(1,Math.max(0,(110-d[i])/45))
      for(let k=0;k<3;k++)d[i+k]+=weight*(ink[k]-d[i+k])
      continue
    }
    const r=d[i],green=d[i+1]
    // 肌色の落ち影は原画のまま。輪郭から髪色へ連続的に変換する。
    if(green>85 && r-green<87)continue
    const mix=Math.max(0,Math.min(1,(r-70)/142))
    const light=Math.max(0,Math.min(1,(green-69)/158))
    for(let k=0;k<3;k++)d[i+k]=(ink[k]*(1-mix)+c[k]*mix)*(1-light)+255*light
  }
  g.putImageData(p,0,0)
  splitShadow()
}
const shortParts=document.createElement('canvas')
const fringeShadow=document.createElement('canvas')
const shortOriginal=document.createElement('canvas')
let tousledShadowMask
const shadowLayer=document.createElement('canvas')
shadowLayer.width=shadowLayer.height=1254
const faceSkin=document.createElement('canvas')
faceSkin.width=faceSkin.height=1254
const foreheadSkin=document.createElement('canvas')
foreheadSkin.width=foreheadSkin.height=1254
const bluntFrame=[150,120,810,510,361,119,522,330]
const tousledFrame=[615,96,626,390,309,85,626,409]
function separateShadow(part,shadow,frame){
  const [x,y,w,h]=frame
  shadow.width=part.width;shadow.height=part.height
  const g=part.getContext('2d'),s=shadow.getContext('2d')
  const source=g.getImageData(x,y,w,h),out=s.createImageData(w,h)
  const d=source.data
  for(let col=0;col<w;col++){
    for(let row=0;row<h;row++){
      const i=(row*w+col)*4
      if(!d[i+3])continue
      if(d[i]>160 && d[i+1]>85 && d[i]-d[i+1]<87 && d[i]-d[i+2]>20){
        out.data.set(d.subarray(i,i+4),i)
        d[i+3]=0
      }
    }
  }
  g.putImageData(source,x,y)
  s.putImageData(out,x,y)
}
function prepareShadowAssets(){
  if(tousledShadowMask)return
  const original=document.createElement('canvas')
  original.width=headSheet.width;original.height=headSheet.height
  original.getContext('2d').drawImage(headSheet,0,0)
  separateShadow(original,fringeShadow,tousledFrame)
  tousledShadowMask=fringeShadow.getContext('2d').getImageData(0,0,original.width,original.height).data
  shortOriginal.width=shortHairSheet.width;shortOriginal.height=shortHairSheet.height
  shortOriginal.getContext('2d').drawImage(shortHairSheet,0,0)
  finishBlunt()
}
// ぱっつんの毛先。bluntFrame の左上を原点にした、7つの毛束の下端。
const bluntEdge='M0 483 L131 447 L135 446 Q193 445 254 439 L312 437 L317 439 Q400 441 486 438 L560 437 L562 439 Q621 443 679 443 L810 482'
function finishBlunt(){
  const [x,y,w,h]=bluntFrame
  const g=shortOriginal.getContext('2d',{willReadFrequently:true})
  const below=new Path2D(bluntEdge+' V'+h+' H0Z')
  g.save()
  g.beginPath()
  g.rect(x,y,w,h)
  g.clip()
  // 下端から20の幅を髪の上だけ線の色で塗り、その下を切り落とす。
  g.globalCompositeOperation='source-atop'
  g.fillStyle='#21110a'
  g.translate(x,y-20)
  g.fill(below)
  g.translate(0,20)
  g.globalCompositeOperation='destination-out'
  g.fillStyle='#000'
  g.fill(below)
  g.restore()
}
function splitShadow(){
  shortParts.width=shortOriginal.width;shortParts.height=shortOriginal.height
  const g=shortParts.getContext('2d',{willReadFrequently:true})
  g.drawImage(shortOriginal,0,0)
  const p=g.getImageData(0,0,shortParts.width,shortParts.height)
  const d=p.data,c=rgb(state.hair),ink=[33,17,10]
  for(let i=0;i<d.length;i+=4){
    if(!d[i+3])continue
    const x=(i/4)%p.width,y=Math.floor(i/4/p.width)
    const blunt=x>=150 && x<960 && y>=120 && y<630
    const mix=Math.max(0,Math.min(1,(d[i]-57)/(blunt?106:114)))
    const light=Math.max(0,Math.min(1,(d[i+1]-62)/133))
    for(let k=0;k<3;k++)d[i+k]=(ink[k]*(1-mix)+c[k]*mix)*(1-light)+255*light
  }
  g.putImageData(p,0,0)
  const f=faceSkin.getContext('2d',{willReadFrequently:true})
  f.clearRect(0,0,1254,1254)
  f.drawImage(headParts,48,96,525,465,361,175,522,481)
  const pixels=f.getImageData(0,0,1254,1254)
  for(let i=0;i<pixels.data.length;i+=4)
    if(pixels.data[i+1]<100)pixels.data[i+3]=0
  f.putImageData(pixels,0,0)
  for(let i=0;i<pixels.data.length;i+=4)
    if(pixels.data[i+1]<112 || pixels.data[i+3]<20)pixels.data[i+3]=0
  foreheadSkin.getContext('2d').putImageData(pixels,0,0)
}
function drawFringe(g,offset=0){
  if(state.front in wholeHair)g.drawImage(externalParts,242,offset,760,760)
  else{
    const [sx,sy,sw,sh,x,y,w,h]=state.front===3?bluntFrame:tousledFrame
    g.drawImage(state.front===3?shortParts:headParts,sx,sy,sw,sh,x,y+offset,w,h)
  }
}
function paintShadow(){
  const g=shadowLayer.getContext('2d')
  g.clearRect(0,0,1254,1254)
  if(state.front===4)g.drawImage(fringeShadow,...tousledFrame)
  else{
    drawFringe(g,10)
    g.globalCompositeOperation='source-in'
    g.fillStyle='#e4b29e'
    g.fillRect(0,0,1254,1254)
  }
  g.globalCompositeOperation='destination-in'
  g.drawImage(state.front===4?faceSkin:foreheadSkin,0,0)
  g.globalCompositeOperation='source-over'
  ctx.drawImage(shadowLayer,0,0)
}
function paintFace(){
  ctx.drawImage(headParts,48,96,525,465,361,175,522,481)
}
function paintSides(){
  for(const flip of [false,true]){
    ctx.save()
    if(flip){
      ctx.translate(1244,0)
      ctx.scale(-1,1)
    }
    if(state.side===1)ctx.drawImage(headParts,86,695,340,495,284,202,254,394)
    else{
      ctx.translate(1244,0)
      ctx.scale(-1,1)
      ctx.drawImage(shortParts,1585,190,255,465,765,217,125,336)
    }
    ctx.restore()
  }
}
function paintCostume(){
  fabricCtx.clearRect(0,0,1254,1254)
  drawBody(fabricCtx)
  if(state.cloth)dye()
  jewel(fabricCtx)
  ctx.drawImage(fabric,0,0)
}
function drawBody(ctx){
  const item=wardrobe[state.outfit]
  if(!item.rect){
    ctx.drawImage(robe,0,0)
    return
  }
  const [x,y,w,h]=item.rect
  const scale=(1247-618)/(item.sole-item.collar)
  const width=item.width??w*scale
  ctx.drawImage(item.sheet??outfits,x,y,w,h,623-width/2,618+(y-item.collar)*scale,width,h*scale)
}
const animal=new Image(),furLayer=document.createElement('canvas')
const fc=furLayer.getContext('2d',{willReadFrequently:true})
const species=['狐','猫','狼','兎','犬','なし']
const earFrames=[
  [40,55,520,280,286,9,675,365],
  [70,410,460,170,294,59,658,291],
  [36,650,510,256,271,9,704,360],
  [65,937,465,275,324,3,590,267],
  [18,1265,535,250,199,127,851,382]
]
const tailFrames=[
  [653,8,346,333,677,637,449,483],
  [685,360,260,250,647,606,500,424],
  [648,628,360,302,677,696,473,433],
  [677,1022,220,190,771,912,239,212],
  [670,1260,266,260,730,745,383,366]
]
function paintEars(){
  if(earFrames[state.ears])ctx.drawImage(furLayer,...earFrames[state.ears])
}
let appliedFur=''
function furColor(){return state.sync?state.hair:state.fur}
// 兎耳の内側（桃色のまま残す範囲）と、髪に接する根元の線。
const rabbitInner='M133 982 C118 984 110 1020 112 1052 C116 1094 146 1136 180 1176 L182 1163 L196 1170 C199 1120 192 1080 180 1044 C168 1010 148 982 133 982Z M367 1022 C352 1040 342 1065 336 1090 C330 1115 330 1145 331 1171 L343 1162 L347 1177 L373 1145 L401 1086 L381 1050Z'
const rabbitRoot='M214 1176 C196 1178 182 1188 167 1197 M312 1176 C330 1178 345 1189 360 1197'
let rabbitMask
function tintFur(){
  const hex=furColor()
  if(appliedFur===hex)return
  appliedFur=hex
  furLayer.width=animal.width
  furLayer.height=animal.height
  if(!rabbitMask){
    fc.fill(new Path2D(rabbitInner))
    rabbitMask=fc.getImageData(0,0,animal.width,animal.height).data
    fc.clearRect(0,0,animal.width,animal.height)
  }
  fc.drawImage(animal,0,0)
  const image=fc.getImageData(0,0,animal.width,animal.height)
  const d=image.data,c=rgb(hex),ink=[46,22,14],cream=[240,170,130],copper=[203,97,61]
  const clamp=v=>Math.max(0,Math.min(1,v))
  for(let i=0;i<d.length;i+=4){
    if(!d[i+3])continue
    const y=Math.floor(i/4/animal.width)
    if(y>=1255){
      // 犬：線・毛・淡い毛の混ざり具合を求め、毛の分だけ色を替える。
      if(d[i]<=ink[0])continue
      const pale=clamp(((d[i+1]-ink[1])/(d[i]-ink[0])-.5)/.24)
      const v=(d[i]-ink[0])/(158+36*pale)
      for(let k=0;k<3;k++)d[i+k]=ink[k]*(1-v)+(c[k]*(1-pale)+cream[k]*pale)*v
      continue
    }
    if(d[i]<70)continue
    if(y<930){
      // 立ち耳と尾：線の色から見た緑の割合で、毛（.48）と淡い色の混ざり具合を求め、毛の分だけ色を替える。
      // 淡い色は、猫と狼の耳の内側が桃色（.72）、ほかは生成り（1）。
      const pink=y>400&&i/4%animal.width<640
      const pale=clamp(((d[i+1]-ink[1])/(d[i]-ink[0])-.48)/(pink?.24:.52))
      const v=(1-pale)*(d[i]-ink[0])/(157+49*pale)
      for(let k=0;k<3;k++)d[i+k]+=v*(c[k]-copper[k])
      continue
    }
    // 兎耳の内側は、囲みの線から桃色へ連続的に戻す。
    const keep=rabbitMask[i+3]/255*clamp((d[i+1]-90)/45)
    const v=d[i+1]/222
    for(let k=0;k<3;k++){
      const fur=v>1?c[k]+(255-c[k])*(v-1):c[k]*v+13*(1-v)
      d[i+k]=fur*(1-keep)+d[i+k]*keep
    }
  }
  fc.putImageData(image,0,0)
  fc.lineWidth=9
  fc.lineCap='round'
  fc.strokeStyle='#2e160e'
  fc.stroke(new Path2D(rabbitRoot))
}
$('sync').onchange=()=>{state.sync=$('sync').checked;draw()}
function canChooseSides(){
  return !hasBob() && (state.front===3 || state.front===4)
}
async function draw(){
  $('sidePicker').hidden=!canChooseSides()
  $('glossPicker').hidden=Boolean(state.bodyType)
  $('sideHint').hidden=hasBob() || canChooseSides()
  for(const key of ['size','spacing','eyeHeight','mouthHeight'])$(key).value=state[key]
  for(const key of ['eyeHeight','mouthHeight']){
    const v=state[key]
    $(key+'Value').textContent=v===0?'標準':(v>0?'上 ':'下 ')+Math.abs(v)
  }
  $('sizeValue').textContent=state.size+'%'
  $('spacingValue').textContent=state.spacing===0?'標準':(state.spacing>0?'+':'')+state.spacing
  $('wearing').textContent='着用中　'+wardrobe[state.outfit].name
  $('area').textContent='衣装の色　'+materials[state.outfit].name
  const id=++revision
  $('sync').checked=state.sync
  $('fur').querySelectorAll('button,input').forEach(el=>el.disabled=state.sync)
  $('fur').style.opacity=state.sync?'.6':'1'
  $('save').disabled=true
  document.querySelectorAll('.options button').forEach(btn=>{
    const key=btn.parentNode.id
    const active=key==='presets'?presets[btn.value].every((n,i)=>state[Object.keys(names)[i]]===n):String(state[key])===btn.value
    const selected=key==='fur'?btn.value===furColor():active&&(key!=='stone'||state.gem===2)
    btn.classList.toggle('on',selected)
    btn.setAttribute('aria-pressed',selected)
  })
  for(const k in palette)$(k).querySelector('input').value=state[k]||'#555555'
  $('fur').querySelector('input').value=furColor()
  const parts=await Promise.all(layers().map(async s=>{
    const img=new Image()
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s)
    await img.decode()
    return img
  }))
  if(id!==revision)return
  colorBack()
  ctx.clearRect(0,0,1254,1254)
  tintFur()
  if(state.back===1)ctx.drawImage(backLayer,50,85,770,745,115,188,1020,850)
  if(state.back===2)ctx.drawImage(backLayer,840,92,922,723,14,165,1223,762)
  if(state.back>=3)paintTies()
  if(tailFrames[state.tail])ctx.drawImage(furLayer,...tailFrames[state.tail])
  // 兎耳と犬の垂れ耳は前髪の手前、立ち耳は髪の後ろ。
  const earsInFront=['兎','犬'].includes(species[state.ears])
  if(!earsInFront)paintEars()
  paintCostume()
  paintHead()
  const [brows,accent]=parts
  const shift=-14-state.eyeHeight
  ctx.save()
  ctx.translate(0,shift)
  paintEyes()
  ctx.restore()
  ctx.drawImage(brows,0,shift+(state.bodyType?7:0))
  paintMouth()
  drawFringe(ctx)
  if(earsInFront)paintEars()
  ctx.drawImage(accent,0,state.cheek===2?shift:0)
  paintClip()
  paintItem('right')
  paintItem('left')
  $('holdings').textContent='持ち物　右手 '+items[state.right].name+' ／ 左手 '+items[state.left].name
  $('save').disabled=false
  document.body.classList.add('ready')
}
function button(key,label,value,fn){
  const btn=document.createElement('button')
  btn.textContent=label
  btn.value=value
  btn.onclick=()=>{fn();draw()}
  $(key).append(btn)
  return btn
}
for(const [name,values] of Object.entries(presets))button('presets',name,name,()=>Object.keys(names).forEach((k,i)=>state[k]=values[i]))
for(const k in names)names[k].forEach((s,i)=>button(k,s,i,()=>state[k]=i))
$('original').onclick=()=>{state.cloth='';draw()}
const accessories={bodyType:['女性','男性'],gloss:['原画','光沢控えめ','小さな光','丸い瞳'],gem:['衣装のまま','石なし','宝石を付ける'],clip:['なし','白い花','星','リボン']}
for(const k in accessories)accessories[k].forEach((s,i)=>button(k,s,i,()=>state[k]=i))
function chooseColor(k,value){
  state[k]=value
  if(k==='stone')state.gem=2
}
wardrobe.forEach(({name,group},i)=>{
  if(group){
    const label=document.createElement('small')
    label.textContent=group
    $('outfit').append(label)
  }
  button('outfit',name,i,()=>state.outfit=i)
})
const hairstyles={front:['額出し','中央の毛束','斜め流し','ぱっつん','無造作','流し前髪','真ん中分け'],side:['短め','外はね'],back:['ボブ','ロング','ツインテール','お団子','二つ編み']}
for(const k in hairstyles)hairstyles[k].forEach((s,i)=>button(k,s,i,()=>state[k]=i))
for(const k of ['ears','tail'])species.forEach((s,i)=>button(k,s,i,()=>state[k]=i))
for(const k in palette){
  for(const [name,color] of Object.entries(palette[k])){
    const btn=button(k,'',color,()=>chooseColor(k,color))
    btn.className='swatch'
    btn.title=name
    btn.setAttribute('aria-label',name)
    btn.style.background=color
  }
  const input=document.createElement('input')
  input.type='color'
  input.title={hair:'自由な髪色',iris:'自由な瞳の色',fur:'自由な毛色',cloth:'自由な衣装色',stone:'自由な宝石の色'}[k]
  input.oninput=()=>{chooseColor(k,input.value);draw()}
  $(k).append(input)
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
const choice=key=>pick([...$(key).querySelectorAll('button')]).value
$('reroll').onclick=()=>{
  const [face,hair,animal,outfit,right,left]=locked()
  setUndo({...state})
  if(!face){
    const values=pick(Object.values(presets))
    Object.keys(names).forEach((key,i)=>state[key]=values[i])
    state.iris=choice('iris')
  }
  if(!hair){
    for(const key of ['front','side','back','clip'])state[key]=Number(choice(key))
    if(!animal || !state.sync)state.hair=choice('hair')
  }
  if(!animal){
    state.ears=state.tail=Number(choice('ears'))
    if(!state.sync)state.fur=choice('fur')
  }
  if(!outfit){
    state.outfit=pick(wardrobe.map((_,i)=>i).filter(i=>i!==state.outfit))
    state.cloth=choice('cloth')
    state.gem=Number(choice('gem'))
    state.stone=choice('stone')
  }
  if(!right)state.right=Number(choice('right'))
  if(!left)state.left=Number(choice('left'))
  buildStatus('抽選前の姿に一度だけ戻せます。')
  draw()
}
$('undoRoll').onclick=()=>{
  state=previousRoll
  setUndo(null)
  buildStatus('抽選前の姿に戻しました。')
  draw()
}
const currentBuild=()=>({format:'maker77',parts:{...state},locks:locked()})
$('exportBuild').onclick=()=>{
  const data=JSON.stringify(currentBuild(),null,2)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  a.download='立ち絵の工房_'+wardrobe[state.outfit].name+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  buildStatus('編集データの保存を開始しました。')
}
function validBuild(data){
  if(data?.format!=='maker77' || !Array.isArray(data.locks) ||
     data.locks.length!==locks.length || !data.locks.every(v=>typeof v==='boolean'))return false
  const parts=data.parts
  if(!parts || Object.keys(parts).length!==Object.keys(initial).length)return false
  return Object.keys(initial).every(key=>{
    const v=parts[key]
    if(key==='sync')return typeof v==='boolean'
    if(key in palette)return (key==='cloth' && v==='') || (typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v))
    if(!Number.isInteger(v))return false
    const el=$(key)
    if(el.type==='range')return v>=Number(el.min) && v<=Number(el.max)
    return [...el.querySelectorAll('button')].some(btn=>btn.value===String(v))
  })
}
async function openBuild(data){
  if(!validBuild(data)){
    buildStatus('読み込めません。工房で保存した編集データを選んでください。','error')
    return draw()
  }
  state={...data.parts}
  updateLocks(data.locks)
  setUndo(null)
  await draw()
  buildStatus('保存した姿と固定項目を復元しました。','ok')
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
$('zoom').onclick=()=>{$('zoom').textContent=$('stage').classList.toggle('zoom')?'全身に戻す':'顔を拡大'}
$('dice').onclick=()=>{for(const k in names)state[k]=Math.floor(Math.random()*names[k].length);draw()}
$('reset').onclick=()=>{
  updateLocks(locks.map(input=>input.defaultChecked))
  setUndo(null)
  buildStatus('初期状態に戻しました。')
  state={...initial};$('stage').classList.remove('zoom');$('zoom').textContent='顔を拡大';draw()}
// アプリの枠の中では、保存の代わりに絵と記録を渡す。渡し先は枠に付いた onPortrait。
// 枠に build が付いていれば、その記録の姿から始める。
const givePortrait=window.frameElement?.onPortrait
if(givePortrait){
  document.body.classList.add('embedded')
  $('save').textContent='この立ち絵を使う'
  $('saveStatus').textContent='背景を透過した全身の絵を登録します。'
}
$('save').onclick=async()=>{
  if(givePortrait){
    const main=document.querySelector('main')
    main.inert=true
    $('save').textContent='登録中…'
    $('saveStatus').textContent=$('saveStatus').dataset.result=''
    try{
      await givePortrait(await new Promise(done=>canvas.toBlob(done)),'工房_'+wardrobe[state.outfit].name,currentBuild())
    }catch(err){
      $('saveStatus').textContent='登録に失敗しました：'+err.message
      $('saveStatus').dataset.result='error'
    }finally{
      main.inert=false
      $('save').textContent='この立ち絵を使う'
    }
    return
  }
  const a=document.createElement('a')
  a.download='ジェムリア_'+wardrobe[state.outfit].name+'.png'
  a.href=canvas.toDataURL()
  a.click()
}
for(const key of ['size','spacing','eyeHeight','mouthHeight']){
  $(key).oninput=()=>{state[key]=Number($(key).value);draw()}
}
sheet.src='parts/eyes.webp'
base.src='parts/mage.webp'
hairSheet.src='parts/hair-back.webp'
animal.src='parts/animal.webp'
outfits.src='parts/outfits.webp'
clips.src='parts/clips.webp'
props.src='parts/items.webp'
expressive.src='parts/eyes-expressive.webp'
mouthSheet.src='parts/mouth.webp'
externalHair[0].src='parts/hair-hitai.webp'
externalHair[1].src='parts/hair-chuo.webp'
externalHair[2].src='parts/hair-naname.webp'
externalHair[4].src='parts/hair-mannaka.webp'
externalHair[3].src='parts/hair-bob.webp'
suits.src='parts/suits.webp'
softEyes.src='parts/eyes-soft.webp'
roundEyes.src='parts/eyes-round.webp'
smileEyes.src='parts/eyes-smile.webp'
extraHair.src='parts/hair-extra.webp'
Promise.all([extraHair.decode(),smileEyes.decode(),roundEyes.decode(),softEyes.decode(),suits.decode(),shortHairSheet.decode(),headSheet.decode(),...externalHair.map(im=>im.decode()),mouthSheet.decode(),expressive.decode(),props.decode(),clips.decode(),outfits.decode(),base.decode(),sheet.decode(),hairSheet.decode(),animal.decode()]).then(()=>{
  prepareRobe()
  const build=window.frameElement?.build
  return build?openBuild(build):draw()
})
