// 画面中心の移動だけを遠くの壁に少し伝え、余白の手前で滑らかに止める。
export function distantView(width,height,x,y,zoom) {
  const scale = 1.12 + .24*Math.tanh(Math.max(0,zoom-1))
  function offset(size,pan) {
    const margin = size*(scale-1)/2
    const shift = pan + size*(zoom-1)/2
    return margin*(.95*Math.tanh(shift*.2/margin)-1)
  }
  return { x:offset(width,x), y:offset(height,y), scale }
}
