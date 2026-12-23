import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const here = name => new URL(name, import.meta.url)
const read = name => readFileSync(here(name), 'utf8')
const output = here('../../_local/battle_board_proto/')
const root = '../../static/images/'
const assets = ['backgrounds/暗い遺跡洞窟.webp', 'characters/男冒険者.png', 'characters/人狼型シュラーカー.png',
  'characters/女冒険者.png', 'characters/小人型シュラーカー.png', 'bleed.png',
  'chikuryoku.png', 'fissure.png', 'rupture.png', 'thorns.png', 'gyoma.png', 'fear.png']
const embedded = assets.map(path => 'data:image/' + path.split('.').at(-1) + ';base64,' + readFileSync(here(root + path)).toString('base64'))

// 計画72の固定原本から通常斬撃の描画だけを切り出す。再生時計・音・画面は取り込まない。
const copy = here('../../_local/battle_lab/gemria-battle-tempo.html')
const source = readFileSync(existsSync(copy) ? copy : here('../../../資料類/gemria-battle-tempo.html'), 'utf8')
if (createHash('sha256').update(source).digest('hex') !== '4265e1759f53c082e7b5ce20597e71622c9f734c80ac30a84475477bd9ea96d5') {
  throw Error('計画72の原本が異なります。斬撃の抽出範囲を確認してください。')
}
function part(a, b) {
  const start = source.indexOf(a)
  const end = source.indexOf(b, start)
  if (start < 0 || end <= start) throw Error(a)
  return source.slice(start, end)
}
const slash = [
  part('const makeCanvas=', 'function type('),
  part('function star(', 'function kite('),
  part('const sat=v=>', 'function prepare('),
  part('function flare(', 'function readout('),
  part('function strikeForm(', 'function renderE('),
  read('slash.js')
].join('\n')
const common = {
  bundle: true, write: false, format: 'iife',
  define: { BOARD_IMAGES: JSON.stringify(embedded) },
  plugins: [{ name: 'lab', setup(b) {
    b.onResolve({ filter: /^lab-slash$/ }, () => ({ path: 'slash', namespace: 'lab' }))
    b.onLoad({ filter: /.*/, namespace: 'lab' }, () => ({ contents: slash }))
  } }]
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

for (const trial of [false, true]) {
  const hand = await build({ ...common, define: { ...common.define, TRIAL: String(trial) },
    entryPoints: ['scripts/battle_board_proto/hand.js'] })
  const name = trial ? 'play.html' : 'hand.html'
  let page = docked('hand.html')
  if (trial) page = page.replace('戦闘宣言 第15回', '戦闘試遊 第33回')
    .replace('</title>', '</title><link rel="icon" href="data:,">')
    .replace('<!-- trial -->', read('play.html'))
  writeFileSync(new URL(name, output), page
    .replace('/* style */', read('hand.css') + (trial ? read('play.css') + read('declaration_jewels.css') : ''))
    .replace('/* script */', () => hand.outputFiles[0].text))
  console.log('戦闘画面を生成しました。_local/battle_board_proto/' + name)
}
