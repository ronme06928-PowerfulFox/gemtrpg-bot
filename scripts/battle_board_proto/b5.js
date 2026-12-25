import { renderer } from './stage.js'
import { drawExchange } from './exchange_film.mjs'
import { timeline } from './b5_timeline.mjs'

const $ = selector => document.querySelector(selector)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const sample = $('#sample'), play = $('#play'), seek = $('#seek')
const art = BOARD_IMAGES.map(src => Object.assign(new Image(), {src}))
const people = [{id:'a',name:'リュカ'}, {id:'b',name:'遺跡の番兵'}]
const fx = renderer(canvas,art,null,false,true).effects
const stage = {
  homes:[[342,490,210],[858,490,210]],
  draw(s) {
    ctx.save()
    fx.scenery({zoom:.27,focus:1,labels:true,boardInfo:0})
    for (const a of s.actors) {
      ctx.globalAlpha = a.alpha
      fx.ground(a,{window:0,step:0})
      fx.figure(a,s)
    }
    ctx.restore()
  }
}

let t, field, frame, start, request
function draw(f) {
  frame = Math.min(t.end,f)
  drawExchange(ctx,fx,stage,people,field,t,frame,frame)
  seek.value = frame
  $('output').textContent = (frame/60).toFixed(2)+' / '+(t.end/60).toFixed(2)+' 秒'
}
function pause() {
  cancelAnimationFrame(request)
  request = null
  play.textContent = frame === t.end ? 'もう一度' : '再生'
}
function tick(now) {
  draw(Math.max(0,(now-start)*.06))
  if (frame >= t.end) pause()
  else request = requestAnimationFrame(tick)
}
function resume(f) {
  pause()
  draw(f)
  start = performance.now()-f/.06
  play.textContent = '一時停止'
  request = requestAnimationFrame(tick)
}
function select() {
  const {exchange} = B5_CASES[sample.selectedIndex]
  t = timeline(exchange)
  field = {source:'a',target:'b',name:exchange.defender ? '攻撃側' : '一方攻撃',counter:'相手側'}
  seek.max = t.end
  resume(0)
}
Promise.all(art.map(image=>image.decode())).then(()=>{
  sample.onchange = select
  play.onclick = () => request ? pause() : resume(frame===t.end ? 0 : frame)
  $('#reset').onclick = () => resume(0)
  seek.oninput = () => { draw(+seek.value); pause() }
  select()
})
