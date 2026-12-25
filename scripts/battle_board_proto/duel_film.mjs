import { drawAttack, drawBolt, drawSlash } from '../../static/js/battle/duel/attacks.js'
import { flightOf, stopOf } from './arts.mjs'
import { statesAt } from './duel.mjs'
import { aimAt } from './field_camera.mjs'
import { remainingHp } from './pieces.mjs'
import { inscription } from './regalia.mjs'
import { smooth, sat, mix, damagePosition } from './scene.mjs'

const sources = {fissure:'亀裂',thorns:'荊棘',rupture:'破裂',extra:'追加'}

// 複数ダイスの対決を、盤面の人物の手前に描く。値は duelAt が記録から求めたものだけを使う。
export function duelFilm({c,paint,craft,fracture,sparks,barrier,bloom,diamond,ellipse,line,path,star,type,teams,gold,paper,names,maxHp}) {
  // 武器は刃を交え、魔法は光、遠隔は弾をぶつける。
  function cross(s, age, winner, decided) {
    const arts = s.match.arts ?? [], actors = s.actors.slice(0,2)
    paint(smooth((age+13)/11)*(1-smooth((age-4)/12)), () => {
      c.globalCompositeOperation = 'lighter'
      const gap = 72*(1-smooth((age+13)/12))
      for (const [i,d] of [[0,1],[1,-1]]) {
        if (arts[i]?.ranged) continue
        const x = 600-d*gap
        path([[x-58*d,285],[x+d*46,407],[x+d*58,416],[x+d*52,392]],arts[i]?.magic ? '#947aff' : teams[i])
        line(x-58*d,285,x+d*58,416,arts[i]?.magic ? '#dcfaff' : '#fff8df',3)
      }
    })
    for (const [i,a] of actors.entries()) if (arts[i]?.ranged) {
      const [x,y,h] = a.home
      drawBolt(c,age,x+a.dir*h*.4,y-h*.5,600,349,arts[i].magic,Math.max(.75,Math.min(1,h/250)))
    }
    if (arts.some(v => v?.magic) && age >= 0) paint(1-smooth((age-3)/15), () => {
      c.globalCompositeOperation = 'lighter'
      bloom(600,349,150,110,'#8a72ffb0')
      for (const n of [0,5]) if (age > n) ellipse(600,349,22+(age-n)*8,22+(age-n)*8,null,'#bfe2ffb0',2.5)
    })
    sparks(600,349,age,winner === 1 ? -1 : 1)
    if (!decided || age < 0 || age > 26) return
    // 決着の溜め。押し合う間だけ光を強くする。
    paint(1-smooth((age-13)/13), () => {
      c.globalCompositeOperation = 'lighter'
      bloom(600,349,90+age*5,64+age*2,'#ffc94c99')
      bloom(600,349,240,9,'#fff4b6ee')
      ellipse(600,349,30+age*3.4,30+age*3.4,null,'#ffda85aa',2)
      star(600,349,24+8*Math.sin(age*.9),paper)
    })
  }

  function numbers(s) {
    for (const {side,age,alpha,items,evaded,heavy} of s.marks) {
      if (age < 0) continue
      const at = damagePosition(s.actors[side],side ? 1 : -1,age)
      // 語は数字より長い。駒に近い端を揃え、外へ伸ばす。
      const out = side ? 1 : -1, word = (value,y,px,col,serif) => type(value,at.x-out*22,y,px,col,side ? 'left' : 'right',serif)
      paint(alpha, () => {
        if (evaded) return word('回避',at.y,36,teams[side],true)
        let y = at.y
        for (const w of items) {
          const lost = w.amount-w.absorbed
          if (w.source === 'barrier') {
            word('バリア ＋'+w.amount,y,27,teams[side])
            y += 34
          } else if (w.source === 'normal') {
            bloom(at.x,y,103,77,(lost ? '#fd5146' : '#4fc8ff')+'5c')
            if (lost) type('−'+lost,at.x,y,(heavy ? 80 : 66)+11*Math.sin(Math.PI*sat(age/12)),'#ffbbb0','center',true)
            if (w.absorbed && lost) type('吸収 '+w.absorbed,at.x,y+47,23,'#a9e8ff')
            else if (w.absorbed) word('吸収 '+w.absorbed,y,32,'#a9e8ff')
            y += lost && w.absorbed ? 78 : 50
          } else if (lost) {
            word((sources[w.source] ?? '追加')+' −'+lost,y,27,'#ffcf9c')
            y += 31
          }
        }
      })
    }
    const total = s.play.total
    if (total) paint(smooth(total.age/8)*s.window, () => {
      bloom(600,330,128,84,'#071326ee')
      type('合計ダメージ',600,289,19,gold,'center',true)
      type(total.amount,600,336,54+7*Math.sin(Math.PI*sat(total.age/14)),paper,'center',true)
      if (total.absorbed) type(total.absorbed === total.amount ? '全て吸収' : '吸収 '+total.absorbed,600,379,20,'#a9e8ff')
    })
  }

  function combat(s) {
    const {beat,age,sides} = s.play
    if (beat.type === 'clash') {
      const guard = sides.findIndex(p => p.role === 'guard')
      if (guard < 0) cross(s,age,beat.winner,beat.decided)
      else {
        const broken = sides[guard].dice.every(v => ['breaking','broken'].includes(v.state))
        const [x,y,h] = s.actors[guard].home, d = guard ? 1 : -1, look = s.match.arts?.[1-guard]
        const size = s.match.far ? Math.min(1,h/250) : 1
        if (look?.ranged) {
          const [sx,sy,sh] = s.actors[1-guard].home
          drawBolt(c,age,sx+d*sh*.4,sy-sh*.5,x-d*172*size,y-140*size,look.magic,Math.max(.75,size))
        }
        paint(1, () => {
          // 障壁は、間合いを詰めた時と同じだけ守る人の前に置く。
          c.translate(x,y)
          c.scale(size,size)
          c.translate(-600-d*193.75,-490)
          barrier({guardSide:guard,damage:broken,age:age-14,duel:{sinceContact:age,sinceBreak:age-10},impact:{dir:d}})
        })
      }
    }
    // 次の打が始まっても、前の打の余韻と次の詠唱は消さない。
    const blows = s.match.play.beats.filter(b => b.type === 'blow')
    for (const [n,b] of blows.entries()) {
      const since = s.f-b.hit
      if (since < -66 || since > 66) continue
      const flip = blows.filter((x,i) => i < n && x.side === b.side).length % 2 ? -1 : 1
      const missed = b.evade?.evaded, heavy = b.strong && !missed, slash = b.art.form === 'slash' && !b.art.ranged && !b.art.magic
      if (slash && !heavy) {
        if (b === beat) drawSlash(c,since,s.impact)
      } else {
        const aim = aimAt(s.actors,b.side)
        drawAttack(c,since,{aim,from:s.actors[b.side],to:s.actors[1-b.side],look:b.art,heavy,flight:flightOf(b.art),stop:stopOf(heavy),flip:slash ? flip : 1})
      }
      if (b !== beat || missed || b.art.magic) continue
      sparks(s.impact.x,s.impact.y,age,s.impact.dir)
      if (beat.finisher || beat.defeat) sparks(s.impact.x,s.impact.y,age-3,-s.impact.dir)
    }
    numbers(s)
  }

  // 使った物は金の芯、割れた物は×。色だけに頼らない。
  function die(x, y, v, col, current) {
    c.save()
    c.translate(x,y)
    if (v.state === 'broken') {
      diamond(0,0,13,'#261e2b','#a47079',15)
      line(-6,-6,6,6,'#ff948b',2.5)
      line(-6,6,6,-6,'#ff948b',2.5)
    } else if (v.state === 'spent') {
      diamond(0,0,13,'#342b24',gold,15)
      diamond(0,0,6,gold,'#fff6cd',8)
    } else if (v.state === 'breaking') {
      c.scale(.42,.42)
      fracture({crack:1,sinceBreak:v.age,force:.35},col,v.face ?? '',x < 600 ? -1 : 1)
    } else if (v.state === 'idle') diamond(0,0,14,'#041932c9','#7892a6',17)
    else {
      if (v.state === 'rolling') c.rotate(.22*Math.sin(v.face*2.1+x))
      if (current) bloom(0,0,34,34,'#ffcf758a')
      diamond(0,0,current ? 20 : 17,'#0d243e',current ? gold : col,current ? 21 : 19)
      type(v.face,0,1,20,current ? gold : paper)
    }
    c.restore()
  }

  function titles(s) {
    const {beat,age,sides,label,labelAge} = s.play
    for (const [i,p] of sides.entries()) {
      const tag = s.labels[i], a = s.actors[i], d = a.dir, col = teams[i]
      if (p.name) paint(tag.alpha, () => {
        const y = tag.y+(1-tag.alpha)*10, layout = inscription(tag.x,d)
        craft.caption(layout,y,col,p.name,s.match.slots[i] ?? '·',p.min,p.max,false)
        const pitch = 39, row = y+55
        const spot = n => layout.center+d*20+(n-(p.dice.length-1)/2)*pitch
        type('基礎 '+p.base,layout.center-d*(18+p.dice.length*pitch/2+16),row,15,col)
        p.dice.forEach((v,n) => die(spot(n),row,v,col,v.active))
        const striking = beat.type === 'blow' && beat.side === i
        const taken = striking ? s.f-beat.take : Infinity
        const pulse = striking ? Math.sin(Math.PI*sat(taken/13)) : beat.type === 'clash' ? Math.sin(Math.PI*sat((age+23)/13)) : 0
        paint(p.broken === null ? 1 : 1-smooth((p.broken-33)/4), () => {
          c.translate(layout.stone,y)
          if (p.broken !== null) return fracture({crack:1,sinceBreak:p.broken,force:beat.decided ? .8 : .5},col,p.power,-d)
          c.scale(.81+.14*pulse,.81+.14*pulse)
          if (pulse) bloom(0,0,104,94,'#ffdf9f66')
          craft.crystal(i,p.power)
        })
        if (striking && beat.note) type(beat.note,layout.stone,y+58,19,gold,'center',true)
        // 使う出目を宝石まで運んでから、威力を更新する。
        if (striking && taken >= -14 && taken < 0) {
          const k = smooth((taken+14)/14)
          const x = mix(spot(beat.die-1),layout.stone,k), h = mix(row,y,k)
          bloom(x,h,36,36,'#ffcb6999')
          type('＋'+beat.face,x,h,24,gold,'center',true)
        }
      })
      // 走り寄る間は、足元の名前だけを見せる。
      paint(tag.alpha*(1-s.window), () => {
        const y = Math.min(640,a.ground+24)
        bloom(a.x,y,74,20,'#020612c8')
        type(names[a.key],Math.min(1130,Math.max(70,a.x)),y,22,col,'center',true,260,'22px "Zen Antique","Yu Mincho",serif')
      })
      paint(s.window, () => {
        const cx = 600-d*213, cy = 554, v = s.vitals[i], since = s.f-v.at
        const ghost = v.loss*(1-smooth((since-8)/23)), max = maxHp(a.key)
        bloom(cx,cy+10,193,89,'#020612e8')
        type(names[a.key],cx,cy-17,22,col,'center',true,260,'22px "Zen Antique","Yu Mincho",serif')
        craft.gauge(cx,cy+9,v.hp/max,(v.hp+ghost)/max,col)
        type('HP',cx-95,cy+34,17,paper,'left')
        remainingHp(c,cx-19,cy+34,v.hp,max,since,-v.loss,v.heavy)
        if (p.barrier) type('バリア '+p.barrier,cx+63,cy+34,17,'#a9e8ff')
        // この対決で変わった状態は、HPの帯の外側へ積む。
        statesAt(s.match.play,i,s.f).slice(-3).forEach((v,n) => {
          const age = s.f-v.at, x = cx-d*(124+22*(1-smooth(age/9))), y = cy-14+n*27
          paint(smooth(age/7), () => {
            bloom(x-d*42,y,78,17,'#020612d8')
            diamond(x,y,6+4*(1-smooth(age/16)),v.name === 'FP' ? gold : v.value ? '#ff9a7a' : '#8fa3b5','#ffe5c4')
            type(v.name+(v.value ? '  '+v.value : '  解除'),x-d*15,y,19,v.value ? '#ffd9c2' : '#b9c8d6',d > 0 ? 'right' : 'left')
          })
        })
        if (v.hp <= 0 && since > 10 && v.at >= 0) paint(smooth((since-10)/14), () => {
          bloom(cx,627,104,27,'#4a0b14e0')
          type('戦闘不能',cx,627,25,'#ffb3a8','center',true)
        })
      })
    }
    if (label) paint(s.window*smooth(labelAge/16), () => {
      const x = label === '勝　利' ? 600-s.actors[s.match.winner].dir*213 : 600
      bloom(x,627,110,28,'#f6bd5466')
      type(label,x,627,25,gold,'center',true)
      for (const sign of [-1,1]) star(x+sign*(label === '勝　利' ? 65 : 80),627,6,gold)
    })
  }
  return {combat,titles}
}
