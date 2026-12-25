// 原本の接触の光を、光軸と時間変化はそのままに、位置と配色を渡せる形へ分ける。
export function splitLight(source) {
  return source.replace('const {x,y,angle}=edgeContact(curve)', `edgeLight(edgeContact(curve),frames,outward)
}
function edgeLight({x,y,angle},frames,outward,light=physicalFlash){`)
    .replace(/function edgeLight[\s\S]*?\n}/, body => {
      const palette = { haze: '#ff9b313f', glow: '#ffce747a', streak: '#ffcd7070',
        center: '#fff4c2cf', outer: '#ffd36c5c', rim: '#ffedb7e3', star: '#fffdea' }
      for (const [key, color] of Object.entries(palette)) {
        body = body.replace(`'${color}'`, 'light.' + key)
      }
      return 'const physicalFlash = ' + JSON.stringify(palette) + '\n' + body
    })
}
