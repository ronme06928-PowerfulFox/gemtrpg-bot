/**
 * 立ち絵の工房の人物を、選んだパーツの記録から描く。画像は保存せず、キャラは記録だけを持つ。
 * 工房（maker.js）とアプリの両方が読み込む。
 */
window.PortraitFigure = (() => {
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
    weapon:{title:'武器',group:'item',options:[['なし',''],['剣','sword',[110,564,168]],['杖','staff',[110,638,-3]],['槍','spear',[110,688,-4]],['弓','bow',[75,618,6]]]},
    offhand:{title:'盾・魔導書',group:'item',options:[['なし',''],['盾','shield',[108,634,-4]],['魔導書','book',[60,8,3]]]},
    scene:{title:'背景',group:'scene',options:[['紋章','sigil'],['遺跡','ruins'],['なし','']]},
    tone:{title:'紋章の色',group:'scene',palette:{紫:'#563a8c',青:'#465c96',青緑:'#346c70',緑:'#30684c',金:'#80682c',茶:'#785434',紅:'#8c343c',桜:'#96486e'}},
  }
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
  const part=(state,key)=>fields[key].options[state[key]][1]

  const images={}
  function image(name){
    return images[name]??=(async()=>{
      const im=new Image()
      im.src=`/static/portrait_maker/parts/${name}.webp`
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

  // 持ち物を置く所 at と、握る手。side は画面左の手が 1、右の手が -1。盾は手を隠し、魔導書は腰に下げるので、開いた手のままでよい。
  function grip(state,key){
    const [,item,hold]=fields[key].options[state[key]],left=key==='weapon'
    if(!item)return
    if(item==='book')return {item,hold,at:[493,BELT[part(state,'outfit')]]}
    const [x,y]=HANDS[part(state,'outfit')][state.body].slice(left?0:2)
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

  async function layers(state){
    const own=key=>part(state,key)
    const outfit=`outfit-${own('outfit')}-${own('body')}`,ears=own('ears'),tail=own('tail'),fur=state.fur||state.dye
    const cloth=await Promise.all([image(outfit),tint(outfit+'-dye',state.cloth||fields.outfit.options[state.outfit][2])])
    const grips=['weapon','offhand'].map(key=>grip(state,key)).filter(Boolean),fists=grips.filter(g=>g.hand)
    const [,hair,back]=fields.hair.options[state.hair]
    return Promise.all([
      tail && image(`tail-${tail}`),tail && tint(`tail-${tail}-dye`,fur),
      back && tint(`hair-${hair}-back`,state.dye),
      ...fists.length?[cut(cloth,fists)]:cloth,
      ears && image(`ears-${ears}`),ears && tint(`ears-${ears}-dye`,fur),
      image(ears?'head-animal':'head'),
      image('eyes-'+own('eyes')),!fields.eyes.options[state.eyes][2] && tint('iris-'+own('eyes'),state.iris),
      image('mouth-'+own('mouth')),tint('brow-'+own('brow'),state.dye),tint(`hair-${hair}${ears && '-animal'}`,state.dye),
      ...grips.map(held),
    ])
  }

  // 840×1200 の枠へ、背景なしで重ねる。背景を選んでいれば、足元に影を付ける。
  function compose(c,state,list){
    const [w,h]=[840,1200]
    c.clearRect(0,0,w,h)
    if(part(state,'scene')){
      const shadow=c.createRadialGradient(0,0,0,0,0,1)
      shadow.addColorStop(0,'#0a0814c0')
      shadow.addColorStop(1,'#0a081400')
      c.save()
      c.translate(w/2,h-38)
      c.scale(250,34)
      c.fillStyle=shadow
      c.fillRect(-1,-1,2,2)
      c.restore()
    }
    // 素材の左右の中心 431.5 と足元 1128 を、枠の中央と下端に合わせる。
    for(const layer of list)if(layer)c.drawImage(layer,w/2-431.5,h-38-1128)
  }

  // 後ろに重ねる背景の名前（scene.js）。
  const scene=state=>part(state,'scene')==='sigil'?'sigil-'+state.tone.slice(1).toLowerCase():part(state,'scene')

  // 記録は、画像の URL の形で書く。figure.svg は、絵を描くまで場所を取る透明な絵。
  const START='/static/portrait_maker/figure.svg#'
  const url=state=>START+Object.entries(fields).map(([key,{options}])=>
    `${key}=${options?part(state,key):state[key].slice(1).toLowerCase()}`).join('&')
  // 知らない値と欠けた項目は、初めの姿の値にする。工房の絵でなければ null。
  function read(text){
    if(!String(text||'').startsWith(START))return null
    const state={...initial}
    for(const pair of text.slice(START.length).split('&')){
      const [key,value='']=pair.split('='),field=Object.hasOwn(fields,key) && fields[key]
      if(!field)continue
      if(field.options){
        const i=field.options.findIndex(o=>o[1]===value)
        if(i>=0)state[key]=i
      }else if(/^[0-9a-f]{6}$/.test(value))state[key]='#'+value
      else if(field.none && !value)state[key]=''
    }
    return state
  }

  const drawn=new Map()
  let last=Promise.resolve()
  async function render(state){
    const canvas=new OffscreenCanvas(717,1024),c=canvas.getContext('2d')
    c.scale(717/840,1024/1200)
    compose(c,state,await layers(state))
    tints.clear()   // 1枚 4MB あるので、アプリでは持ち続けない
    return URL.createObjectURL(await canvas.convertToBlob())
  }
  // 記録から描いた絵の URL。ほかの画像はそのまま返す。1人ずつ描き、同じ姿は使い回す。
  function draw(text){
    const state=read(text)
    if(!state)return Promise.resolve(text)
    if(!drawn.has(text)){
      const entry={src:'',ready:last.then(()=>render(state)).then(src=>entry.src=src)}
      drawn.set(text,entry)
      last=entry.ready.catch(()=>drawn.delete(text))
    }
    return drawn.get(text).ready
  }
  // 描き終えていればその絵、まだなら記録のまま（読み込まれた時に下で描く）。
  const src=text=>drawn.get(text)?.src||text

  // 画面のどこに置かれた <img> でも、記録を読み込んだら絵に差し替える。
  document.addEventListener('load',async({target:img})=>{
    const text=img.tagName==='IMG' && img.getAttribute('src')
    if(!read(text))return
    const picture=await draw(text)
    if(img.getAttribute('src')===text)img.src=picture
  },true)

  return {fields,initial,HANDS,BELT,image,part,grip,layers,compose,scene,url,read,draw,src}
})()
