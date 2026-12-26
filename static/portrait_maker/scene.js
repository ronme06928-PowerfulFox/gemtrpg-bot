/**
 * 工房の立ち絵の後ろに重ねる背景。人物（figure.js）には描き込まず、枠の中に出す時だけ重ねる。
 * 工房とアプリの両方が読み込む。
 */
window.PortraitScene = (() => {
  // 紋章の背景。頭の後ろに金の輪と宝石、足元に光を置く。
  function sigil(c, tone){
    const w=840,h=1200,x=w/2,y=400,turn=Math.PI*2,gold='#d9b56a'
    const rgb=[1,3,5].map(i=>parseInt(tone.slice(i,i+2),16))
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

  const made = new Map()
  // 背景の名前から、CSS の background の値を作る。
  function backdrop(name){
    if(!made.has(name)){
      let url=''
      if(name==='ruins')url='/static/portrait_maker/parts/scene-ruins.webp'
      else if(/^sigil-[0-9a-f]{6}$/.test(name)){
        const canvas=document.createElement('canvas'),c=canvas.getContext('2d')
        canvas.width=420
        canvas.height=600
        c.scale(.5,.5)
        sigil(c,name.replace('sigil-','#'))
        url=canvas.toDataURL('image/webp',.9)
      }
      made.set(name,url && `url(${url}) top / cover no-repeat`)
    }
    return made.get(name)
  }
  // 工房の絵なら選んだ背景、ほかの画像なら空。
  function of(url){
    const state=window.PortraitFigure.read(url)
    return state?backdrop(window.PortraitFigure.scene(state)):''
  }
  return {
    backdrop,of,
    // HTML の文字列に差し込む style 属性。
    attr:url=>of(url) && ` style="background:${of(url)}"`,
    show(img,url){
      img.src=window.PortraitFigure.src(url)
      img.style.background=of(url)
    },
  }
})()
