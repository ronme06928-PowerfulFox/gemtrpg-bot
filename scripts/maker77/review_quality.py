"""第27回。変更前の列を保持し、基準の頭と乱数固定の12体を撮影する。"""
import base64
import random
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
HEAD = ROOT / "_local/maker77-head27.png"
PARTY = ROOT / "manuals/planned/maker77/party.png"
SEED = 770027

SETUP = """async()=>{
  Object.assign(state,initial,{bodyType:1,outfit:8,front:4,side:1,back:0,ears:0,tail:5,
    hair:palette.hair.藍,iris:palette.iris.灰,gloss:3,sync:true})
  Object.keys(names).forEach((k,i)=>state[k]=presets.真剣[i])
  await draw()
}"""


def cases():
    # 4組は必ず含め、残る条件を同じ乱数列で決める。
    rng = random.Random(SEED)
    styles = [(1, f, s) for f in [3, 4] for s in [0, 1]] * 2
    styles += [(0, 1, 0), (0, 3, 0), (1, 0, 0), (1, 2, 0)]
    rng.shuffle(styles)
    rows = []
    for body, front, side in styles:
        ears = rng.randrange(6)
        rows.append(dict(bodyType=body, front=front, side=side, ears=ears, tail=ears,
                         back=rng.randrange(5), outfit=rng.randrange(9), sync=True, gloss=3,
                         hair=rng.choice("紅栗金銀墨藤藍桜"), iris=rng.choice("翡翠 琥珀 青 紫 赤 若草 灰".split()),
                         face=rng.choice("真剣 通常顔 笑顔 喜び 照れ 無表情".split())))
    return rows


def uri(path):
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode()


def review(baseline=False):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.goto(Path(__file__).with_name("index.html").as_uri())
        page.wait_for_selector("body.ready")
        page.evaluate(SETUP)
        if baseline and HEAD.exists():
            raise FileExistsError(HEAD)
        print(page.evaluate("""()=>{
          const d=ctx.getImageData(0,0,1254,1254).data
          const profile=(x,y,dx,dy,n)=>{
            const lines=[]
            let start=-1, colors=[]
            for(let j=0;j<n;j++){
              const i=4*((y+dy*j)*1254+x+dx*j)
              if(d[i+3]>180 && d[i]<90 && d[i+1]<60 && d[i+2]<60){
                if(start<0)start=j
                colors.push(Array.from(d.slice(i,i+3)))
              }else if(start>=0){
                lines.push([x+dx*start,y+dy*start,j-start,colors[Math.floor(colors.length/2)]])
                start=-1;colors=[]
              }
            }
            return lines
          }
          return [profile(622,600,0,1,65),profile(595,75,0,1,120),
            profile(275,457,1,0,180),profile(195,864,1,0,245),
            profile(540,380,0,1,78)]
        }"""))
        previous = None if baseline else uri(HEAD)
        result = page.evaluate("""async ([old,party])=>{
          const c=document.createElement('canvas')
          c.width=1600;c.height=458
          const g=c.getContext('2d')
          g.fillStyle='#fff1da';g.fillRect(0,0,1600,458)
          g.imageSmoothingQuality='high'
          const img=new Image()
          if(old){
            img.src=old;await img.decode()
            g.drawImage(img,0,0,400,458,0,0,400,458)
          }
          g.drawImage(canvas,242,0,760,760,old?400:0,52,400,400)
          img.src=party;await img.decode()
          for(const [x,y,w,dx] of [[113,-8,332,800],[1070,-11,364,1200]]){
            g.save();g.beginPath();g.rect(dx,52,400,400);g.clip()
            g.drawImage(img,x,y,w,w,dx,52,400,400)
            g.restore()
          }
          g.fillStyle='#3c2019';g.font='bold 23px sans-serif';g.textAlign='center'
          ;['変更前','変更後','C案　狼の剣士','C案　犬の冒険者'].forEach((t,i)=>g.fillText(t,200+400*i,36))
          return c.toDataURL()
        }""", [previous, uri(PARTY)])
        HEAD.write_bytes(base64.b64decode(result.split(",")[1]))
        if not baseline:
            result = page.evaluate("""async rows=>{
              const c=document.createElement('canvas')
              c.width=1560;c.height=1170
              const g=c.getContext('2d')
              g.fillStyle='#fff1da';g.fillRect(0,0,c.width,c.height)
              g.imageSmoothingQuality='high'
              for(const [i,{hair,iris,face,...parts}] of rows.entries()){
                Object.assign(state,initial,parts,{hair:palette.hair[hair],iris:palette.iris[iris]})
                Object.keys(names).forEach((k,j)=>state[k]=presets[face][j])
                await draw()
                const x=i%4*390,y=Math.floor(i/4)*390
                g.drawImage(canvas,x+9,y+9,372,372)
                g.fillStyle='#46251e';g.font='bold 27px sans-serif'
                g.fillText(String(i+1).padStart(2,'0'),x+14,y+36)
              }
              return c.toDataURL()
            }""", cases())
            (ROOT / "_local/maker77-random27.png").write_bytes(base64.b64decode(result.split(",")[1]))
        browser.close()


if __name__ == "__main__":
    review("--baseline" in sys.argv)
