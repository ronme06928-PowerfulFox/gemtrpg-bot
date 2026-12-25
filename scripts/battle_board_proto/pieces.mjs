import { smooth } from './scene.mjs'

export const critical = (hp,max) => hp > 0 && hp*4 <= max

export function transparentEdge(pixels,w,h) {
  const clear = i => pixels[i*4+3] < 255
  for (let x=0;x<w;x++) if (clear(x) || clear((h-1)*w+x)) return true
  for (let y=1;y<h-1;y++) if (clear(y*w) || clear(y*w+w-1)) return true
  return false
}

export function fallAngle(age) {
  const t = Math.max(0,age/45)
  if (t>=1) return 70
  return 70*(t<.7 ? (t/.7)**2 : 1-.07*Math.sin((t-.7)/.3*Math.PI))
}

export function hpMotion(age,change,heavy,enabled) {
  const t = age/(heavy ? 27 : 18)
  const hit = change<0 && t>=0 && t<1
  const k = hit && enabled ? (1-t)**2 : 0
  return {hit,x:k ? -(heavy?6:3)*Math.cos(6*Math.PI*t)*k : 0,scale:1+(heavy ? .45 : .2)*k}
}

const cache = new WeakMap()
function cutout(img) {
  if (!cache.has(img)) {
    const c = document.createElement('canvas')
    c.width = img.naturalWidth || img.width
    c.height = img.naturalHeight || img.height
    const g = c.getContext('2d')
    g.drawImage(img,0,0)
    cache.set(img,transparentEdge(g.getImageData(0,0,c.width,c.height).data,c.width,c.height))
  }
  return cache.get(img)
}

// 見本の背景合成は画像の種類を判定する前に行う。
function backed(img,crop,shape,ally) {
  const canvas = document.createElement('canvas')
  const w = canvas.width = shape==='square' ? 640 : 422, h = canvas.height = 640
  const g = canvas.getContext('2d')
  const bg = g.createRadialGradient(w*.5,h*.34,4,w*.5,h*.46,h*.66)
  bg.addColorStop(0,ally?'#86c4d7':'#e5af87')
  bg.addColorStop(1,ally?'#183857':'#572f42')
  g.fillStyle = bg
  g.fillRect(0,0,w,h)
  const height = h*.94, width = height*crop[2]/crop[3]
  g.drawImage(img,...crop,(w-width)/2,h-height,width,height)
  return canvas
}

function arch(g,x,y,w,h,r) {
  g.beginPath()
  g.roundRect(x,y,w,h,[w/2,w/2,r,r])
}

export function portrait(p,img,crop,face) {
  const ally = p.side==='ally'
  if (!img?.naturalWidth || p.picture==='none') img = null
  else if (p.picture) img = backed(img,crop,p.picture,ally)
  const canvas = document.createElement('canvas')
  if (p.form) canvas.className = p.form
  const g = canvas.getContext('2d')
  if (img && cutout(img)) {
    const [x,y,w,h] = crop ?? [0,0,img.width,img.height]
    const sh = face ? w*.62 : h
    canvas.height = face ? 120 : 640
    canvas.width = Math.round(canvas.height*w/sh)
    if (ally) g.setTransform(-1,0,0,1,canvas.width,0)
    g.drawImage(img,x,y,w,sh,0,0,canvas.width,canvas.height)
    return canvas
  }
  canvas.classList.add('plate')
  canvas.height = 642
  canvas.width = 528
  g.scale(6,6)
  const gold = g.createLinearGradient(12,0,70,107)
  for (const [at,color] of [[0,'#fff0bd'],[.45,'#a97b2f'],[.7,'#f0d28a'],[1,'#7f581f']]) gold.addColorStop(at,color)
  g.fillStyle = gold
  g.beginPath()
  g.ellipse(44,102,44,5,0,0,Math.PI*2)
  g.fill()
  arch(g,7,0,74,102,6)
  g.fill()
  arch(g,9.5,2.5,69,97,4)
  g.clip()
  if (img) {
    const k = Math.max(69/img.width,97/img.height)
    g.save()
    g.translate(44,51)
    if (ally) g.scale(-1,1)
    g.drawImage(img,-img.width*k/2,-img.height*k/2,img.width*k,img.height*k)
    g.restore()
  } else {
    canvas.classList.add('initial')
    g.fillStyle = ally ? '#182e4c' : '#482733'
    g.fillRect(0,0,88,107)
    g.textAlign = 'center'
    g.font = '36px "Zen Antique","Yu Mincho",serif'
    g.fillStyle = '#ffe3a3'
    g.fillText(Array.from(p.name)[0] || '？',44,62)
  }
  const glow = g.createLinearGradient(0,74,0,100)
  glow.addColorStop(0,'transparent')
  glow.addColorStop(1,ally?'#57d6ff':'#ff7a5c')
  g.fillStyle = glow
  g.fillRect(0,74,88,26)
  return canvas
}

// 解決の時計（60コマ/秒）を使い、同じ命中時刻なら同じ位置・色で描く。
export function remainingHp(c,x,y,value,max,age,delta,heavy) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const {x:dx,scale,hit} = hpMotion(age,delta,heavy,!reduced)
  const red = critical(value,max) || hit
  const colors = red ? ['#ffe9d8','#ff9d73','#a32a18','#ff7a52','#ffd0b0']
    : ['#fffbe2','#ffe08a','#b8741f','#ffd571','#fff0b8']
  c.save()
  c.translate(x+dx,y)
  c.scale(scale,scale)
  c.font = '900 29px Cinzel,Georgia,serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  c.strokeStyle = red ? '#2b0806' : '#2a1606'
  c.lineWidth = 5
  c.strokeText(value,0,0)
  const fill = c.createLinearGradient(0,-15,0,15)
  colors.forEach((col,i)=>fill.addColorStop([.18,.42,.54,.62,.82][i],col))
  c.fillStyle = fill
  c.fillText(value,0,0)
  if (!reduced && delta && age>=0 && age<36) {
    const w = c.measureText(value).width
    const shine = c.createLinearGradient(-w,0,w,0)
    const u = .2+age/60
    shine.addColorStop(u-.12,'#fff0')
    shine.addColorStop(u,'#fff')
    shine.addColorStop(u+.12,'#fff0')
    c.fillStyle = shine
    c.fillText(value,0,0)
    c.translate(w/2,-10)
    const r = Math.sin(age*Math.PI/36)*8
    c.fillStyle = '#fff'
    c.beginPath()
    for (let i=0;i<8;i++) {
      const a = i*Math.PI/4+age*.018, length = i%2 ? r*.18 : r
      c.lineTo(Math.cos(a)*length,Math.sin(a)*length)
    }
    c.fill()
  }
  c.restore()
}
