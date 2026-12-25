"""第28回。固定した12体のうち07・10・12を原寸で比較する。"""
import base64
import json
import sys

from review_quality import ROOT, SETUP, cases
from playwright.sync_api import sync_playwright

BASE = ROOT / "_local/maker77-round28-before.json"
TARGETS = [6, 9, 11]
APPLY = """async ({hair,iris,face,...parts})=>{
  Object.assign(state,initial,parts,{hair:palette.hair[hair],iris:palette.iris[iris]})
  Object.keys(names).forEach((k,j)=>state[k]=presets[face][j])
  await draw()
  return canvas.toDataURL()
}"""


def png(path, data):
    path.write_bytes(base64.b64decode(data.split(",")[1]))


def review(baseline=False, round_number=28):
    base = BASE if round_number == 28 else ROOT / f"_local/maker77-round{round_number}-before.json"
    targets = TARGETS if round_number == 28 else [1, 5, 9, 11]
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.goto((ROOT / "scripts/maker77/index.html").as_uri())
        page.wait_for_selector("body.ready")
        page.evaluate(SETUP)
        reference = page.evaluate("canvas.toDataURL()")
        rows = [page.evaluate(APPLY, row) for row in cases()]
        if baseline:
            if base.exists():
                raise FileExistsError(base)
            base.write_text(json.dumps(dict(reference=reference, rows=rows)), encoding="utf-8")
            return
        old = json.loads(base.read_text(encoding="utf-8"))
        print("same encoded images", [i+1 for i,(a,b) in enumerate(zip(old["rows"],rows)) if a==b])
        result = page.evaluate("""async ([old,rows,targets])=>{
          const c=document.createElement('canvas')
          c.width=960;c.height=460*targets.length
          const g=c.getContext('2d')
          g.fillStyle='#fff1da';g.fillRect(0,0,c.width,c.height)
          g.fillStyle='#3c2019';g.font='bold 24px sans-serif'
          for(const [j,i] of targets.entries()){
            for(const [k,src] of [old[i],rows[i]].entries()){
              const im=new Image();im.src=src;await im.decode()
              g.fillText(String(i+1).padStart(2,'0')+(k?'　変更後':'　変更前'),k*480+20,j*460+32)
              g.drawImage(im,242,0,760,680,k*480,j*460+38,460,412)
            }
          }
          return c.toDataURL()
        }""", [old["rows"], rows, targets])
        png(ROOT / f"_local/maker77-head{round_number}.png", result)
        result = page.evaluate("""async rows=>{
          const c=document.createElement('canvas')
          c.width=1560;c.height=1170
          const g=c.getContext('2d')
          g.fillStyle='#fff1da';g.fillRect(0,0,c.width,c.height)
          g.fillStyle='#46251e';g.font='bold 27px sans-serif'
          for(const [i,src] of rows.entries()){
            const im=new Image();im.src=src;await im.decode()
            const x=i%4*390,y=Math.floor(i/4)*390
            g.drawImage(im,x+9,y+9,372,372)
            g.fillText(String(i+1).padStart(2,'0'),x+14,y+36)
          }
          return c.toDataURL()
        }""", rows)
        png(ROOT / f"_local/maker77-random{round_number}.png", result)
        compare = """async ([a,b])=>{
          const c=document.createElement('canvas');c.width=c.height=1254
          const g=c.getContext('2d')
          const data=[]
          for(const src of [a,b]){
            const im=new Image();im.src=src;await im.decode()
            g.clearRect(0,0,1254,1254);g.drawImage(im,0,0);data.push(g.getImageData(0,0,1254,1254).data)
          }
          let different=0,max=0,significant=0,minX=1254,minY=1254,maxX=0,maxY=0
          for(let i=0;i<data[0].length;i+=4){
            const delta=Math.max(...[0,1,2,3].map(k=>Math.abs(data[0][i+k]-data[1][i+k])))
            if(delta>0)different++; if(delta>4){significant++;const x=(i/4)%1254,y=Math.floor(i/4/1254);minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY)}
            max=Math.max(max,delta)
          }
          return {different,max,significant,bounds:[minX,minY,maxX,maxY]}
        }"""
        print("reference comparison",page.evaluate(compare,[old["reference"],reference]))
        for i in ([1,5,7,8] if round_number == 28 else [0,3,4,7,8,10]):
            print(i+1,page.evaluate(compare,[old["rows"][i],rows[i]]))
        browser.close()


if __name__ == "__main__":
    review("--baseline" in sys.argv, 29 if "--round29" in sys.argv else 28)
