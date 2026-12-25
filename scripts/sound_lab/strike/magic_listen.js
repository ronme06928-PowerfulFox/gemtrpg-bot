const spells = __SPELL_AUDIO__
const voices = new Set()
const versions = ['draft', 'revised', 'current']
let version = 'current'
let impactOnly = false
let context, master

function cancelMagic() {
  for (const node of voices) {
    node.stop()
    node.disconnect()
  }
  voices.clear()
}

function decodeSpell(cue) {
  const bytes = Uint8Array.from(atob(cue.pcm), c => c.charCodeAt(0))
  const samples = new Int16Array(bytes.buffer)
  const buffer = context.createBuffer(2, samples.length / 2, 48000)
  for (let channel = 0; channel < 2; channel++) {
    const out = buffer.getChannelData(channel)
    for (let i = 0; i < out.length; i++) out[i] = samples[2 * i + channel] / 32768
  }
  return buffer
}

function scheduleMagic(name, start, hits, clockAt = seconds) {
  if (!context) {
    context = new AudioContext({ latencyHint: 'interactive' })
    master = context.createGain()
    master.gain.value = Number($('volume').value) / 100
    master.connect(context.destination)
  }
  if (context.state === 'suspended') context.resume().catch(() => {
    $('notice').textContent = '音を開始できません。聴きたい版をもう一度選んでください。'
  })
  const cues = spells[name][version]
  const contact = name === 'hammer' ? hammerContact : normalContact
  const stamp = context.getOutputTimestamp?.()
  const now = stamp?.performanceTime > 0
    ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000
    : context.currentTime - (context.outputLatency || 0)
  const origin = now - clockAt(start)
  for (let i = 0; i < hits; i++) {
    for (const cue of cues) {
      const at = cue.frame + i * (end - repeatStart())
      if (at < start || (impactOnly && cue.frame < contact)) continue
      const node = context.createBufferSource()
      node.buffer = cue.buffer ??= decodeSpell(cue)
      node.connect(master)
      node.onended = () => { voices.delete(node); node.disconnect() }
      voices.add(node)
      node.start(Math.max(context.currentTime, origin + clockAt(at)))
    }
  }
}

function sync() {
  cancelMagic()
  if (run && sound) scheduleMagic($('attack').value, f, count)
}

function installMagic() {
  const menu = $('attack')
  for (const option of Array.from(menu.options)) {
    if (!spells[option.value]) option.remove()
  }
  menu.value = 'blade'
  selectAttack()
  $('power').value = '12'
  selectAttack()
  $('power').disabled = true
  stop(108)
  const names = Object.keys(spells)
  const dialog = $('earDialog')
  const note = {
    blade: '刃の通過と、斜めに伸びる光の余韻',
    hammer: '振りかぶりから落下、打面の硬さと砕ける結晶',
    needle: '射出から命中までの加速と、一瞬の通り抜け'
  }
  function update() {
    for (const key of versions) mark(key, version === key)
    mark('impactOnly', impactOnly)
    $('soundNote').textContent = '通常・威力12　／　' + note[menu.value] + '　｜　1〜3 キーで再生'
  }
  function listen(key) {
    version = key
    sound = true
    update()
    play(impactOnly ? matches[6].contact - 5 : 71)
  }
  menu.onchange = () => {
    stop(71)
    selectAttack()
    menu.blur()
    listen(version)
  }
  for (const key of versions) $(key).onclick = () => listen(key)
  $('impactOnly').onclick = () => { impactOnly = !impactOnly; listen(version) }
  $('volume').oninput = () => {
    if (master) master.gain.setTargetAtTime(Number($('volume').value) / 100, context.currentTime, .01)
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || dialog.open || e.target.tagName === 'SELECT') return
    const key = versions[Number(e.key) - 1]
    if (key) listen(key)
  })
  let chosen
  function again() {
    cancelMagic()
    const contact = chosen === 'hammer' ? hammerContact : normalContact
    // 聞き分け中は隠れた画面の攻撃種別や速度設定を使わない。
    const baseline = frame => Math.min(frame, 99) / 54 + Math.max(0, frame - 99) / 60
    scheduleMagic(chosen, impactOnly ? contact - 5 : 71, 1, baseline)
  }
  function another() {
    chosen = names[Math.floor(Math.random() * names.length)]
    $('answer').textContent = 'どの魔法でしょう？'
    again()
  }
  $('earTest').onclick = () => {
    stop()
    $('testMode').textContent = $(version).textContent + (impactOnly ? '　命中だけ' : '　詠唱から')
    dialog.showModal()
    another()
  }
  $('again').onclick = again
  $('another').onclick = another
  $('reveal').onclick = () => { $('answer').textContent = attacks[chosen].basic.name }
  $('leave').onclick = () => dialog.close()
  dialog.onclose = cancelMagic
  dialog.onkeydown = e => e.stopPropagation()
  update()
}
