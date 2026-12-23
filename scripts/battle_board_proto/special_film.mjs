import { sequence } from './exchange.mjs'
import { drawExchange } from './exchange_film.mjs'
import { smooth } from './scene.mjs'

// 通常の再生時計と視点を共有し、個別の対象を中央へ移動させない。
export function specialFilm(stage, people, steps, film, effects) {
  const ctx = film.getContext('2d')
  let end = 0
  const cuts = steps.map(({field}) => {
    const start = end
    const timeline = field.exchange && sequence(field.exchange)
    end += timeline?.end ?? 112
    return {field,start,timeline}
  })
  const xs = stage.homes.map(h => h[0])
  const top = Math.min(...stage.homes.map(([,y,h]) => y-h))
  const bottom = Math.max(...stage.homes.map(h => h[1]))
  const left = Math.min(...xs), right = Math.max(...xs)
  const scale = Math.min(1.28,1020/(right-left),410/(bottom-top))
  const camera = {scale,x:600-(left+right)*scale/2,y:355-(top+bottom)*scale/2}
  const actors = stage.homes.map(([x,y,h],key) => ({
    key,id:key,x:x*scale+camera.x,y:y*scale+camera.y,h:h*scale,alpha:1
  }))
  const byId = new Map(people.map((p,i) => [p.id,actors[i]]))
  const paint = (text,x,y,size,color) => {
    ctx.font = 'bold '+size+'px serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 6
    ctx.strokeStyle = '#051325'
    ctx.strokeText(text,x,y)
    ctx.fillStyle = color
    ctx.fillText(text,x,y)
  }
  function circle(x,y,r,color,angle) {
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle)
    ctx.strokeStyle = ctx.shadowColor = color
    ctx.shadowBlur = 10
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0,0,r,0,Math.PI*2)
    ctx.stroke()
    for (let j=0;j<8;j++) {
      ctx.rotate(Math.PI/4)
      ctx.beginPath()
      ctx.moveTo(r-8,0)
      ctx.lineTo(r,4)
      ctx.lineTo(r+9,0)
      ctx.lineTo(r,-4)
      ctx.closePath()
      ctx.fillStyle = j%2 ? '#fff4c5' : color
      ctx.fill()
    }
    ctx.restore()
  }
  return {end,draw(f) {
    const {field,start,timeline} = cuts.findLast(cut=>cut.start<=f)
    const age = f-start
    ctx.globalAlpha = 1
    ctx.textBaseline = 'alphabetic'
    if (timeline) {
      drawExchange(ctx,effects,stage,people,field,timeline,age,f)
      return
    }
    const {source,name,hits,kind,contests} = field
    const caster = byId.get(source)
    stage.draw({f,camera,actors,damageById:[],focus:0})
    ctx.setTransform(film.width/1200,0,0,film.height/675,0,0)
    ctx.clearRect(0,0,1200,675)
    const color = {rain:'#ff955e',sum:'#67d9ff',heal:'#67ffd1',rest:'#b7aaff',light:'#ffdc8d'}[kind]
    ctx.globalAlpha = smooth(age/10)*smooth((112-age)/14)
    const titleX = Math.max(112,Math.min(1088,caster.x))
    const titleY = Math.max(50,caster.y-caster.h-63)
    paint(name,titleX,titleY,31,'#fff1c4')
    if (contests) {
      const rolling = age < 41
      const die = (n,seed) => rolling ? 1+((Math.floor(age/3)*7+seed)%12) : n
      for (const [j,c] of contests.entries()) {
        const a = byId.get(c.id)
        const response = c.reply != null
        const label = die(c.attack,j+3)+(response ? '  対  '+die(c.reply,j+1) : '')
        paint(label,a.x,a.y-a.h-56,27,response ? '#ffe08c' : '#d8e9ff')
      }
    }
    ctx.save()
    ctx.translate(caster.x,caster.y)
    ctx.scale(1,.27)
    circle(0,0,64+6*Math.sin(age/8),color,age*.026)
    ctx.restore()
    if (kind === 'light') {
      for (let j=0;j<70;j++) {
        const x = 45+(j*271)%1110, y = 200+(j*167)%445-age*1.2
        paint('✦',x,y,10+j%15,color)
      }
    }
    for (const [j,hit] of hits.entries()) {
      const a = byId.get(hit.id), y = a.y-a.h*.54
      const tick = age-(contests ? 24 : 0)-(kind === 'rain' ? j*6 : 0)
      const u = smooth((tick-10)/25)
      if (tick<10) continue
      ctx.save()
      if (kind === 'rain') {
        const x = a.x-50*(1-u), v = 110+(y-110)*u
        ctx.globalAlpha *= 1-smooth((tick-35)/8)
        const g = ctx.createLinearGradient(x-20,v-95,x,v)
        g.addColorStop(0,'transparent')
        g.addColorStop(1,color)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(x-30,v-95)
        ctx.lineTo(x,v)
        ctx.lineTo(x-6,v-95)
        ctx.fill()
      }
      ctx.restore()
      ctx.save()
      ctx.globalAlpha *= u*(1-smooth((tick-37)/28))
      circle(a.x,y,22+smooth((tick-20)/32)*58,color,-tick*.036)
      ctx.restore()
      if (tick>31) paint(hit.text,a.x,a.y-a.h-6-10*smooth((tick-31)/22),25,color)
    }
  }}
}
