"""第26回の髪型を同じ顔と衣装で撮影する。"""
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SETUP = """() => {
  Object.assign(state,initial,{bodyType:1,outfit:8,front:3,back:3,ears:5,tail:5,
    hair:palette.hair.藍,iris:palette.iris.灰,gloss:3})
  Object.keys(names).forEach((k,i)=>state[k]=presets.真剣[i])
  return draw()
}"""


def review():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.goto((Path(__file__).parent / "index.html").resolve().as_uri())
        page.wait_for_selector("body.ready")
        page.evaluate(SETUP)
        page.evaluate("""async()=>{
          const c=document.createElement('canvas')
          c.width=1140
          c.height=1160
          c.id='grid'
          c.style.cssText='width:1140px;max-width:none'
          const g=c.getContext('2d')
          g.fillStyle='#fff1da'
          g.fillRect(0,0,c.width,c.height)
          g.fillStyle='#392535'
          g.font='bold 19px sans-serif'
          const rows=['ぱっつん・短め','ぱっつん・外はね','外はね・銀髪・お団子',
            '無造作・短め','無造作・外はね','外はね・狐耳・髪飾り']
          for(const [i,label] of rows.entries()){
            Object.assign(state,{front:i<3?3:4,side:i%3===0?0:1,back:i===2?3:0,
              hair:i===2?palette.hair.銀:palette.hair.藍,ears:i===5?0:5,clip:i===5?1:0,sync:true})
            await draw()
            const x=i%3*380,y=Math.floor(i/3)*580
            g.fillText(label,x+18,y+29)
            g.drawImage(canvas,242,0,760,680,x,y+34,380,340)
            g.drawImage(canvas,0,0,1254,1254,x+195,y+365,202,202)
            for(const size of [95,150])g.drawImage(canvas,x+(size===95?-5:64),y+567-size,size,size)
          }
          document.body.replaceChildren(c)
        }""")
        page.locator("#grid").screenshot(path=ROOT / "_local/maker77-hair26.png")
        browser.close()


if __name__ == "__main__":
    review()
