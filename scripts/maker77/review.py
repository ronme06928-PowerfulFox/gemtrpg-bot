"""工房の同じ6人で原画と新しい目を比較する。"""
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
CASES = [
    # 素体、衣装、前髪、後ろ髪、髪色、耳と尾、右手、左手、表情、瞳
    [0, 0, 1, 0, "紅", 0, 5, 0, "通常顔", "翡翠"],
    [1, 2, 0, 0, "銀", 2, 1, 8, "真剣", "青"],
    [0, 5, 2, 1, "栗", 5, 12, 0, "笑顔", "琥珀"],
    [1, 7, 0, 0, "墨", 5, 0, 9, "通常顔", "灰"],
    [0, 3, 1, 2, "藤", 1, 2, 2, "怒り", "紫"],
    [1, 8, 2, 0, "藍", 5, 0, 0, "悲しみ", "翡翠"],
]

REVIEW = """async cases=>{
  const grid=document.createElement('div')
  grid.id='review'
  grid.style='width:1096px;display:grid;grid-template-columns:400px 400px 260px;gap:6px;padding:12px;background:#201d32'
  for(const title of ['小さな光','丸い瞳','丸い瞳　全身']){
    const label=document.createElement('div')
    label.style='text-align:center;font:bold 22px sans-serif;color:#ffe4b2;padding:8px'
    label.textContent=title
    grid.append(label)
  }
  function card(source,full){
    const box=document.createElement('div')
    box.style='overflow:hidden;border-radius:9px;background:#fff1da;height:260px'
    const im=source.cloneNode()
    im.style=full?'width:260px':'width:846px;max-width:none;margin:-209px 0 0 -221px'
    box.append(im)
    grid.append(box)
  }
  for(const [bodyType,outfit,front,back,hair,ears,right,left,face,iris] of cases){
    Object.assign(state,{bodyType,outfit,front,back,hair:palette.hair[hair],ears,tail:ears,
      right,left,sync:true,iris:palette.iris[iris]})
    Object.keys(names).forEach((key,j)=>state[key]=presets[face][j])
    for(const gloss of [2,3]){
      state.gloss=gloss
      await draw()
      const im=new Image()
      im.src=canvas.toDataURL()
      await im.decode()
      card(im,false)
      if(gloss===3)card(im,true)
    }
  }
  document.body.replaceChildren(grid)
  await Promise.all([...grid.querySelectorAll('img')].map(im=>im.decode()))
}"""


def review():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1120, "height": 1740})
        page.goto(Path(__file__).with_name("index.html").as_uri())
        page.wait_for_selector("body.ready")
        page.evaluate(REVIEW, CASES)
        page.locator("#review").screenshot(path=ROOT / "_local" / "maker77-round20.png")
        browser.close()


if __name__ == "__main__":
    review()
