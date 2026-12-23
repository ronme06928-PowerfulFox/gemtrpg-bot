const base = { speeds: [.9, .9, .9, 1, 1, 1, .9, .9, .9], hold: 15, delay: 0, flash: true }
const draft = { ...base, speeds: [...base.speeds] }
let active = base
const normalContact = matches[6].contact
const hammerContact = 99 + 30
const slash = matches[6].fighters[0]
const basicStrike = { ...slash, name: '基本の殴打', id: 'Pb-00', kind: 1, fx: null }
const powerThreshold = 18
const powerStop = 15
const powered = () => attack.fighter.p >= powerThreshold
const repeatStart = () => attack.basic.far || attack.infused ? 75 : 90
const restStart = () => matches[6].contact + matches[6].stop + 8
function spell(name, id, kind, audio) {
  return {
    basic: { ...slash, name, id, kind, far: true, fx: null, lo: 5, hi: 19 },
    pose: plainPose, effect: drawMagic, audio,
    power: { pose: powerMagicPose, effect: drawMagic }
  }
}
function enchant(name, id, kind, lo, hi, pose, audio) {
  return {
    basic: { ...slash, name, id, kind, lo, hi, far: false, fx: null },
    infused: true, pose, audio, effect: drawEnchantment,
    power: { skill: { hi: 19 }, pose: empoweredPose, camera: empoweredCamera, effect: drawEnchantment }
  }
}
const attacks = {
  enchantSlash: enchant('纏わせ、断つ', 'Ms-05', 0, 12, 19, plainPose, slashAudio),
  enchantStrike: enchant('憔悴せよ', 'Mb-07', 1, 9, 16, strikePose, makeHitAudio(strikeSample)),
  enchantPierce: enchant('芯まで割れろ', 'Mp-13', 2, 8, 14, piercePose, makeHitAudio(pierceSample)),
  blade: spell('魔力の刃', 'Ms-00', 0, slashAudio),
  hammer: spell('魔力の槌', 'Mb-00', 1, makeHitAudio(strikeSample, hammerContact)),
  needle: spell('魔力の針', 'Mp-00', 2, makeHitAudio(pierceSample)),
  slash: {
    basic: slash, pose: plainPose, audio: slashAudio,
    power: {
      skill: { name: '霹靂一閃', id: 'Ps-05', lo: 13, hi: 19 },
      pose: powerPose, camera: powerCamera, effect: drawPowerSlash
    }
  },
  strike: {
    basic: basicStrike, pose: strikePose, effect: drawImpact, audio: makeHitAudio(strikeSample),
    power: {
      skill: { name: '圧殺', id: 'Pb-05', lo: 13, hi: 20 },
      pose: powerStrikePose, camera: strikeCamera, effect: drawPowerStrike,
      audio: makeHitAudio(powerStrikeSample)
    }
  },
  pierce: {
    basic: { ...slash, name: '基本の刺突', id: 'Pp-00', kind: 2, fx: null },
    pose: piercePose, effect: drawPierce, audio: makeHitAudio(pierceSample),
    power: {
      skill: { name: '一点突貫', id: 'Pp-05', lo: 10, hi: 19 },
      pose: powerPiercePose, camera: pierceCamera, effect: drawPowerPierce
    }
  }
}
let attack = attacks.pierce
let audio = attack.audio
const savedPower = { melee: '18', magic: '18', infused: '18' }
const powerGroup = () => attack.infused ? 'infused' : attack.basic.far ? 'magic' : 'melee'

function selectAttack() {
  const hit = index || 0
  const position = frame ?? f
  const oldContact = matches[6].contact
  const oldRest = restStart()
  const oldHold = hold
  audio.pause()
  const control = $('power')
  savedPower[powerGroup()] = control.value
  attack = attacks[$('attack').value]
  const distant = !!attack.basic.far
  control.value = savedPower[powerGroup()]
  $('enchantHint').hidden = !attack.infused
  $('magicHint').hidden = !distant
  if (typeof listenPanel === 'undefined') {
    document.querySelector('header span').textContent = 'カイ　／　' + (distant ? '遠隔' : '近接')
  }
  const power = Number(control.value)
  attack.fighter = power === 12 ? attack.basic
    : { ...attack.basic, ...attack.power.skill, p: power, fx: null }
  for (const i of [2, 3, 5]) {
    labels[i] = attack.infused ? { 2: '付与', 3: '接近', 5: '解放' }[i]
      : distant ? { 2: '詠唱', 3: '飛翔', 5: '霧散' }[i]
      : { 2: '構え', 3: '接近', 5: attack === attacks.pierce && powered() ? '突き抜け' : '振り抜き' }[i]
    $('m' + i).textContent = labels[i]
    const speed = $('speed' + i)
    if (speed) speed.parentNode.firstChild.nodeValue = labels[i]
  }
  for (const option of $('power').options) {
    option.textContent = option.value + '　' + (attack.infused || distant || option.value === '12' ? attack.basic.name : attack.power.skill.name)
  }
  const contact = attack === attacks.hammer ? hammerContact : normalContact
  matches[6].contact = contact
  matches[6].stop = powered() ? powerStop : 8
  base.hold = powered() ? 24 : 15
  if (active === base) draft.hold = base.hold
  hold = active.hold
  $('hold').value = hold
  $('reset').textContent = base.hold + ' コマに戻す'
  for (const button of $('slashOptions').querySelectorAll('button')) {
    button.hidden = attack !== attacks.slash
    button.disabled = !powered()
  }
  $('strikeHint').hidden = attack !== attacks.strike
  $('pierceHint').hidden = attack !== attacks.pierce
  updatePierceControls()
  audio = powered() && attack.power.audio ? attack.power.audio : attack.audio
  const fighter = attack.fighter
  matches[6].fighters[0] = fighter
  kind = fighter.kind
  $('field').setAttribute('aria-label', 'カイの' + (distant || attack.infused ? fighter.name : types[kind]) + '。クリックで再生と停止')
  $('return').options[1].textContent = attack === attacks.slash ? '斬撃の消失後' : '11コマ待つ'
  // 時間が異なる案を切り替えても、同じ打数・区間に留める。
  let next = position
  if (position >= oldRest + oldHold) next += restStart() + hold - oldRest - oldHold
  else if (position >= oldRest) next = restStart() + Math.min(position - oldRest, Math.max(0, hold - 1))
  else if (position >= oldRest - 8) next += restStart() - oldRest
  else if (position >= oldContact) next = Math.min(contact + position - oldContact, restStart() - 9)
  else if (position >= 99) next = 99 + (position - 99) * (contact - 99) / (oldContact - 99)
  if (frame === undefined) next = position
  layout()
  f = hit * (end - repeatStart()) + Math.max(hit ? repeatStart() : 0, Math.min(end - 1, next))
  display()
  sync()
}

function rate() {
  return $('rate').value === 'mixed' ? active.speeds[phase()] : Number($('rate').value)
}

// 同じ区間表を実時間とコマの両方向に使い、低fpsでも境界を飛ばさない。
function convert(value, toSeconds) {
  const starts = marks()
  let result = 0
  for (let hit = 0; hit < count; hit++) {
    for (let i = hit ? 2 : 0; i < starts.length; i++) {
      const length = (starts[i + 1] ?? end) - starts[i]
      const fps = 60 * ($('rate').value === 'mixed' ? active.speeds[i] : Number($('rate').value))
      const span = toSeconds ? length : length / fps
      if (value < span) return result + (toSeconds ? value / fps : value * fps)
      result += toSeconds ? length / fps : length
      value -= span
    }
  }
  return result
}

const seconds = n => convert(n, true)
const advance = ms => convert(seconds(f) + ms / 1000, false)

function choose(settings) {
  const hit = index
  const position = frame
  active = settings
  hold = settings.hold
  delay = settings.delay
  $('hold').value = hold
  $('return').value = delay
  labels.forEach((_, i) => { $('speed' + i).value = settings.speeds[i] })
  mark('baseline', active === base)
  mark('variant', active === draft)
  mark('flash', active.flash)
  layout()
  f = Math.min(position, end - 1) + hit * (end - repeatStart())
  display()
  sync()
}

const coverWidths = [0, .15, .30, .50]
function updatePierceControls() {
  const piercing = attack === attacks.pierce
  $('pierceChoices').hidden = !piercing
  for (const key of 'ABC') $('pierce' + key).hidden = powered()
  $('covers').hidden = !piercing || (!powered() && pierceVersion !== 'C')
  $('drift').hidden = !piercing || (!powered() && pierceVersion === 'A')
  coverWidths.forEach((width, i) => mark('cover' + i, width === (powered() ? powerCover : coverRatio)))
}

function installPanel() {
  $('attack').value = 'pierce'
  // 同じHTMLから作る近接専用の試聴室には魔法を出さない。
  if (typeof listenPanel === 'undefined') {
    for (const key of ['blade', 'hammer', 'needle']) {
      $('attack').add(new Option(attacks[key].basic.name, key))
    }
    for (const [i, key] of ['enchantSlash', 'enchantStrike', 'enchantPierce'].entries()) {
      $('attack').add(new Option('近接魔法' + types[i], key))
    }
    $('attack').value = 'enchantSlash'
    f = 116
  }
  $('slashOptions').hidden = false
  $('field').after($('slashOptions'))
  $('power').onchange = selectAttack
  for (const key of 'ABCD') {
    $('slash' + key).onclick = () => {
      mark('slash' + slashVersion, false)
      slashVersion = key
      mark('slash' + key, true)
      display()
    }
  }
  $('field').after($('covers'))
  const covers = $('covers').querySelectorAll('button')
  covers.forEach((button, i) => {
    button.onclick = () => {
      if (powered()) powerCover = coverWidths[i]
      else coverRatio = coverWidths[i]
      updatePierceControls()
      display()
    }
  })
  const choices = document.createElement('div')
  choices.id = 'pierceChoices'
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-label', '貫通の比較')
  $('attack').after(choices)
  for (const [key, title] of Object.entries({ A: '現行', B: '軌跡強調', C: '貫通強調' })) {
    const button = document.createElement('button')
    button.id = 'pierce' + key
    button.textContent = key + '　' + title
    button.setAttribute('aria-pressed', key === pierceVersion)
    button.onclick = () => {
      mark('pierce' + pierceVersion, false)
      pierceVersion = key
      updatePierceControls()
      mark(button.id, true)
      display()
    }
    choices.append(button)
  }
  const toggleDrift = document.createElement('button')
  toggleDrift.id = 'drift'
  toggleDrift.textContent = '流れる残光'
  toggleDrift.setAttribute('aria-pressed', drift)
  toggleDrift.onclick = () => {
    drift = !drift
    mark('drift', drift)
    display()
  }
  choices.append(toggleDrift)
  $('attack').onchange = selectAttack
  selectAttack()
  labels.forEach((name, i) => {
    const label = document.createElement('label')
    label.textContent = name
    const select = document.createElement('select')
    select.id = 'speed' + i
    for (const speed of [.25, .5, .75, .8, .85, .9, .95, 1, 1.1, 1.25, 1.5, 2]) {
      select.add(new Option(speed + '倍', speed))
    }
    select.value = base.speeds[i]
    select.onchange = () => {
      draft.speeds[i] = Number(select.value)
      $('rate').value = 'mixed'
      choose(draft)
    }
    label.append(select)
    $('speeds').append(label)
  })
  mark('baseline', true)
  mark('variant', false)
  $('baseline').onclick = () => choose(base)
  $('variant').onclick = () => choose(draft)
  $('flash').onclick = () => {
    draft.flash = !active.flash
    choose(draft)
  }
  const update = () => {
    draft.hold = Number($('hold').value)
    draft.delay = Number($('return').value)
    choose(draft)
  }
  $('hold').addEventListener('input', update)
  $('return').addEventListener('change', update)
  $('reset').addEventListener('click', () => {
    $('hold').value = base.hold
    update()
  })

  const originals = { f: art.f, d: art.d, back }
  for (const [key, title] of Object.entries({ f: '攻撃者', d: '対象', back: '背景' })) {
    const label = document.createElement('label')
    label.textContent = title
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp'
    input.onchange = async () => {
      const file = input.files[0]
      if (!file) return
      const url = URL.createObjectURL(file)
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        if (file !== input.files[0]) return
        if (key === 'back') back = image
        else art[key] = image
        $('notice').textContent = ''
        display()
      } catch {
        $('notice').textContent = title + 'の画像を読み込めません。'
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    label.append(input)
    $('images').append(label)
  }
  $('restore').onclick = () => {
    art.f = originals.f
    art.d = originals.d
    back = originals.back
    $('images').querySelectorAll('input').forEach(input => { input.value = '' })
    $('notice').textContent = ''
    display()
  }
}
