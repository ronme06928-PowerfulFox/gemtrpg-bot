// 第24回。戦闘記録や人物に依存しない、石・留め具・金細工。
export function guideLayout(count) {
  const pitch = Math.min(25, 540 / Math.max(1, count - 1))
  const title = 600 - (20 + (count - 1)*pitch)/2
  return { title, pitch, stones:Array.from({ length:count }, (_,i) => title + 100 + i*pitch) }
}

export function inscription(x,d,bounce = 0) {
  const center = x-d*38*bounce
  return { slot:center-d*111, center, width:170, stone:center+d*141 }
}

const ivory = '#fff7da', gold = '#e5b965', dark = '#100f20'
const cuts = [
  ['#eaffff','#73efff','#169ae9','#164aaf','#0a225a'],
  ['#fff5db','#ffaf83','#ff5846','#ae2046','#510e32']
]

export function regalia({ c, gradient, path, ellipse, line, diamond, star, bloom, type }) {
  function metal(y,r) {
    return gradient(0,y-r,0,y+r,ivory,'#e3ad57','#875126','#ffe7a0','#ae6e34')
  }

  // 数字の下に濃い石の芯を残す。外周の三角面は光源側を明るくする。
  function jewel(side, power) {
    const colors = cuts[side]
    bloom(0,0,86,83,colors[2]+'66')
    const rim = metal(0,57)
    const corners = [[0,-55],[32,-26],[49,0],[32,26],[0,55],[-32,26],[-49,0],[-32,-26]]
    path(corners,dark,dark,9)
    path(corners,colors[4],rim,5)
    const inner = corners.map(([x,y]) => [x*.7,y*.64])
    const light = [1,2,3,2,3,4,2,0]
    corners.forEach((a,i) => {
      const j = (i+1)%8, b = corners[j]
      const tip = [(a[0]+b[0])*.47,(a[1]+b[1])*.47]
      path([a,b,inner[j],inner[i]],colors[light[i]])
      path([inner[i],tip,inner[j]],colors[light[(i+3)%8]],'#ffffff60',.8)
    })
    path(inner,gradient(-8,-33,9,36,colors[3],'#071632','#090e20',colors[3]),colors[0],1.6)
    for (const d of [-1,1]) {
      path([[-11,d*48],[0,d*62],[11,d*48],[0,d*52]],rim,dark,1.5)
      diamond(0,d*49,4,colors[0],gold,6)
      path([[d*43,0],[d*49,-7],[d*56,0],[d*49,7]],rim,dark,1.5)
    }
    star(-27,-29,9)
    type(power,0,2,38,ivory,'center',true,57)
  }

  // 背景が透ける一枚の結晶。上面から入る光を底の二面で返す。
  function crystal(side,power) {
    const [ice,light,hue,deep] = cuts[side]
    const top = [0,-56], left = [-48,0], right = [48,0], foot = [0,56]
    const a = [-27,-15], b = [16,-28], d = [-15,29], e = [29,13]
    bloom(0,4,77,76,hue+'53')
    path([top,right,foot,left],gradient(-12,-49,12,51,
      ice+'ed',hue+'ac',deep+'78',hue+'b0',ice+'ed'),light,1.6)
    path([top,b,a,left],gradient(-25,-37,0,-10,'#ffffffda',ice+'12'))
    path([top,right,b],light+'77')
    path([left,a,d],light+'70')
    path([b,right,e],deep+'54')
    path([left,d,foot],gradient(-39,9,-4,47,deep+'60',light+'da'))
    path([d,e,foot],gradient(0,18,0,53,ice+'18',ice+'f5'))
    path([right,foot,e],light+'bc')
    path([a,b,e,d],gradient(0,-27,0,30,'#ffffff22','#07132866',ice+'35'),'#ffffff65',1.2)
    path([left,top,right],null,'#fffeece0',2)
    path([[-39,-10],[-8,-43],[b[0],b[1]],a],'#ffffff32')
    path([[6,46],[37,11],e],'#ffffffab')
    star(-25,-26,6,'#ffffff')
    type(power,0,2,39,'#ffffff','center',true,57)
  }

  function caption(layout,y,col,name,slot,min,max,lead) {
    const x = layout.center, sx = layout.slot, rim = metal(y,22)
    bloom(x,y,186,79,'#030816fa')
    // 細い二本の線で留め具と石座をつなぐ。文字の後ろには板を敷かない。
    for (const sign of [-1,1]) {
      const u = sign*84
      path([[x+u,y],[x+u*.77,y+5],[x+u*.35,y],[x+u*.77,y+2]],gold)
      diamond(x+u,y,5,col,gold,4)
    }
    line(x-100,y,x+100,y,rim,2)
    line(x-57,y-1,x+57,y-1,ivory,1)
    ellipse(sx,y,21,21,dark,rim,2.5)
    ellipse(sx,y,17,17,gradient(sx,y-16,sx,y+16,'#284363','#081224'),col,1.4)
    for (const k of [-1,1]) diamond(sx,y+k*20,4,col,gold,6)
    type(slot,sx,y,22,ivory,'center',true,30)
    type(name,x,y-22,27,ivory,'center',true,layout.width)
    type('威力',x-50,y+22,16,col)
    type(min+' – '+max,x+22,y+22,25,ivory,'center',true,101)
    if (lead) {
      bloom(x,y+49,39,16,col+'77')
      path([[x-25,y+40],[x,y+46],[x+25,y+40],[x,y+55]],rim,dark,1)
      diamond(x,y+49,6,col,ivory,10)
    }
  }

  function gauge(x,y,hp,previous,col) {
    const rim = metal(y,8)
    path([[x-110,y],[x-92,y-6],[x+92,y-6],[x+110,y],[x+92,y+6],[x-92,y+6]],dark,rim,2)
    function fill(ratio,color) {
      if (ratio <= 0) return
      c.fillStyle = color
      c.fillRect(x-94,y-3.5,188*Math.min(1,ratio),7)
    }
    fill(previous,gold)
    fill(hp,gradient(x,y-4,x,y+4,'#ecffe6','#6ff7bc','#149c89'))
    for (const k of [-1,0,1]) line(x+47*k,y-4,x+47*k,y+4,'#07142d99',1.4)
    for (const k of [-1,1]) {
      diamond(x+102*k,y,10,dark,rim,9)
      diamond(x+102*k,y,6,col,ivory,5)
    }
  }

  function guide(label,count,index,colors) {
    const { title, pitch, stones } = guideLayout(count)
    type(label,title,22,18,ivory,'center',true,153)
    const r = Math.min(8,pitch*.34)
    const start = stones[0]-18, end = stones.at(-1)+18
    line(start,22,end,22,gold,1.6)
    for (const x of [start,end]) star(x,22,4,gold)
    stones.forEach((x,i) => {
      const col = colors[i]
      diamond(x,22,r,dark,gold)
      if (col) {
        diamond(x,22,r*.74,col)
        path([[x-r*.74,22],[x,22-r*.74],[x+r*.74,22]],'#ffffff99')
      }
      if (i === index) {
        bloom(x,22,25,21,'#ffc64a88')
        diamond(x,22,r*1.32,null,ivory,r*1.6)
        star(x,22,r*.72)
      }
    })
  }
  return { jewel, crystal, caption, gauge, guide }
}
