import { LEVEL, cursor } from './sounds.mjs'

// 仮の音。ブラウザは画面を一度押すまで音を出せないので、最初の操作で準備する。
export function speaker(bank) {
  const buffers = {}, active = new Set()
  let context, master, volume = 0, playing = false
  const resume = () => { if (context?.state === 'suspended') context.resume() }

  function unlock() {
    if (context) return playing ? undefined : resume()
    context = new AudioContext()
    master = new GainNode(context,{gain:volume})
    // 倍速で音が重なっても割れないようにする。
    const limit = new DynamicsCompressorNode(context,{threshold:-9,knee:6,ratio:12,attack:.002,release:.12})
    master.connect(limit).connect(context.destination)
    for (const [name,url] of Object.entries(bank)) {
      const bytes = Uint8Array.from(atob(url.split(',')[1]),v => v.charCodeAt(0))
      context.decodeAudioData(bytes.buffer).then(b => { buffers[name] = b },console.error)
    }
  }
  for (const type of ['pointerdown','keydown']) addEventListener(type,unlock,{capture:true})

  function start({name,gain,rate,pan}, delay) {
    if (context?.state !== 'running' || !buffers[name] || !volume) return
    const source = new AudioBufferSourceNode(context,{buffer:buffers[name],playbackRate:rate})
    const level = new GainNode(context,{gain:LEVEL[name]*gain})
    source.connect(level).connect(new StereoPannerNode(context,{pan})).connect(master)
    active.add(source)
    source.onended = () => active.delete(source)
    source.start(context.currentTime+delay)
  }

  return {
    volume(value) {
      volume = value
      master?.gain.setTargetAtTime(value,context.currentTime,.015)
    },
    // 1回の再生。絵の時計を渡すだけで、過ぎた音は鳴らさない。
    follow(cues) {
      const line = cursor(cues)
      playing = true
      resume()
      return {
        at(frame,speed) { for (const {cue,delay} of line.take(frame,speed)) start(cue,delay) },
        pause(paused) { paused ? context?.suspend() : resume() },
        stop(cutShort) {
          playing = false
          resume()
          if (!cutShort) return
          for (const source of active) source.stop()
          active.clear()
        }
      }
    }
  }
}
