import { remainingHp } from './pieces.mjs'
import { changeAt } from './changes.mjs'
import { frameAt } from './exchange_frame.mjs'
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
  const hold = evade ? 0 : beat.decision ? 20 : beat.defeat ? 16 : heavy ? 9 : 6
  const motion = impact < 0 ? impact : Math.max(0,impact-hold)
  const recover = smooth((motion-6)/(heavy ? 31 : beat.fastLink ? 16 : 21))
  const load = beat.load ?? 0
  const wind = smooth((motion+26+load)/15)*(1-smooth((motion+11)/9))
  const drive = smooth((motion+11)/11)*(1-recover)
  const recoil = smooth((motion+1)/6)*(beat.defeat ? 1 : 1-recover)
  const dodge = evade ? smooth((motion+9)/9)*(1-recover) : 0
  const shock = impact<0 || evade ? 0 : Math.sin(impact*2.4)*(heavy ? 7 : 4)*(1-smooth(impact/12))
  camera.x += shock
  const actors = stage.homes.map(([x,y,h],key) => {
    const side = key===source ? 0 : key===target ? 1 : 2
    const dir = side ? -1 : 1
    const lunge = compare ? 91 : heavy ? 176 : 144
    // 次打の開始姿勢と直前の引き戻しを同じ間合いでつなぐ。
    const near = impact < 0 ? beat.linked : beat.follow
    const pull = beat.linked ? 23 : heavy ? 46 : 28
    const step = compare || !side ? mix(near ? 105 : 0,lunge,drive)-pull*wind : 0
    const push = compare ? amount*recoil*(dir===amount ? 10 : 68) : side ? (heavy ? 86 : 50)*recoil + 105*dodge : 0
    const stance = (side===0 ? 402 : 798)+dir*step
    return {key,id:side,alpha:side===1 && beat.defeat ? 1-changeAt({at:hit},age) : 1,
      x:side===2 ? x*level+camera.x : mix(x,stance,approach)+push+shock,
      y:side===2 ? y*level+camera.y : mix(y,530,approach)+wind*5-10*drive*(1-drive)-dodge*14,
      h:side===2 ? h*level : mix(h,257,approach),
      angle:side===2 ? 0 : dir*step*.0012+push*.002}
  })
  stage.draw({f:clock,camera,actors,damageById:[],focus:smooth(f/9),winner:amount>0 ? 0 : 1,
    backgroundAlpha:1-.93*smooth(f/10),damage:damage && !compare && damage.amount>damage.absorbed ? 1 : 0,age:motion})
  c.setTransform(c.canvas.width/1200,0,0,c.canvas.height/675,0,0)
  if (!t.summary) c.clearRect(0,0,1200,675)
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
    if (!t.summary) {
      diamond(x-dir*116,84,21,'#0a1427',gold,24)
      type(speed ?? '·',x-dir*116,84,21,col)
    }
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
      if (t.summary) type('①②③'[j],dx,207,18,gone ? gold : col)
      const face = tumble ? spin(p.dice[j],age,j+i) : v
      c.save()
      c.translate(dx,161+(tumble ? shake : 0))
      const broken = t.summary && ((compare && v==null) ||
        (!compare && beat.clash?.rolls[i][j]===null) || (gone && motion>=10))
      const spent = t.summary && !compare && !i && (j+1 < blow.die ||
        (current && impact+load >= (beat.transfer ? -15-beat.transfer : -15)))
      if (broken) {
        diamond(0,0,17,'#261e2b','#a47079',19)
        line(-8,-8,8,8,'#ff948b',3)
        line(-8,8,8,-8,'#ff948b',3)
      } else if (spent) {
        diamond(0,0,17,'#342b24',gold,19)
        diamond(0,0,8,gold,'#fff6cd',10)
      } else if (gone) {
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
    if (beat.transfer && !i) {
      // 出目を18コマかけて縁まで運び、威力更新後は光だけが中心に入る。
      const elapsed = impact+load+15
      if (elapsed >= -beat.transfer && elapsed < 0) {
        const dx = x+dir*(blow.die-1-(faces.length-1)/2)*51
        const k = smooth(1+elapsed/beat.transfer)
        const px = mix(dx,gx-54,k), py = mix(161,126,smooth(k/.35))
        bloom(px,py,35,35,'#ffcb6999')
        diamond(px,py,15,'#0d243e',gold)
        type(blow.roll,px,py,19,gold)
      } else if (elapsed>=0 && elapsed<8) {
        const k = smooth(elapsed/8)
        bloom(mix(gx-54,gx,k),mix(126,107,k),38*(1-k),30*(1-k),'#fff0bdcc')
      }
    } else if (blow && !i && !rolling && impact+load < -7) {
      const k = smooth((impact+load+23)/16)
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
      if (t.summary) {
        for (const [i,lost] of clash.lost.entries()) {
          if (lost.length) type('①②③'[lost[0]-1]+' 破壊',i ? 870 : 330,247,23,teams[i])
        }
        if (beat.decision) type(beat.decision.winner === 'attacker' ? '攻撃側の勝利' : '相手側の勝利',600,220,25,gold)
      }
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
        if (t.summary) {
          const dx = x+168, dy = y-24-21*smooth(impact/19)
          const showHit = t.summary===t.end || f<t.summary
          if (showHit) type(damage.amount,dx,dy,beat.defeat ? 58 : heavy ? 49 : 43,gold)
          if (damage.absorbed && showHit) type('吸収 '+damage.absorbed,dx,dy+45,22,teams[0])
        } else {
          const amount = damage.amount-damage.absorbed
          const label = amount ? 'HP −'+amount : '防壁'
          type(label,1050,y-50-26*smooth(impact/19),heavy ? 46 : 37,heavy ? gold : '#fff0d9')
          if (damage.absorbed) type('吸収 '+damage.absorbed,1050,y-8,24,teams[1])
        }
      }
    }
  }
  c.restore()
  if (!t.summary && blow && damage && impact>=0) {
    type('HP',756,629,17,teams[1])
    remainingHp(c,820,629,damage.hp_after,people[target].max,impact,
      -Math.max(0,damage.amount-damage.absorbed),blow.power>=18)
  }
  if (t.summary) {
    const result = impact>=0 && damage ? damage : beat.before
    type('HP '+result.hp_after,805,629,23,teams[1])
    if (result.barrier_after) type('バリア '+result.barrier_after,974,629,22,teams[0])
    if (beat.defeat && impact>=0) type('戦闘不能',805,555,24,gold)
    if (t.end>t.summary && f>=t.summary) {
      c.save()
      c.globalAlpha = smooth((f-t.summary)/9)
      bloom(600,413,155,68,'#071326ee')
      type('合計ダメージ',600,388,21,gold)
      type(t.total,600,435,48,'#fff7df')
      if (t.absorbed) type(t.fullyAbsorbed ? '全て吸収' : '吸収合計 '+t.absorbed,600,481,21,teams[0])
      c.restore()
    }
  }
}
