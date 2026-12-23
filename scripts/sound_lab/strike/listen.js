// 表示側の seconds() を共有し、連撃も含めて再生開始時にまとめて予約する。
const bank = __MELEE_BANK__
const takes = { slash: 'C', pierce: 'A', strike: 'B' }
const ringLevels = { Off: 0, Soft: .55, Normal: 1, Bright: 1.4 }
const ringChoice = { slash: 'Normal', pierce: 'Normal' }
let context, master, ringGain
const playing = new Set()

function makeBuffer(encoded) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const pcm = new Int16Array(bytes.buffer)
  const buffer = context.createBuffer(2, pcm.length / 2, 48000)
  for (let ch = 0; ch < 2; ch++) {
    const channel = buffer.getChannelData(ch)
    for (let i = 0; i < channel.length; i++) channel[i] = pcm[i * 2 + ch] / 32768
  }
  return buffer
}

function cancelSounds() {
  for (const node of playing) {
    node.stop()
    node.disconnect()
  }
  playing.clear()
}

function getTrack(kind) {
  const take = takes[kind]
  const omit = kind === 'strike' && take === 'A' ? $('isolate').value : 'full'
  return bank[kind][omit === 'full' ? take : omit][powered() ? 1 : 0]
}

function schedule(kind, startFrame, hits) {
  const track = getTrack(kind)
  const level = ringLevels[ringChoice[kind]] ?? 0
  if (!context) {
    context = new AudioContext({ latencyHint: 'interactive' })
    master = context.createGain()
    master.gain.value = Number($('volume').value) / 100
    master.connect(context.destination)
    ringGain = context.createGain()
    ringGain.connect(master)
  }
  ringGain.gain.value = level
  if (context.state === 'suspended') {
    context.resume().catch(() => { $('notice').textContent = '音を有効にできません。もう一度案を選んでください。' })
  }
  for (const cue of track) {
    if (!cue.buffer) cue.buffer = makeBuffer(cue.pcm)
  }
  const stamp = context.getOutputTimestamp?.()
  const outputNow = stamp?.performanceTime > 0
    ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000
    : context.currentTime - (context.outputLatency || 0)
  const origin = outputNow - seconds(startFrame)
  for (let i = 0; i < hits; i++) {
    for (const cue of track) {
      const at = cue.frame + i * (end - 90)
      if (at < startFrame || (cue.ring && !level)) continue
      const node = context.createBufferSource()
      node.buffer = cue.buffer
      node.connect(cue.ring ? ringGain : master)
      node.onended = () => {
        playing.delete(node)
        node.disconnect()
      }
      playing.add(node)
      node.start(Math.max(context.currentTime, origin + seconds(at)))
    }
  }
}

function sync() {
  cancelSounds()
  if (sound && run) schedule($('attack').value, f, count)
}

function updateTakes() {
  const take = takes[$('attack').value]
  $('takeP').hidden = attack !== attacks.slash
  for (const code of 'OABCP') mark('take' + code, take === code)
  $('isolateLabel').hidden = take !== 'A' || attack !== attacks.strike
  const selected = ringChoice[$('attack').value]
  $('ringControl').hidden = !selected || take === 'O'
  for (const level of Object.keys(ringLevels)) mark('ring' + level, level === selected)
}

function listenPanel() {
  for (const option of Array.from($('power').options)) {
    if (!['17', '18'].includes(option.value)) option.remove()
  }
  $('listenControls').prepend($('slashOptions'))
  updateTakes()
  $('volume').oninput = () => {
    if (master) master.gain.setTargetAtTime(Number($('volume').value) / 100, context.currentTime, .01)
  }
  const chooseTake = key => {
    takes[$('attack').value] = key
    sound = true
    updateTakes()
    play(90)
  }
  for (const key of 'OABCP') $('take' + key).onclick = () => chooseTake(key)
  for (const level of Object.keys(ringLevels)) {
    $('ring' + level).onclick = () => {
      ringChoice[$('attack').value] = level
      chooseTake(takes[$('attack').value])
    }
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === 'SELECT' || $('quiz').open) return
    const key = { 0: 'O', 1: 'A', 2: 'B', 3: 'C', 4: 'P' }[e.key]
    if (key && !$('take' + key).hidden) chooseTake(key)
  })
  $('attack').onchange = $('power').onchange = event => {
    stop(90)
    selectAttack()
    updateTakes()
    event.target.blur()
    if (sound) play(90)
  }
  $('isolate').onchange = () => chooseTake('A')
  $('listenControls').append($('sound'), $('loop'))
  installQuiz()
}

function installQuiz() {
  const quiz = $('quiz')
  const names = { slash: '斬撃', pierce: '貫通', strike: '打撃' }
  let kind
  function replay() {
    cancelSounds()
    schedule(kind, 90, 1)
  }
  function draw() {
    kind = Object.keys(names)[Math.floor(Math.random() * 3)]
    $('answer').textContent = 'どの攻撃でしょう？'
    replay()
  }
  $('blind').onclick = () => {
    stop()
    const labels = Object.keys(names).map(k => names[k] + ({ O: '仮音', P: '前回C' }[takes[k]] || takes[k]))
    $('quizTake').textContent = labels.join('・') + '　威力' + $('power').value
    quiz.showModal()
    draw()
  }
  $('replay').onclick = replay
  $('nextQuiz').onclick = draw
  $('reveal').onclick = () => { $('answer').textContent = names[kind] }
  $('closeQuiz').onclick = () => quiz.close()
  quiz.onclose = cancelSounds
  // 既存の試写室の空白キーや矢印キーへは渡さない。
  quiz.onkeydown = e => e.stopPropagation()
}
