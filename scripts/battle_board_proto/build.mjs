import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const here = name => new URL(name, import.meta.url)
const read = name => readFileSync(here(name), 'utf8')
const output = here('../../_local/battle_board_proto/')
const root = '../../static/images/'
const assets = ['backgrounds/暗い遺跡洞窟.webp', 'characters/男冒険者.png', 'characters/人狼型シュラーカー.png',
  'characters/女冒険者.png', 'characters/小人型シュラーカー.png', 'bleed.svg',
  'chikuryoku.svg', 'fissure.svg', 'rupture.svg', 'thorns.svg', 'gyoma.svg', 'fear.svg']
const embedded = assets.map(path => 'data:image/' + path.split('.').at(-1).replace('svg', 'svg+xml') + ';base64,' + readFileSync(here(root + path)).toString('base64'))

const common = {
  bundle: true, write: false, format: 'iife',
  define: { BOARD_IMAGES: JSON.stringify(embedded) }
}
if (process.argv.includes('--b5')) {
  const { cases } = await import('./b5_data.mjs')
  const result = await build({ ...common, entryPoints:['scripts/battle_board_proto/b5.js'],
    define:{BOARD_IMAGES:JSON.stringify(embedded.slice(0,3)), B5_CASES:JSON.stringify(cases)} })
  mkdirSync(output,{recursive:true})
  writeFileSync(new URL('b5.html',output), read('b5.html').replace('/* script */',()=>result.outputFiles[0].text))
  console.log('連撃の試写を生成しました。_local/battle_board_proto/b5.html')
  process.exit(0)
}
const pieceStyle = read('pieces.css').replace(/font-file:([\w.-]+)/g, (_,file) =>
  'data:font/' + file.split('.').at(-1) + ';base64,' +
  readFileSync(here('../../typst_manual/動画/common/fonts/' + file)).toString('base64'))
const { outputFiles } = await build({ ...common, entryPoints: ['scripts/battle_board_proto/player.js'] })
const html = read('index.html').replace('/* style */', read('style.css'))
  .replace('/* script */', () => outputFiles[0].text)
mkdirSync(output, { recursive: true })
writeFileSync(new URL('index.html', output), html)
console.log('戦闘盤面の試写室を生成しました。_local/battle_board_proto/index.html')

const declare = await build({
  ...common, entryPoints: ['scripts/battle_board_proto/declare.js']
})
const docked = name => read(name).replace(/src="dock:([\w-]+)"/g, (_,icon) =>
  'src="data:image/svg+xml;base64,' + readFileSync(here('../../static/icons/dock/' + icon + '.svg')).toString('base64') + '"')
writeFileSync(new URL('declare.html', output), docked('declare.html')
  .replace('/* style */', read('declare.css') + read('room.css'))
  .replace('/* script */', () => declare.outputFiles[0].text))
console.log('宣言と手札の試作を生成しました。_local/battle_board_proto/declare.html')

// 音は scripts/sound_lab/board/build.py の書き出し。無い時は絵だけの試遊にする。
const soundPath = new URL('../sound_lab/plans/仮の音/', output)
const sounds = Object.fromEntries((existsSync(soundPath) ? readdirSync(soundPath) : []).map(file =>
  [file.replace('.wav',''),'data:audio/wav;base64,' + readFileSync(new URL(file,soundPath)).toString('base64')]))
if (!Object.keys(sounds).length) console.log('音なしで生成します。音を付ける時は先に python scripts/sound_lab/board/build.py を実行してください。')

for (const trial of [false, true]) {
  const hand = await build({ ...common, define: { ...common.define, TRIAL: String(trial), BOARD_SOUNDS: JSON.stringify(trial ? sounds : {}) },
    entryPoints: ['scripts/battle_board_proto/hand.js'] })
  const name = trial ? 'play.html' : 'hand.html'
  let page = docked('hand.html')
  if (trial) page = page.replace('戦闘宣言 第15回', '戦闘試遊 第45回')
    .replace(/^.*id="(?:sideAlly|sideFoe|clash)".*$/gm, '')
    .replace('</title>', '</title><link rel="icon" href="data:,">')
    .replace('<!-- trial -->', read('play.html'))
  writeFileSync(new URL(name, output), page
    .replace('/* style */', read('hand.css') + (trial ? read('play.css') + read('declaration_jewels.css') + pieceStyle + read('opening.css') : ''))
    .replace('/* script */', () => hand.outputFiles[0].text))
  console.log('戦闘画面を生成しました。_local/battle_board_proto/' + name)
}
