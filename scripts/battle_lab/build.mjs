import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const here = name => new URL(name, import.meta.url)
const out = here('../../_local/battle_lab/')
const copy = new URL('gemria-battle-tempo.html', out)
const source = readFileSync(existsSync(copy) ? copy : here('../../../資料類/gemria-battle-tempo.html'))
if (createHash('sha256').update(source).digest('hex') !==
    '4265e1759f53c082e7b5ce20597e71622c9f734c80ac30a84475477bd9ea96d5') {
  throw Error('計画72の基準版と異なります。原本と抽出範囲を確認してください。')
}
mkdirSync(out, { recursive: true })
if (!existsSync(copy)) writeFileSync(copy, source, { flag: 'wx' })

// 固定された原本の表示・操作を共有し、攻撃ごとに姿勢と命中描画を切り替える。
const html = source.toString('utf8')
const read = name => readFileSync(here(name), 'utf8')
const sourcePage = html.slice(0, html.indexOf('const mixed='))
  .replace(",tag=strong?'強力':'通常'", '')
  .replace('kite(993+20*i,24', 'kite((powered() && attack===attacks.pierce ? 971 : 993)+20*i,24')
  .replace(/ cut\(618,6,113,36,.*\n type\(tag,674,24,22,tone\)/, '')
  .replace('312+cam.lift*.39', '312+cam.lift*.39+(cam.sink || 0)')
  .replace(/function pose\(i,t\)[\s\S]*?(?=function choreography)/,
    'function pose(i,t){return strong ? attack.power.pose(i,t) : attack.pose(i,t)}\n')
  .replace('({strong,fighters}=scene)', 'fighters=scene.fighters;strong=powered() && time*60>=62')
  .replace('if(magical){\n  let focus', 'if(strong&&!magical) attack.power.camera();if(magical){\n  let focus')
  .replace('magical?(strong?.4:.3):(strong?.30:.25)', '(scene.contact-99)/60')
  .replace('if(strong&&kind===1)shake', 'if(strong&&!magical&&kind===1)shake')
  .replace('if(magical)gemAura(r)', '')
  .replace("rush>0?'接近':magical?'詠唱':'構え'", "magical?(rush>0?'飛翔':'詠唱'):(rush>0?'接近':'構え')")
  .replace("magical?'魔法　／　遠隔':'物理　／　近接'", "attack.infused?'魔法　／　近接':magical?'魔法　／　遠隔':'物理　／　近接'")
  .replace("(rush>0?'接近':'構え')", "(rush>0?'接近':labels[2])")
  .replace('streaks();', 'if(attack.infused) enchantAura(a,age);else streaks();')
  .replace('dust(280,', 'if(!magical)dust(280,')
  .replace('dust(580,', 'if(!magical)dust(580,')
  .replace('const {x,y,angle}=edgeContact(curve)', `edgeLight(edgeContact(curve),frames,outward)
}
function edgeLight({x,y,angle},frames,outward,light=physicalFlash){`)
  .replace(/function edgeLight[\s\S]*?\n}/, body => {
    // 原本の配色を既定値として抽出し、光軸と時間変化はそのまま共有する。
    const palette = { haze: '#ff9b313f', glow: '#ffce747a', streak: '#ffcd7070',
      center: '#fff4c2cf', outer: '#ffd36c5c', rim: '#ffedb7e3', star: '#fffdea' }
    for (const [key, color] of Object.entries(palette)) {
      body = body.replace(`'${color}'`, 'light.' + key)
    }
    return 'const physicalFlash = ' + JSON.stringify(palette) + '\n' + body
  })
  .replace('const h=(strong?47:-40)', 'const h=-40')
  .replace('ice=i===0,hue=team[i]', "ice=i===0,hue=strong?'#ffcf68':team[i]")
  .replace('if(win&&winner===i)bloom', 'if(strong) powerGem(r);if(win&&winner===i)bloom')
  .replace('let shade=.12', 'let shade=(strong?.29:.12)')
  .replace('e=fighters[0].fx,x=663', 'e=fighters[0].fx,x=attack.infused?706:663')
  .replace('type(12,x,y', 'type(fighters[0].p,x,y')
  .replace('type(12,566', 'type(fighters[0].p,566')
  .replace('80-12*index, current=prev-(win?12:0)', '80-fighters[0].p*index, current=prev-(win?fighters[0].p:0)')
  .replace('prev-12*ease', 'prev-fighters[0].p*ease')
  .replace('114-offset', 'scene.contact-offset')
  .replace('886*8/', '886*scene.stop/')
  .replace('114,122,130,130+hold+delay,158+hold+delay', 'matches[6].contact,matches[6].contact+matches[6].stop,restStart(),restStart()+hold+delay,restStart()+28+hold+delay')
  .replaceAll('130+hold', 'restStart()+hold')
  .replace('end=189+', 'end=restStart()+59+')
  .replace('labels.forEach((_,i)=>mark', "$('tier').textContent=strong?'強力':'通常';labels.forEach((_,i)=>mark")
  .replace('ジェムリア　 一方攻撃', '試写室　／　一方攻撃')
  .replace('カイ　／　通常斬撃', 'カイ　／　近接')
  .replace('<button id="single">', '<select id="attack" aria-label="基本攻撃"><option value="pierce">物理貫通</option><option value="strike">物理打撃</option><option value="slash">物理斬撃</option></select><button id="single">')
  .replace("type('対',", "type('VS',")
  .replace('f=130,run=false', 'f=133,run=false')
  .replace('<span id="clock">', '<span id="frameNumber"></span><span id="clock">')
  .replace("$('seek').value=f", "$('seek').value=Math.floor(f);$('frameNumber').textContent=Math.floor(f)+' コマ'")
  .replace('if(age>-11', 'if(strong) attack.power.effect(age,flash,b);else if(attack.effect) attack.effect(age,flash,b);else if(age>-11')
  .replace('events=release>=', 'events=fighters[0].fx&&release>=')
  .replaceAll('fade(ease((release-.29)', 'if(fighters[0].fx)fade(ease((release-.29)')
  .replace('value=5+5*index', 'value=5+(attack.fighter.fx?.delta ?? 0)*index')
  .replace('audio=new Audio(', 'slashAudio=new Audio(')
  .replace('攻撃のみ等速', '区間別')
  // 再生中の端数を切ると、高リフレッシュレートでは最後のコマを越えられない。
  .replace('Math.min(total-1,f)', 'Math.min(run ? total-0.000001 : total-1,f)')
  .replace('<footer>', () => read('panel.html') + '<footer>')
  .replace('では接近から振り抜きまで', 'では接近・飛翔から振り抜き・霧散まで')
  .replace('renderE(field,frame/60,true,hold)', 'renderE(field,frame/60,true,hold,true,active.flash)')
  .replace("textContent=label()", "textContent=(index+1)+'撃目　'+label()")
  + ['strike.js', 'pierce.js', 'power_slash.js', 'power_strike.js', 'power_pierce.js', 'magic.js', 'power_magic.js', 'enchant.js', 'power_enchant.js', 'lab.js'].map(read).join('\n') + '\n'
  + html.slice(html.indexOf('function sync()'))
    .replace(/ function tune\(\)[\s\S]*?(?= document.addEventListener\('visibilitychange')/, '')
    .replace(' display()\n}', ' installPanel()\n}')
    .replace('f=Math.round(n)', 'f=Math.min(total-1,Math.max(0,Math.round(n)))')
    .replace('setup().catch(console.error)', "setup().catch(error => { $('notice').textContent=error.message })")
// 原本の連撃開始位置を、詠唱の長さに応じて切り替える。
const result = sourcePage
  .replace('0,24,90,99', '0,24,repeatStart(),99')
  .replaceAll('end-90', 'end-repeatStart()')
  .replace('(f-90)', '(f-repeatStart())')
  .replace('offset=index?90:0', 'offset=index?repeatStart():0')
  .replace('clock<1.50?', 'clock<repeatStart()/60?')
writeFileSync(new URL('index.html', out), result)
console.log('試写室を生成しました　_local/battle_lab/index.html')
