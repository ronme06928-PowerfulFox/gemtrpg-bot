// 戦闘とラウンドの始まり。始まりの姿だけを足し、終わりは普段の盤面そのものにする。
const ease = 'cubic-bezier(.2,.8,.3,1)'
let running = [], layer

// 押す・キーを打つ・解決を始めると、残りを飛ばして普段の盤面にする。
export function finishOpening() {
  running.forEach(a => a.finish())
  running = []
  layer?.remove()
  layer = null
  for (const type of ['pointerdown','keydown']) removeEventListener(type,finishOpening,true)
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function run(el, frames, options) {
  const a = el.animate(frames,{ fill:'backwards',easing:ease,...options })
  running.push(a)
  return a
}

function curtain(host = document.getElementById('board')) {
  layer = document.createElement('div')
  layer.className = 'opening'
  layer.setAttribute('aria-hidden','true')
  host.append(layer)
  for (const type of ['pointerdown','keydown']) addEventListener(type,finishOpening,true)
}
function title(text, name, delay, duration) {
  const box = document.createElement('div'), options = { delay,duration,fill:'both',easing:'linear' }
  box.className = 'opening-title '+name
  box.innerHTML = '<strong></strong><i></i>'
  box.firstChild.textContent = text
  layer.append(box)
  run(box,[{opacity:0},{opacity:1,offset:.16},{opacity:1,offset:.76},{opacity:0}],options)
  run(box.firstChild,[{letterSpacing:'.7em',transform:'scale(1.12)'},{letterSpacing:'.32em',transform:'none',offset:.34,easing:'linear'},{letterSpacing:'.36em',transform:'none'}],{...options,easing:ease})
  return run(box.lastChild,[{transform:'scaleX(0)'},{transform:'scaleX(1)',offset:.4},{transform:'scaleX(1)'}],{...options,easing:ease})
}
const roundTitle = (round, delay) => title('ROUND '+round,'brief',delay,1150)

// 速い順に降りる速度の宝石。順番がそのまま行動の順になる。
function gems(order, delay, span) {
  const slots = order.map(id => document.querySelector('[data-slot="'+CSS.escape(id)+'"]')).filter(Boolean)
  slots.forEach((el,i) => run(el,[{opacity:0,transform:'translateY(-46px) scale(1.5)'},{opacity:1,transform:'translateY(3px) scale(.92)',offset:.7},{opacity:1,transform:'none'}],
    { delay:delay+span*i/Math.max(1,slots.length-1),duration:360 }))
}

export function openRound(data) {
  finishOpening()
  if (calm()) return
  curtain()
  enact(data)
  const own = layer
  Promise.allSettled(running.map(a => a.finished)).then(() => { if (layer === own) finishOpening() })
}

function enact({ round, people, order }) {
  if (round > 1) {
    // 演出の明るさのまま並んだ盤面から、宣言の盤面へ。手札は題字の後に上げる。
    const settle = { duration:520,easing:'ease-in-out' }
    for (const el of document.querySelectorAll('#units .portrait img')) run(el,[{offset:0,filter:'none'}],settle)
    for (const el of document.querySelectorAll('#units .stats')) run(el,[{opacity:0},{opacity:1}],settle)
    roundTitle(round,120)
    gems(order,380,Math.min(620,order.length*55))
    return tools(['#pairReadout','#tray'],520)
  }
  const boss = people.find(p => p.boss), units = [...document.querySelectorAll('#units > .unit')]
  const walk = 900, shade = boss ? 1000 : 850
  const veil = document.createElement('div')
  veil.className = 'opening-veil'
  layer.prepend(veil)
  run(veil,[{opacity:1},{opacity:0}],{ duration:1100,fill:'both',easing:'ease-out' })
  title('戦闘突入','first',150,1750)
  roundTitle(round,1850)
  const nth = { ally:0,enemy:0 }
  units.forEach((unit,i) => {
    const p = people[i], el = unit.querySelector('.portrait'), figure = el.firstElementChild, n = nth[p.side]++
    run(unit.querySelector('.stats'),[{opacity:0},{opacity:1}],{ delay:1900+n*35,duration:350 })
    if (p.side === 'ally') {
      const from = el.getBoundingClientRect(), delay = 120+n*85
      run(el,[{transform:'translateX('+-(from.right+30)+'px)'},{transform:'none'}],{ delay,duration:walk,easing:'cubic-bezier(.25,.6,.4,1)' })
      run(figure,[{transform:'none'},{transform:'translateY(-7px) rotate(1.5deg)'},{transform:'none'}],{ delay,duration:walk/4,iterations:4,easing:'ease-in-out' })
    } else {
      const delay = (p.boss ? 420 : 560)+n*70
      run(el,[{opacity:0,transform:'translateY(16px) scale(.94)'},{opacity:1,transform:'none',offset:.45},{opacity:1,transform:'none'}],{ delay,duration:shade })
      run(figure,[{filter:'brightness(0)'},{filter:'brightness(0)',offset:.55},{filter:'brightness(1.7)',offset:.78},{filter:'brightness(1)'}],{ delay,duration:shade,easing:'linear' })
    }
  })
  gems(order,1950,Math.min(700,order.length*55))
  tools(Object.keys(OFF),2350)
}

const OFF = { 'body > header':'translateY(-105%)','#dock':'translateX(-105%)','#tray':'translateY(110%)','#pairReadout':'translateY(-105%)' }
function tools(names, delay) {
  for (const name of names) {
    const el = document.querySelector(name)
    if (el) run(el,[{transform:OFF[name],opacity:0},{transform:'none',opacity:1}],{ delay,duration:420 })
  }
}

const OUTCOMES = { ally_win:['victory','VICTORY','戦闘勝利'],enemy_win:['defeat','DEFEAT','戦闘敗北'],draw:['draw','DRAW','引き分け'] }

// 戦闘終結。現行アプリの combat-conclusion と同じ構成と時刻。閉じるか、押すと次へ進む。
export async function closeBattle(result, people, changes, layout) {
  finishOpening()
  document.body.classList.add('settled')
  for (const p of people) {
    const unit = document.querySelector('.unit[data-person="'+CSS.escape(p.id)+'"]'), hp = Math.max(0,changes.find(c => c.name === p.name)?.after[0] ?? p.hp)
    if (!unit) continue
    const number = unit.querySelector('.hp span')
    number.textContent = number.dataset.n = hp
    unit.querySelector('.hp i').style.setProperty('--fill',100*hp/p.max+'%')
    unit.classList.toggle('fallen',hp <= 0)
  }
  layout()
  const [name,word,label] = OUTCOMES[result]
  curtain(document.body)
  layer.classList.add('conclusion',name)
  layer.removeAttribute('aria-hidden')
  layer.setAttribute('role','status')
  layer.innerHTML = '<div class="card"><strong></strong><small></small></div>'
  const card = layer.firstChild, strong = card.firstChild
  strong.textContent = word
  card.lastChild.textContent = label
  const hold = run(layer,[{opacity:1},{opacity:1}],{ duration:4200 })
  if (!calm()) {
    run(layer,[{opacity:0},{opacity:1}],{ duration:280,easing:'ease-out' })
    if (name === 'victory') cheer(card,strong)
    if (name === 'defeat') sink(card,strong)
  }
  await hold.finished
  finishOpening()
}
const part = (host, name) => host.appendChild(Object.assign(document.createElement('i'),{ className:name }))

// 字の上を光の帯が走り、縁が一度光り、金のきらめきが昇る。
function cheer(card, strong) {
  strong.dataset.word = strong.textContent
  run(strong,[{backgroundPosition:'130% 0'},{backgroundPosition:'-30% 0'}],{ delay:150,duration:550,easing:'ease-in-out',pseudoElement:'::after' })
  run(part(card,'rim'),[{opacity:.7},{opacity:0}],{ delay:100,duration:800,fill:'both',easing:'linear' })
  for (let i = 0; i < 26; i++) {
    const spark = part(card,'spark'), edge = Math.random(), along = Math.random()*100+'%', drift = (Math.random()-.5)*40, size = 7+Math.random()*9
    spark.style.width = spark.style.height = size+'px'
    spark.style.left = edge < .5 ? along : edge < .75 ? '-14px' : 'calc(100% + 4px)'
    spark.style.top = edge < .5 ? '100%' : along
    const life = 600+Math.random()*400
    run(spark,[{opacity:0,transform:'none'},{opacity:1,offset:.15},{opacity:.85,offset:.55},{opacity:0,transform:'translate('+drift+'px,'+-(50+Math.random()*110)*life/1000+'px) scale(.5)'}],
      { delay:100+Math.random()*1150,duration:life,fill:'both',easing:'linear' })
  }
}
// 字が沈んで暗くなり、上から浅い影が降りる。閉じるまで保つ。
function sink(card, strong) {
  const options = { delay:150,duration:850,fill:'both',easing:'ease-in-out' }
  run(strong,[{transform:'none',filter:'none'},{transform:'translateY(8px)',filter:'brightness(.68) saturate(.75)'}],options)
  run(part(card,'shade'),[{opacity:0,transform:'translateY(-30%)'},{opacity:1,transform:'none'}],options)
}
