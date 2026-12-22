'use strict'
// 的中時効果の書き方。「打:種類と値/回数@亀裂」をカンマで並べる。打の * は全打。
globalThis.BattleNotation=(()=>{
  const valued=['追加',...Object.keys(BattleSim.states)]
  const pattern=/^(\d+|\*):(破裂爆発|再使用|[^\d/@]+)(\d*)(?:\/(\d+)回?)?(?:@(\d+))?$/
  function parse(text,size) {
    return text.normalize('NFKC').split(/[,、\s]+/).filter(Boolean).map(part=>{
      const fail=why=>{ throw Error('的中時効果「'+part+'」は'+why) }
      const m=pattern.exec(part)
      if(!m) fail('「3:破裂爆発」「*:追加3/1」の形で書いてください')
      const [,die,type,value,limit,fissure]=m
      if(!valued.includes(type)&&!['破裂爆発','再使用'].includes(type)) fail('種類を確認してください')
      if(valued.includes(type)!==(value!=='')) fail(value===''?'値が必要です':'値を付けられません')
      if(die!=='*'&&(+die<1||+die>size)) fail('1〜'+size+'打の範囲で指定してください')
      if(type==='再使用'&&(die==='*'||!limit||+limit<1||+limit>20)) fail('打と1〜20の回数が必要です（例 2:再使用/2）')
      return {type,...(die!=='*'&&{die:+die}),...(value&&{value:+value}),...(limit&&{limit:+limit}),...(fissure&&{fissure:+fissure})}
    })
  }
  return {parse}
})()
