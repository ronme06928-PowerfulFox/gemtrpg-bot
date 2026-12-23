import { frameAt } from './exchange.mjs'
import { smooth, mix } from './scene.mjs'

const gold = '#ffe29c'
const spin = (faces,age,index) => faces ? 1+(Math.floor(age/3)+index*5)%faces : 0

// 盤上の人物と通常マッチの宝石を共有する。数字の確定は記録だけを参照する。
export function drawExchange(c,fx,stage,people,field,t,f,clock) {
  const {gem,fracture,sparks,teams,bloom,diamond,line,type,star} = fx
  const beat = frameAt(t,f)
  const {age,hit,rolling,blow,damage,clash} = beat
  const impact = age-hit, compare = beat.type === 'clash'
  const source = people.findIndex(p=>p.id===field.source)
  const target = people.findIndex(p=>p.id===field.target)
  const left = stage.homes[source], right = stage.homes[target]
  const approach = smooth(f/24)
  const level = mix(1,Math.min(2.25,260/left[2]),smooth(f/15))
  const camera = {scale:level,x:600-level*mix(left[0],(left[0]+right[0])/2,approach),
    y:525-level*(left[1]+right[1])/2}
  const evade = beat.evade?.evaded, heavy = beat.finisher && !evade
  const amount = compare ? (clash.winner === 'defender' ? -1 : clash.winner ? 1 : 0) : evade ? 0 : 1
  // 出目を読める間に重心を引き、接触姿勢で止めてから受け手を押し戻す。
  const hold = evade ? 0 : heavy ? 9 : 6
  const motion = impact < 0 ? impact : Math.max(0,impact-hold)
  const recover = smooth((motion-6)/(heavy ? 31 : 21))
  const wind = smooth((motion+26)/15)*(1-smooth((motion+11)/9))
  const drive = smooth((motion+11)/11)*(1-recover)
  const recoil = smooth((motion+1)/6)*(1-recover)
  const dodge = evade ? smooth((motion+9)/9)*(1-recover) : 0
  const shock = impact<0 || evade ? 0 : Math.sin(impact*2.4)*(heavy ? 7 : 4)*(1-smooth(impact/12))
  camera.x += shock
  const actors = stage.homes.map(([x,y,h],key) => {
    const side = key===source ? 0 : key===target ? 1 : 2
    const dir = side ? -1 : 1
    const lunge = compare ? 91 : heavy ? 176 : 144
    const step = compare || !side ? lunge*drive-(heavy ? 46 : 28)*wind : 0
    const push = compare ? amount*recoil*(dir===amount ? 10 : 68) : side ? (heavy ? 86 : 50)*recoil + 105*dodge : 0
    const stance = (side===0 ? 402 : 798)+dir*step
    return {key,id:side,alpha:1,
      x:side===2 ? x*level+camera.x : mix(x,stance,approach)+push+shock,
      y:side===2 ? y*level+camera.y : mix(y,530,approach)+wind*5-10*drive*(1-drive)-dodge*14,
      h:side===2 ? h*level : mix(h,257,approach),
      angle:side===2 ? 0 : dir*step*.0012+push*.002}
  })
  stage.draw({f:clock,camera,actors,damageById:[],focus:smooth(f/9),winner:amount>0 ? 0 : 1,
    backgroundAlpha:1-.93*smooth(f/10),damage:damage && !compare && damage.amount>damage.absorbed ? 1 : 0,age:motion})
  c.setTransform(c.canvas.width/1200,0,0,c.canvas.height/675,0,0)
  c.clearRect(0,0,1200,675)
  c.save()
  c.globalAlpha = smooth(f/6)
  const alpha = c.globalAlpha
  const labels = [field.name,field.counter]
  const names = [people[source].name,people[target].name]
  const fighters = [t.exchange.attacker,t.exchange.defender]
  const shake = rolling ? Math.sin(age*.65)*3 : 0
  for (const [i,p] of fighters.entries()) {
    const dir = i ? -1 : 1, col = teams[i], x = 600-dir*270
    type(names[i],600-dir*205,587,24,col,'center',true)
    const wall = impact >= 0 && damage ? damage.barrier_after : beat.barrier
    if (!p || (i && !compare && !beat.evade && !wall)) continue
    bloom(x,119,219,105,'#04152cee')
    const speed = i ? field.counterSpeed : field.speed
    diamond(x-dir*116,84,21,'#0a1427',gold,24)
    type(speed ?? '·',x-dir*116,84,21,col)
    type(labels[i],x,84,32,'#fff3cc','center',true,165)
    line(x-90,110,x+90,110,gold,1.6)
    diamond(x,110,5,col,gold)
    const faces = i ? (compare ? clash.rolls[1] : beat.evade?.rolls) : beat.faces
    if (!faces) {
      type('防壁 '+wall,x,156,26,col)
      continue
    }
    const value = compare ? clash.power[i] : i ? beat.evade.power : beat.power
    const lost = compare && impact >= 0 && clash.lost[i].length
    const gx = 600-dir*(compare ? 100-50*smooth((motion+10)/10) : 113)
    if (lost && clash.lost[i].length === faces.filter(v=>v!=null).length) {
      c.save()
      c.translate(gx,107)
      fracture({crack:1,sinceBreak:motion,force:.8},col,value,dir)
      c.restore()
    } else {
      const reveal = compare && rolling || i && beat.evade && impact < -5
      gem(gx,107,col,reveal ? '·' : value,.98+(compare ? 0 : .1*recoil))
    }
    type('基礎 '+p.base,x-dir*125,161,21,col)
    faces.forEach((v,j) => {
      const dx = x+dir*(j-(faces.length-1)/2)*51
      const current = !i && blow?.die===j+1
      const tumble = compare ? rolling && v!=null : current && rolling
      const gone = lost && clash.lost[i].includes(j+1)
      const face = tumble ? spin(p.dice[j],age,j+i) : v
      c.save()
      c.translate(dx,161+(tumble ? shake : 0))
      if (gone) {
        c.scale(.52,.52)
        fracture({crack:1,sinceBreak:motion*1.4,force:.35},col,v,dir)
      } else if (face==null) {
        diamond(0,0,16,'#041932a9','#7892a6',19)
      } else {
        if (!compare && !i && (!current && j+1 < (blow?.die ?? Infinity))) c.globalAlpha*=.47
        if (current) bloom(0,0,41,42,'#ffcf758a')
        diamond(0,0,current ? 23 : 20,'#0d243e',current ? gold : col,24)
        type(face,0,0,23,current ? gold : '#fff4dc')
      }
      c.restore()
    })
    if (compare && !rolling && p.stat_faces) type('＋'+clash.stat[i],x+dir*117,161,21,gold)
    if (blow && !i && !rolling && impact < -7) {
      const k = smooth((impact+23)/16)
      c.globalAlpha = alpha*(1-k)
      type('＋'+blow.roll,mix(gx-57,gx,k),mix(191,153,k),27,gold)
      c.globalAlpha = alpha
    }
  }
  if (compare) {
    sparks(600,107,impact,1)
    const current = t.beats.filter(b=>b.type==='clash' && b.start<=f).length
    type('マッチ進行 '+current+'回目',600,24,20,gold)
    if (impact>=0) {
      sparks(600,379,motion+2,amount||1)
      if (beat.start+beat.length === t.end)
        type(!amount ? '相殺' : amount < 0 ? '阻止' : '突破',600,220,29,gold)
    }
  } else {
    type('第 '+blow.die+' 打',600,26,22,gold)
    const a = actors[target], x = a.x, y = a.y-136
    if (motion>=-8 && motion<=18) {
      const k = smooth((motion+8)/10)
      const d = blow.die%2===1 ? 1 : -1
      const reach = heavy ? 152 : 120
      c.save()
      c.globalAlpha *= 1-smooth(motion/18)
      c.shadowColor = teams[0]
      c.shadowBlur = 20
      const tipX = mix(566,798+reach,k), tipY = y+d*reach*(1-2*k)
      for (const [width,color] of [[heavy ? 31 : 21,'#61e7ff77'],[heavy ? 9 : 6,'#fffcdc']]) {
        c.strokeStyle = color
        c.lineWidth = width
        c.beginPath()
        c.moveTo(566,y+d*reach)
        c.quadraticCurveTo(566+266*k,y+d*reach*(1-.36*k),tipX,tipY)
        c.stroke()
      }
      star(tipX,tipY,heavy ? 32 : 23)
      c.restore()
    }
    if (impact>=0) {
      if (evade) type('回避',1050,y-65,34,teams[1])
      if (damage) {
        sparks(x,y,motion+2,1)
        if (heavy) sparks(x,y,motion+3,-1)
        const amount = damage.amount-damage.absorbed
        const label = amount ? 'HP −'+amount : '防壁'
        type(label,1050,y-50-26*smooth(impact/19),heavy ? 46 : 37,heavy ? gold : '#fff0d9')
        if (damage.absorbed) type('吸収 '+damage.absorbed,1050,y-8,24,teams[1])
      }
    }
  }
  c.restore()
}
