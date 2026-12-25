"""表情試作の単独ページを Chrome で確認する。"""
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from page import FOLDER, serve


def check_files():
    """素材が原画と1対1で、まとめて5.5MB以内に収まる。コードに画像を埋め込まない。"""
    source = {p.stem for p in Path(__file__).with_name("parts").glob("*.png")}
    built = list((FOLDER / "parts").glob("*.webp"))
    assert source and source == {p.stem for p in built}
    assert sum(p.stat().st_size for p in built) < 5_500_000
    # 色を見分けて塗り替える素材は、見える画素が原画と同じ。
    for name in ("animal", "mage", "outfits", "suits"):
        pair = [np.asarray(Image.open(p).convert("RGBA")) for p in (
            Path(__file__).with_name("parts") / f"{name}.png", FOLDER / f"parts/{name}.webp")]
        seen = pair[0][..., 3] > 0
        assert (pair[0][seen] == pair[1][seen]).all(), name
    script = (FOLDER / "maker.js").read_text(encoding="utf-8")
    assert "base64," not in script
    # 版の印が今のファイルと合う（合わなければ npm run build を実行する）。
    page = (FOLDER / "index.html").read_text(encoding="utf-8")
    for name in ("maker.css", "maker.js"):
        mark = hashlib.sha256((FOLDER / name).read_bytes()).hexdigest()[:12]
        assert f'"{name}?v={mark}"' in page, name
    assert set(re.findall(r"'parts/([\w-]+)\.webp'", script)) == source


def check_embedded(page):
    """アプリの枠の中では、保存の代わりに透過した全身の絵を渡し、渡し終えるまで操作を止める。

    失敗の理由は保存ボタンの隣に出し、ボタンはいつも見える所に置く。"""
    result = page.evaluate("""async () => {
      const given = {format: 'maker77', parts: {...initial, bodyType: 1, outfit: 8}, locks: [true, false, true, false, true, false]}
      const frame = document.createElement('iframe')
      const got = []
      let finish, refuse
      frame.build = given
      frame.onPortrait = (blob, name, build) => { got.push([blob, name, build]); return new Promise((r, no) => { finish = r; refuse = no }) }
      frame.style.cssText = 'width:1100px;height:800px'
      frame.src = location.href
      document.body.append(frame)
      const until = async test => {
        for (let n = 0; !test(); n++) {
          if (n > 300) throw new Error('待っても変わらない: ' + test)
          await new Promise(r => setTimeout(r, 30))
        }
      }
      await until(() => frame.contentDocument?.querySelector('#save:enabled'))
      const doc = frame.contentDocument, save = doc.getElementById('save')
      const label = save.textContent, header = doc.querySelector('header').offsetHeight
      save.click()
      await until(() => got.length)
      const busy = doc.querySelector('main').inert
      refuse(new Error('送れません'))
      await until(() => !doc.querySelector('main').inert)
      const failed = doc.getElementById('saveStatus').textContent
      const box = save.getBoundingClientRect(), shown = box.top >= 0 && box.bottom <= frame.contentWindow.innerHeight
      save.click()
      await until(() => got.length === 2)
      finish()
      await until(() => !doc.querySelector('main').inert)
      const image = await createImageBitmap(got[0][0])
      const probe = new OffscreenCanvas(image.width, image.height).getContext('2d')
      probe.drawImage(image, 0, 0)
      const corner = probe.getImageData(0, 0, 1, 1).data[3]
      frame.remove()
      const same = JSON.stringify(got[1][2]) === JSON.stringify(given)
      return {label, header, busy, failed, shown, same, calls: got.length, type: got[0][0].type, name: got[0][1], width: image.width, corner}
    }""")
    assert result == {"label": "この立ち絵を使う", "header": 0, "busy": True, "failed": "登録に失敗しました：送れません",
                      "shown": True, "same": True, "calls": 2, "type": "image/png",
                      "name": "工房_燕尾服", "width": 1254, "corner": 0}, result

    # 読めない記録でも、理由を出して初期の姿で始める。
    broken = page.evaluate("""async () => {
      const frame = document.createElement('iframe')
      frame.build = {format: 'maker77', parts: {outfit: 99}, locks: []}
      frame.onPortrait = () => {}
      frame.src = location.href
      document.body.append(frame)
      let ready
      for (let n = 0; n < 200 && !ready; n++) {
        await new Promise(r => setTimeout(r, 30))
        ready = frame.contentDocument?.querySelector('#save:enabled')
      }
      const status = frame.contentDocument.getElementById('buildStatus').dataset.result
      frame.remove()
      return [!!ready, status]
    }""")
    assert broken == [True, "error"], broken



def check_finish(page):
    """後ろ髪の線は前髪と同じ色。毛色と衣装の色替えで、境目に元の色が残らない。"""
    problems = page.evaluate("""async () => {
      const out=[],saved={...state}
      for(const name of ['紅','銀','藍']){
        Object.assign(state,initial,{back:1,ears:5,tail:5,hair:palette.hair[name]})
        await draw()
        const d=bc.getImageData(0,0,backLayer.width,backLayer.height).data,line=[]
        // 紫のリボンを除いた暗い画素
        for(let i=0;i<d.length;i+=4)if(d[i+3]>250 && Math.max(d[i],d[i+1],d[i+2])<50 && d[i+2]<=d[i+1])line.push([d[i],d[i+1],d[i+2]])
        const mid=[0,1,2].map(k=>line.map(v=>v[k]).sort((a,b)=>a-b)[line.length>>1])
        if([33,17,10].some((v,k)=>Math.abs(mid[k]-v)>5))out.push('後ろ髪の線の色 '+name+' '+mid)
      }
      Object.assign(state,initial,{fur:palette.hair.銀})
      await draw()
      // 狐の耳。生成りの毛の陰より赤い画素を、残った橙とみなす。
      const f=fc.getImageData(40,55,520,280).data
      let orange=0
      for(let i=0;i<f.length;i+=4)if(f[i+3]>250 && f[i]>150 && f[i]-f[i+2]>70 && f[i+2]<165)orange++
      if(orange>60)out.push('狐の耳に元の橙 '+orange)
      for(const outfit of [0,6,8]){
        const shot=async cloth=>{
          Object.assign(state,initial,{ears:5,tail:5,outfit,cloth})
          await draw()
          return fabricCtx.getImageData(0,0,1254,1254).data
        }
        const was=await shot(''),now=await shot(palette.cloth.山吹)
        const changed=i=>Math.abs(was[i]-now[i])+Math.abs(was[i+1]-now[i+1])+Math.abs(was[i+2]-now[i+2])>60
        let left=0
        for(let y=640;y<1240;y++)for(let x=270;x<980;x++){
          const i=(y*1254+x)*4
          const [r,g,b]=[now[i],now[i+1],now[i+2]]
          if(now[i+3]<250 || .3*r+.55*g+.15*b<45 || b<g+8)continue
          if([-4,4,-5016,5016].some(k=>changed(i+k)))left++
        }
        if(left>60)out.push('衣装の縁に元の色 '+outfit+' '+left)
      }
      Object.assign(state,saved)
      await draw()
      return out
    }""")
    assert not problems, problems


def check_editor(page):
    assert page.locator("#bodyType button").count() == 2
    female = page.evaluate("canvas.toDataURL()")
    page.locator("#bodyType button").last.click()
    page.wait_for_selector("#save:enabled")
    assert page.evaluate("canvas.toDataURL()") != female
    assert page.evaluate("state.bodyType") == 1
    assert page.evaluate("externalHair.every(im=>im.naturalWidth===1024 && im.naturalHeight===1024)")
    # 第27回の顎線は634〜647。顎の肌と輪郭の両方を確認する。
    assert page.evaluate("""async () => {
      const saved = {...state}
      Object.assign(state,{ears:5,tail:5,front:0})
      await draw()
      const data=ctx.getImageData(0,0,1254,660).data
      const alpha=data.findIndex((v,i)=>i%4===3 && v>128)
      const top=Math.floor(alpha/(1254*4))
      const green=y=>data[(1254*y+622)*4+1]
      state=saved
      await draw()
      return top>=115 && top<=130 && green(315)>170 && green(385)>175 && green(625)>175 && green(638)<75
    }""")
    assert page.evaluate("""async () => {
      const saved = {...state}
      const distinct = new Set()
      for (let i=0; i<wardrobe.length; i++) {
        state.outfit=i
        await draw()
        const feet=ctx.getImageData(300,1230,650,20).data
        if (!feet.some((v,j)=>j%4===3 && v>200))return false
        distinct.add(canvas.toDataURL())
      }
      state=saved
      await draw()
      return distinct.size===wardrobe.length
    }""")
    assert page.locator("#locks input:checked").count() == 2
    page.locator("#sync").check()
    page.locator("#hair input").fill("#984a62")
    page.locator("#lockHair").uncheck()
    page.locator("#lockAnimal").check()
    page.locator("#lockRight").check()
    page.locator("#right button").nth(2).click()
    page.locator("#spacing").fill("7")
    page.wait_for_selector("#save:enabled")
    page.locator("#front button").nth(4).click()
    page.locator("#side button").last.click()
    page.wait_for_selector("#save:enabled")
    original = page.evaluate("({...state})")
    image = page.evaluate("canvas.toDataURL()")
    with page.expect_download() as download:
        page.locator("#exportBuild").click()
    file = download.value.path()
    page.locator("#reroll").click()
    changed = page.evaluate("({...state})")
    for key in "bodyType eyes mouth cheek brow iris hair ears tail fur sync spacing right".split():
        assert changed[key] == original[key]
    assert changed["outfit"] != original["outfit"]
    page.locator("#undoRoll").click()
    assert page.evaluate("state") == original
    page.locator("#reset").click()
    assert page.evaluate("state.bodyType") == 0
    page.locator("#buildFile").set_input_files(file)
    page.wait_for_selector("#buildStatus[data-result=ok]")
    page.wait_for_selector("#save:enabled")
    assert page.evaluate("state") == original
    assert page.evaluate("canvas.toDataURL()") == image
    assert page.locator("#lockAnimal").is_checked()
    assert not page.locator("#lockHair").is_checked()
    bad = json.loads(file.read_text(encoding="utf-8"))
    assert bad["parts"]["side"] == 1
    assert not page.evaluate("data=>{data.parts.side=2;return validBuild(data)}", bad)
    bad["parts"]["outfit"] = 99
    page.locator("#buildFile").set_input_files({
        "name": "bad.json", "mimeType": "application/json", "buffer": json.dumps(bad).encode()
    })
    page.wait_for_selector("#buildStatus[data-result=error]")
    assert page.evaluate("state") == original
    for lock in page.locator("#locks input").all():
        lock.check()
    assert page.locator("#reroll").is_disabled()
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_shadow_layers(page):
    from review_quality import SETUP

    page.evaluate(SETUP)
    page.evaluate("""async()=>{
      for(const front of [0,1,2,3,4,5,6]){
        state.front=front
        await draw()
        const data=()=>ctx.getImageData(0,0,1254,1254).data
        ctx.clearRect(0,0,1254,1254)
        paintFace()
        const face=data()
        ctx.clearRect(0,0,1254,1254)
        paintShadow()
        const shadow=data()
        let count=0
        for(let i=0;i<shadow.length;i+=4){
          if(!shadow[i+3])continue
          count++
          if(!face[i+3] || face[i+1]<100)throw Error('肌以外に影')
        }
        if(count<100)throw Error('影がない')
        ctx.clearRect(0,0,1254,1254)
        drawFringe(ctx)
        const hair=data()
        let skin=0
        for(let i=0;i<hair.length;i+=4){
          if(hair[i+3]>180 && hair[i+1]>85 && hair[i]-hair[i+1]<87 && hair[i]-hair[i+2]>20 && hair[i]>160)skin++
        }
        if(skin>50)throw Error('前髪に肌色が残る '+skin)
        if(front!==4){
          const expected=document.createElement('canvas');expected.width=expected.height=1254
          const g=expected.getContext('2d');g.drawImage(canvas,0,10)
          g.globalCompositeOperation='destination-in';g.drawImage(foreheadSkin,0,0)
          const mask=g.getImageData(0,0,1254,1254).data
          for(let i=3;i<mask.length;i+=4){
            if(Math.abs(mask[i]-shadow[i])>2)throw Error('額の影の位置 '+front)
          }
        }
      }
      await draw()
    }""")
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_reference(page):
    from review_quality import SETUP, cases

    assert len(cases()) == 12 and cases() == cases()
    page.evaluate(SETUP)
    page.evaluate("""()=>{
      const data=ctx.getImageData(0,0,1254,1254).data
      function ink(x,y){
        const i=(1254*y+x)*4
        return data[i+3]>200 && data[i]<95 && data[i+1]<60 && data[i+2]<60
      }
      ctx.clearRect(0,0,1254,1254)
      paintFace()
      const jaw=ctx.getImageData(622,600,1,65).data
      let width=0
      for(let i=0;i<jaw.length;i+=4)if(jaw[i+3]>200 && jaw[i]<100)width++
      if(width<11 || width>19)throw Error('顎線の幅 '+width)
      for(const [x,y,dx,dy] of [[622,640,0,1],[595,133,0,1],[314,457,1,0],[334,864,1,0]]){
        const i=(1254*y+x)*4
        if(!ink(x,y) || Math.abs(data[i]-33)>6 || Math.abs(data[i+1]-17)>6 || Math.abs(data[i+2]-10)>6)
          throw Error('外周の色 '+x+' '+y)
        let span=1
        for(const sign of [-1,1]){
          for(let j=1;j<=20 && ink(x+dx*j*sign,y+dy*j*sign);j++)span++
        }
        if(span<12 || span>18)throw Error('外周の幅 '+x+' '+y+' '+span)
      }
      if(!Array.from({length:60},(_,j)=>ink(622,410+j)).some(Boolean))
        throw Error('前髪が目元に届かない')
    }""")
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_sides(page):
    from review_hair import SETUP

    assert page.locator("#side").is_hidden()
    page.evaluate(SETUP)
    assert page.locator("#side button").count() == 2
    for front in [3, 4]:
        page.locator("#front button").nth(front).click()
        outputs = []
        for index in [0, 1, 0]:
            page.locator("#side button").nth(index).click()
            page.wait_for_selector("#save:enabled")
            assert page.evaluate("state.front") == front
            outputs.append(page.evaluate("canvas.toDataURL()"))
        assert outputs[0] != outputs[1] and outputs[0] == outputs[2]
    page.locator("#side button").last.click()
    page.locator("#front button").first.click()
    assert page.locator("#side").is_hidden()
    page.locator("#front button").nth(3).click()
    assert page.locator("#side .on").inner_text() == "外はね"
    page.locator("#reroll").click()
    assert page.evaluate("[state.front,state.side]") == [3, 1]
    page.locator("#undoRoll").click()
    page.locator("#lockHair").uncheck()
    page.evaluate("""()=>{
      const random=Math.random
      try{
        Math.random=()=>0
        $('reroll').click()
      }finally{Math.random=random}
    }""")
    assert page.evaluate("state.side") == 0
    page.locator("#undoRoll").click()
    assert page.evaluate("state.side") == 1
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_male_hair(page):
    from review_hair import SETUP

    page.evaluate(SETUP)
    page.evaluate("""async()=>{
      const hair=state.hair
      const face=()=>{
        ctx.clearRect(0,0,1254,1254)
        paintFace()
        const alpha=(x,y)=>ctx.getImageData(x,y,1,1).data[3]
        for(const [x,y] of [[622,235],[410,525],[834,525],[622,618]]){
          if(alpha(x,y)<250)throw Error('頭頂・耳・顎に欠け '+x+' '+y+' '+alpha(x,y))
        }
        for(const [x,y] of [[622,99],[622,662],[340,520],[900,520]]){
          if(alpha(x,y))throw Error('顔の外側に描画 '+x+' '+y)
        }
        return canvas.toDataURL()
      }
      const base=face()
      state.hair=palette.hair.銀
      await draw()
      if(face()!==base)throw Error('素体に髪色が残っている')
      state.hair=hair
      await draw()
      // 前髪の先がこめかみに重なるので、横髪の層全体を比較する。
      const side=()=>{
        ctx.clearRect(0,0,1254,1254)
        paintSides()
        return canvas.toDataURL()
      }
      const short=side()
      state.front=4
      await draw()
      if(side()!==short)throw Error('短い横髪が前髪と連動している')
      state.front=3
      await draw()
    }""")
    assert page.evaluate("""async()=>{
      const sample=(x,y,w,h)=>Array.from(ctx.getImageData(x,y,w,h).data).join()
      const anchors=()=>[sample(504,475,60,45),sample(680,475,60,45),
        sample(588,620,70,40),sample(560,678,120,30)].join()
      const reference=anchors(), before=canvas.toDataURL()
      const clear=ctx.getImageData(534,79,14,30).data.every(v=>v===0)
      for(const front of [4,3]){
        state.front=front
        await draw()
        if(anchors()!==reference)throw Error('目・顎・襟の画素が変化 '+front)
      }
      if(before!==canvas.toDataURL())throw Error('髪を戻した後の画像が不一致')
      return clear
    }"""), "頭頂に元の毛先が残っている"
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_external_hair(page):
    from review_quality import SETUP

    page.evaluate(SETUP)
    page.evaluate("""async()=>{
      state.ears=state.tail=5
      for(const front of [0,1,2,5,6]){
        Object.assign(state,{front,side:0})
        await draw()
        const before=canvas.toDataURL()
        state.side=1
        await draw()
        if(canvas.toDataURL()!==before || canChooseSides())throw Error('一体の横髪 '+front)
        const clear=()=>ctx.clearRect(0,0,1254,1254)
        clear();paintHead();const actual=canvas.toDataURL()
        clear();paintFace();paintShadow()
        if(canvas.toDataURL()!==actual)throw Error('旧頭髪の重複 '+front)
        clear();drawFringe(ctx);const actualHair=canvas.toDataURL()
        clear();ctx.drawImage(externalParts,242,0,760,760)
        if(canvas.toDataURL()!==actualHair)throw Error('髪の配置 '+front)
      }
      Object.assign(state,{front:0,side:0})
      await draw()
      for(const x of [410,834]){
        const [r,g,b,a]=ctx.getImageData(x,525,1,1).data
        if(a<250 || r<230 || g<175 || b<150)throw Error('額出しの耳 '+x)
      }
      Object.assign(state,{front:3,hair:palette.hair.桜})
      await draw()
      ctx.clearRect(0,0,1254,1254);drawFringe(ctx)
      for(const x of [430,510,622,810]){
        let span=0,max=0
        for(let y=385;y<420;y++){
          const [r,g,b,a]=ctx.getImageData(x,y,1,1).data
          span=a>180 && r<90 && g<60 && b<60?span+1:0
          max=Math.max(max,span)
        }
        if(max<12)throw Error('ぱっつんの横線 '+x+' '+max)
      }
    }""")
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_ears(page):
    # 垂れ耳と兎耳は前髪の手前、立ち耳は後ろ。お団子は獣耳があるときだけ動く。
    result = page.evaluate("""async () => {
      const saved={...state}
      const layer=document.createElement('canvas')
      layer.width=layer.height=1254
      const g=layer.getContext('2d',{willReadFrequently:true})
      const original=ctx.drawImage
      const visible=[], ties=[]
      let calls=[]
      ctx.drawImage=function(...args){
        if(args[0]===backLayer)calls.push(args.slice(5))
        return original.apply(this,args)
      }
      try{
        for(const bodyType of [0,1])for(let ears=0;ears<6;ears++){
          for(let front=0;front<7;front++){
            Object.assign(state,initial,{bodyType,ears,front,tail:5,back:0,cheek:0})
            await draw()
            if(ears===5)continue
            g.clearRect(0,0,1254,1254)
            g.drawImage(furLayer,...earFrames[ears])
            const a=g.getImageData(0,0,1254,700).data
            const b=ctx.getImageData(0,0,1254,700).data
            let total=0,same=0
            for(let i=0;i<a.length;i+=4){
              if(a[i+3]<250)continue // 素材の内側は250〜254で、完全な不透明ではない
              total++
              if([0,1,2].every(k=>Math.abs(a[i+k]-b[i+k])<=20))same++ // 縮小処理の差は最大15
            }
            visible.push({ears,share:same/total})
          }
          for(const back of [3,4]){
            Object.assign(state,{back,front:4})
            calls=[]
            await draw()
            ties.push({ears,back,at:calls.filter(c=>c[2]===217).map(c=>c.slice(0,2))})
          }
        }
        // 髪飾りは兎耳よりさらに手前。
        Object.assign(state,initial,{bodyType:1,ears:3,clip:1,front:4,tail:5})
        const order=[]
        ctx.drawImage=function(...args){
          if(args[0]===furLayer)order.push('耳')
          if(args[0]===clips)order.push('飾り')
          return original.apply(this,args)
        }
        await draw()
        return {visible,ties,order}
      }finally{
        ctx.drawImage=original
        state=saved
        await draw()
      }
    }""")
    for row in result["visible"]:
        assert (row["share"] > .999) == (row["ears"] in (3, 4)), row
    for row in result["ties"]:
        place = [188, 484] if row["back"] == 4 else [125, 91] if row["ears"] == 5 else [225, 341]
        assert row["at"] == [place, place], row
    assert result["order"] == ["耳", "飾り"], result["order"]


def check_male_eyes(page):
    # 男性は丸い瞳に固定し、まつ毛の跳ねと下まつ毛をなくす。女性の素材は変えない。
    result = page.evaluate("""async () => {
      const saved={...state}, original=ctx.drawImage
      const looks={0:new Set(),1:new Set()}, hidden=[], alpha={}, sizes={}
      const femaleEyes=async()=>{
        Object.assign(state,initial,{gloss:3})
        await draw()
        return eyesCanvas.toDataURL()
      }
      const before=await femaleEyes()
      const top=sheet.height, smile=top+roundEyes.height
      // 跳ねと下まつ毛の先。左右対称の位置も調べる。
      const spikes=[
        [120,157],[100,205],[190,316],[212,330],[110,497],[210,678],
        [102,891],[207,1030],[120,1242],[100,1290],[197,1421],[220,1435]
      ].map(([x,y])=>[x,y+top]).concat([[184,937],[88,smile+115],[72,smile+159]])
      try{
        for(const bodyType of [0,1]){
          for(let gloss=0;gloss<4;gloss++){
            Object.assign(state,initial,{bodyType,gloss})
            await draw()
            looks[bodyType].add(canvas.toDataURL())
          }
          hidden.push($('glossPicker').hidden)
          alpha[bodyType]=spikes.flatMap(([x,y])=>[x,1023-x].map(px=>ec.getImageData(px,y,1,1).data[3]))
          sizes[bodyType]=[]
          ctx.drawImage=function(...args){
            if(args[0]===eyesCanvas)sizes[bodyType].push(args[8]/args[7])
            return original.apply(this,args)
          }
          for(let eyes=0;eyes<names.eyes.length;eyes++){
            state.eyes=eyes
            await draw()
          }
          ctx.drawImage=original
        }
        const kept=await femaleEyes()===before
        return {kept,looks:[looks[0].size,looks[1].size],hidden,alpha,sizes}
      }finally{
        ctx.drawImage=original
        state=saved
        await draw()
      }
    }""")
    assert result["looks"] == [4, 1], result["looks"]
    assert result["hidden"] == [False, True]
    assert result["kept"]
    assert min(result["alpha"]["0"]) > 200, result["alpha"]["0"]
    assert max(result["alpha"]["1"]) == 0, result["alpha"]["1"]
    shut = {4, 5, 9}  # 笑いの左右と、片目閉じの閉じた側
    for i, (female, male) in enumerate(zip(result["sizes"]["0"], result["sizes"]["1"], strict=True)):
        assert abs(male / female - (1 if i in shut else .9)) < .001, (i, female, male)


def check_female(page):
    problems = page.evaluate("""async()=>{
      const problems=[]
      const data=()=>ctx.getImageData(0,0,1254,1254).data
      const show=async parts=>{
        Object.assign(state,initial,{ears:5,tail:5,outfit:8,gloss:3,hair:palette.hair.藍},parts)
        await draw()
      }
      if(externalHair.length!==5 || typeof hasBob!=='function')return ['ボブの素材がない']
      // ボブ以外は男性と同じ頭を使う。眉より上の画素で比べる。
      for(let front=0;front<7;front++)for(const side of [0,1]){
        const tops=[]
        for(const bodyType of [0,1]){
          await show({bodyType,front,side,back:1})
          tops.push(ctx.getImageData(0,0,1254,390).data)
        }
        if(tops[0].some((v,i)=>v!==tops[1][i]))problems.push('頭が男性と違う '+front+' '+side)
      }
      for(let front=0;front<7;front++){
        await show({bodyType:0,front,back:0})
        if(!$('sidePicker').hidden || !$('sideHint').hidden)problems.push('ボブで横髪の欄が出る '+front)
        const d=data(),at=(x,y)=>Array.from(d.slice((y*1254+x)*4,(y*1254+x)*4+4))
        for(const x of [372,872]){
          const [r,g,b,a]=at(x,560)
          if(a<250 || r>b)problems.push('ボブの横髪がない '+front+' '+x)
        }
        let jaw=0
        for(let y=600;y<665;y++){const [r,g,b,a]=at(622,y);if(a>200 && r<60 && b<40)jaw++}
        if(jaw<11 || jaw>19)problems.push('顎線の幅 '+front+' '+jaw)
        ctx.clearRect(0,0,1254,1254);paintHead();drawFringe(ctx)
        const all=data()
        ctx.clearRect(0,0,1254,1254);paintFace();drawFringe(ctx)
        const bare=data()
        let peek=0
        if(front<3 || front===4)for(let i=3;i<345*1254*4;i+=4)if(Math.abs(all[i]-bare[i])>8)peek++
        if(peek)problems.push('前髪の外へ線がのぞく '+front+' '+peek)
      }
      // 流し前髪と真ん中分けは横髪まで一体。どの後ろ髪でも同じ絵で、斜め流しは後ろ髪で変わらない。
      for(const front of [2,5,6]){
        const looks=new Set()
        for(let back=0;back<5;back++){
          await show({bodyType:0,front,back})
          ctx.clearRect(0,0,1254,1254);drawFringe(ctx)
          looks.add(canvas.toDataURL())
          const [r,g,b,a]=ctx.getImageData(410,525,1,1).data
          if(front>4 && (a<250 || r>b))problems.push('一体の横髪がない '+front+' '+back)
          if(front===6 && ctx.getImageData(622,370,1,1).data[3])problems.push('額の中央が隠れる')
        }
        if(looks.size!==1)problems.push('後ろ髪で前髪が変わる '+front)
      }
      await show({bodyType:0,front:4,back:1})
      if($('sidePicker').hidden)problems.push('女性の横髪を選べない')
      await show({bodyType:1,front:4,back:0})
      if($('sidePicker').hidden)problems.push('男性の横髪を選べない')
      // 魔術師の衣装に元の頭を残さない。
      await show({bodyType:0,outfit:0})
      ctx.clearRect(0,0,1254,1254);paintCostume()
      const robe=data()
      for(let i=3;i<620*1254*4;i+=4)if(robe[i]){problems.push('衣装に元の頭が残る');break}
      let red=0
      for(let i=620*1254*4;i<680*1254*4;i+=4)
        if(robe[i+3] && robe[i]>110 && robe[i]-robe[i+2]>60 && robe[i+1]<40)red++
      if(red)problems.push('襟元に元の髪が残る '+red)
      return problems
    }""")
    assert not problems, problems
    page.locator("#reset").click()
    page.wait_for_selector("#save:enabled")


def check_lines(page):
    # 色替えの境目に元の色が残らず、兎耳の根元とぱっつんの毛先の線がつながっていること。
    result = page.evaluate("""async () => {
      const saved={...state}
      try{
        Object.assign(state,initial,{bodyType:1,front:3,ears:3,sync:true,hair:palette.hair.藍})
        await draw()
        const w=furLayer.width,d=fc.getImageData(0,0,w,furLayer.height).data
        const at=(x,y)=>[...d.slice((y*w+x)*4,(y*w+x)*4+4)]
        // 藍色の兎耳で、桃色の範囲の外に残った暖色。
        const inner=new Path2D('M133 975 C100 975 102 1050 112 1090 L176 1184 L202 1178 C206 1080 170 975 133 975Z M367 1012 C330 1050 318 1120 326 1180 L352 1184 L410 1086 L385 1040Z')
        let specks=0
        for(let y=937;y<1212;y++)for(let x=65;x<530;x++){
          const [r,,b,a]=at(x,y)
          if(a>200&&r>110&&r>b+20&&!fc.isPointInPath(inner,x,y))specks++
        }
        // 犬の淡い毛と藍色の毛が、中間色なしで隣り合う所。素材の時点でくっきり分かれている組は除く。
        const source=document.createElement('canvas')
        source.width=w;source.height=furLayer.height
        const sg=source.getContext('2d',{willReadFrequently:true})
        sg.drawImage(animal,0,0)
        const raw=sg.getImageData(0,0,w,source.height).data
        const sharp=(x,y)=>Math.abs(raw[(y*w+x)*4+1]-raw[(y*w+x+1)*4+1])>=45
        let jagged=0
        const pale=p=>p[3]>240&&p[0]>215&&p[0]>p[2]+60, blue=p=>p[3]>240&&p[0]<75&&p[2]>125
        for(let y=1265;y<1515;y++)for(let x=18;x<552;x++){
          const p=at(x,y),q=at(x+1,y)
          if((pale(p)&&blue(q)||blue(p)&&pale(q))&&!sharp(x,y))jagged++
        }
        const root=[at(189,1184),at(337,1184)]
        // ぱっつんの各毛束の下端の行と、その上の線の太さ。
        const [bx,by,bw,bh]=bluntFrame
        const s=shortOriginal.getContext('2d',{willReadFrequently:true}).getImageData(bx,by,bw,bh).data
        const locks=[[60,115],[150,240],[272,300],[330,470],[500,545],[580,665],[698,750]]
        const steps=[],widths=[]
        for(const [from,to] of locks){
          let last=null
          for(let x=from;x<to;x++){
            let end=bh-1
            while(s[(end*bw+x)*4+3]<128)end--
            if(last!==null)steps.push(Math.abs(end-last))
            last=end
            let n=0
            while(s[((end-n)*bw+x)*4]<70)n++
            widths.push(n)
          }
        }
        return {specks,jagged,root,step:Math.max(...steps),widths:widths.sort((a,b)=>a-b)}
      }finally{
        state=saved
        await draw()
      }
    }""")
    assert result["specks"] == 0, result
    assert result["jagged"] == 0, result
    assert all(r < 60 and a > 240 for r, _, _, a in result["root"]), result
    assert result["step"] <= 1, result
    # 毛束の縦線につながる列は太く数えるので、最小と中央値を見る。
    widths = result["widths"]
    assert widths[0] >= 18 and widths[len(widths) // 2] <= 22, widths


def check():
    check_files()
    with serve() as url, sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1200, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_selector("body.ready", timeout=5000)
        check_shadow_layers(page)
        check_reference(page)
        check_sides(page)
        check_male_hair(page)
        check_external_hair(page)
        check_ears(page)
        check_male_eyes(page)
        check_lines(page)
        check_female(page)
        check_editor(page)
        check_embedded(page)
        check_finish(page)
        assert page.locator("#eyes button").count() >= 12
        assert page.locator("#gloss .on").count() == 1
        assert page.locator("#gloss .on").inner_text() == "原画"

        def iris_samples():
            return page.evaluate("""() => [0, 1].map(side => {
              const pixel = (x, y) => Array.from(ec.getImageData(
                x, sheet.height + y, 1, 1).data).slice(0, 3)
              return [pixel(side ? 651 : 288, 204), pixel(side ? 692 : 334, 248),
                pixel(side ? 672 : 300, 310), pixel(side ? 752 : 395, side ? 252 : 258),
                pixel(side ? 720 : 359, 310)]
            })""")

        original_eyes = iris_samples()
        assert page.locator("#gloss button").count() == 4
        page.locator("#gloss button").nth(1).click()
        page.wait_for_selector("#save:enabled")
        for before, after in zip(original_eyes, iris_samples()):
            assert before[:3] == after[:3]
            assert before[3][0] > after[3][0] and before[4][0] > after[4][0]
        page.locator("#iris input").fill("#ce3655")
        page.wait_for_selector("#save:enabled")
        for before, after in zip(original_eyes, iris_samples()):
            assert before[0] == after[0] and before[2] != after[2]
        page.locator("#presets").get_by_text("笑顔", exact=True).click()
        assert page.locator("#gloss .on").inner_text() == "光沢控えめ"
        page.locator("#reset").click()
        page.wait_for_selector("#save:enabled")
        assert iris_samples() == original_eyes
        page.locator("#gloss button").nth(2).click()
        page.wait_for_selector("#save:enabled")
        previous_eye = page.evaluate("canvas.toDataURL()")
        page.locator("#gloss button").last.click()
        page.wait_for_selector("#save:enabled")
        # 左右とも瞳孔の下に虹彩の色が見える。
        assert page.evaluate("""() => [295,729].every(x=>{
          const green=y=>ec.getImageData(x,sheet.height+y,1,1).data[1]
          return green(282)>green(238)+60
        })""")
        new_eye = page.evaluate("canvas.toDataURL()")
        assert new_eye != previous_eye
        page.locator("#iris input").fill("#4255ae")
        page.wait_for_selector("#save:enabled")
        assert new_eye != page.evaluate("canvas.toDataURL()")
        for eye in page.locator("#eyes button").all():
            eye.click()
            page.wait_for_selector("#save:enabled")
            assert page.locator("#gloss .on").inner_text() == "丸い瞳"
        page.locator("#presets").get_by_text("笑顔", exact=True).click()
        page.wait_for_selector("#save:enabled")
        assert page.evaluate("typeof smileEyes !== 'undefined' && smileEyes.naturalWidth > 0")
        assert page.locator("#eyes .on").inner_text() == "通常"
        page.locator("#presets").get_by_text("含み笑い", exact=True).click()
        page.wait_for_selector("#save:enabled")
        assert page.locator("#eyes .on").inner_text() == "笑み目"
        def eye_colors():
            return page.evaluate("""() => [510,734].map(x => {
              const pixels = ctx.getImageData(x-50,470,100,60).data
              let blue = 0
              for(let i=0;i<pixels.length;i+=4)blue+=pixels[i+2]-pixels[i]
              return blue
            })""")

        smile = eye_colors()
        page.locator("#iris input").fill("#ce3655")
        page.wait_for_selector("#save:enabled")
        for before, after in zip(smile, eye_colors()):
            assert before > after + 30000
        page.locator("#presets").get_by_text("喜び", exact=True).click()
        assert page.locator("#eyes .on").inner_text() == "笑い"
        page.locator("#reset").click()
        page.wait_for_selector("#save:enabled")
        assert new_eye != page.evaluate("canvas.toDataURL()")
        assert page.evaluate("mouthSheet.naturalWidth > 0")
        mouths = page.locator("#mouth button").all()
        assert len(mouths) >= 11
        samples = set()
        for mouth in mouths:
            mouth.click()
            page.wait_for_selector("#save:enabled")
            samples.add(page.evaluate("canvas.toDataURL()"))
        assert len(samples) == len(mouths)
        page.locator("#reset").click()
        for label, eyes, mouth, brow, cheek in [
            ("怒り", "つり目", "への字", "強気", "なし"),
            ("悲しみ", "たれ目", "への字", "困り", "なし"),
            ("笑顔", "通常", "開き笑い", "自然", "薄紅"),
            ("含み笑い", "笑み目", "開き笑い", "自然", "薄紅"),
        ]:
            page.locator("#presets").get_by_text(label, exact=True).click()
            assert page.locator("#eyes .on").inner_text() == eyes
            assert page.locator("#mouth .on").inner_text() == mouth
            assert page.locator("#brow .on").inner_text() == brow
            assert page.locator("#cheek .on").inner_text() == cheek
        page.locator("#reset").click()
        assert page.locator('input[type="range"]').count() == 4
        for key in ("eyeHeight", "mouthHeight"):
            page.wait_for_selector("#save:enabled")
            original = page.evaluate("canvas.toDataURL()")
            page.locator("#" + key).fill("6")
            page.wait_for_selector("#save:enabled")
            assert page.evaluate("canvas.toDataURL()") != original
        samples = set()
        for front in page.locator("#front button").all():
            front.click()
            for back in page.locator("#back button").all():
                back.click()
                page.wait_for_selector("#save:enabled")
                samples.add(page.evaluate("canvas.toDataURL()"))
        assert len(samples) == 35
        page.locator("#front").get_by_text("斜め流し", exact=True).click()
        page.locator("#back").get_by_text("ツインテール", exact=True).click()
        clothes = page.locator("#outfit button")
        assert clothes.count() == 9
        outfits = set()
        for button in clothes.all():
            button.click()
            page.wait_for_selector("#save:enabled")
            outfits.add(page.evaluate("canvas.toDataURL()"))
            assert page.locator("#front .on").inner_text() == "斜め流し"
            assert page.locator("#back .on").inner_text() == "ツインテール"
            assert page.evaluate("""() => {
              const pixels = ctx.getImageData(300,1230,650,20).data
              return pixels.some((v,i) => i%4===3 && v>200)
            }""")
        assert len(outfits) == 9
        def rendered():
            page.wait_for_selector("#save:enabled")
            return page.evaluate("canvas.toDataURL()")

        assert page.locator("#clip button").count() == 4
        for item in clothes.all():
            item.click()
            before = rendered()
            page.locator("#cloth input").fill("#108bac")
            assert rendered() != before
            page.locator("#original").click()
            assert rendered() == before
            page.locator("#gem button").last.click()
            assert rendered() != before
            page.locator("#gem button").first.click()
            assert rendered() == before
        page.locator("#clip button").last.click()
        assert rendered() != before
        page.get_by_text("街着", exact=True).click()
        assert page.locator("#right button").count() == 17
        assert page.locator("#left button").count() == 17
        empty = rendered()
        page.locator("#right").get_by_text("花束", exact=True).click()
        single = rendered()
        assert empty != single
        page.locator("#left").get_by_text("鞄", exact=True).click()
        assert rendered() != single
        page.locator("#swapHands").click()
        assert page.locator("#right .on").inner_text() == "鞄"
        assert page.locator("#left .on").inner_text() == "花束"
        page.locator("#swapHands").click()
        page.get_by_text("礼服", exact=True).click()
        assert page.locator("#right .on").inner_text() == "花束"
        assert page.locator("#left .on").inner_text() == "鞄"
        page.get_by_text("街着", exact=True).click()
        page.locator("#emptyHands").click()
        assert rendered() == empty
        # 余白を追加したキャンバスに全組を描き、保存範囲の外への描画を検出する。
        assert page.evaluate("""() => {
          const saved = {...state}
          canvas.width = canvas.height = 1654
          ctx.translate(200,200)
          for (const bodyType of [0,1]) for (let outfit=0; outfit<wardrobe.length; outfit++) {
            for (let i=1; i<items.length; i++) {
              Object.assign(state,{bodyType,outfit,right:i,left:i})
              paintItem('right')
              paintItem('left')
            }
          }
          ctx.clearRect(0,0,1254,1254)
          const overflow = ctx.getImageData(0,0,1654,1654).data.some(v=>v!==0)
          canvas.width = canvas.height = 1254
          state = saved
          draw()
          return !overflow
        }""")
        assert page.locator("#clip .on").inner_text() == "リボン"
        assert page.locator("#ears button").count() == 6
        assert page.locator("#tail button").count() == 6
        page.locator("#ears button").last.click()
        page.locator("#tail button").last.click()
        page.wait_for_selector("#save:enabled")
        assert page.evaluate("ctx.getImageData(365,55,1,1).data[3] === 0")
        page.locator("#ears button").nth(1).click()
        assert page.locator("#tail .on").inner_text() == "なし"
        page.locator("#fur input").fill("#905aaa")
        page.locator("#sync").check()
        page.locator("#hair input").fill("#3f6581")
        assert page.locator("#fur input").input_value() == "#3f6581"
        page.locator("#sync").uncheck()
        assert page.locator("#fur input").input_value() == "#905aaa"
        for key, value in [("spacing", "-8"), ("size", "110")]:
            page.locator("#" + key).fill(value)
            page.wait_for_selector("#save:enabled")
        for button in page.locator("#presets button").all():
            button.click()
            page.wait_for_selector("#save:enabled")
            assert page.locator("#presets .on").count() == 1
        page.get_by_text("喜び", exact=True).click()
        assert page.locator("#spacing").input_value() == "-8"
        assert page.locator("#eyeHeight").input_value() == "6"
        assert page.locator("#mouthHeight").input_value() == "6"
        assert page.locator("#size").input_value() == "110"
        assert page.locator("#eyes .on").inner_text() == "笑い"
        page.get_by_text("半目", exact=True).click()
        assert page.locator("#mouth .on").inner_text() == "開き笑い"
        assert page.locator("#presets .on").count() == 0
        page.get_by_title("銀").click()
        assert page.locator("#front .on").inner_text() == "斜め流し"
        assert page.locator("#back .on").inner_text() == "ツインテール"
        page.get_by_text("顔を拡大").click()
        assert page.locator(".zoom").count()
        page.wait_for_selector("#save:enabled")
        assert page.evaluate("""() => {
          const c = document.querySelector("canvas").getContext("2d")
          return c.getImageData(0,0,1,1).data[3] === 0 &&
            c.getImageData(550,1220,1,1).data[3] > 200
        }""")
        with page.expect_download() as download:
            page.locator("#save").click()
        assert download.value.path().stat().st_size > 100000
        page.locator("#reset").click()
        assert page.locator("#outfit .on").inner_text() == "魔術師"
        assert page.locator("#spacing").input_value() == "0"
        assert page.locator("#eyeHeight").input_value() == "0"
        assert page.locator("#mouthHeight").input_value() == "0"
        assert page.locator("#size").input_value() == "100"
        assert page.locator("#eyes .on").inner_text() == "通常"
        page.set_viewport_size({"width": 375, "height": 760})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    check()
