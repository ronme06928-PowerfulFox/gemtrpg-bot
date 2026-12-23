// 仮の音。既存の2つの音声はそのまま使い、残りは短い合成音で合図だけ出す。
let audio
export function play(name, files) {
  if (files[name]) { const a = new Audio(files[name]); a.volume = .5; a.play().catch(() => {}); return }
  audio ??= new AudioContext()
  const [f0, f1, length, type, level] = { move: [180, 90, .5, 'sine', .05], chime: [880, 1320, .5, 'sine', .05], good: [660, 990, .7, 'triangle', .06], low: [110, 55, .7, 'sine', .16], hit: [190, 60, .16, 'triangle', .2], clash: [260, 45, .45, 'sawtooth', .1] }[name]
  const now = audio.currentTime, o = audio.createOscillator(), g = audio.createGain()
  o.type = type; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(f1, now + length)
  g.gain.setValueAtTime(level, now); g.gain.exponentialRampToValueAtTime(.0001, now + length)
  o.connect(g).connect(audio.destination); o.start(now); o.stop(now + length)
}
