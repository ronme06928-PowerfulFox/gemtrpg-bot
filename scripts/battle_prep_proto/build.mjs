// GMとプレイヤーの戦闘準備（計画73 第47回）の試作を /_local/battle_prep_proto/ に作る。本番のバンドルには入らない。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { party, units } from './data.mjs'

const root = new URL('../../', import.meta.url)
const read = (path, encoding = 'utf8') => readFileSync(new URL(path, root), encoding)
const data = (path, type) => `data:${type};base64,${read(path, 'base64')}`
const master = name => JSON.parse(read(`data/cache/${name}_cache.json`))
// 用語リンク [[W-19|使用時]] は表示名だけにする。
const plain = text => String(text ?? '').replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, '$1').trim()

const skills = {}, all = master('skills')
for (const id of new Set([...party, ...units].flatMap(u => u.skills))) {
  const s = all[id]
  skills[id] = { name: s['デフォルト名称'], kind: s['分類'], attribute: s['属性'], range: s['距離'],
    power: s['基礎威力'] + (s['ダイス威力'] === '+0' ? '' : s['ダイス威力']),
    cost: plain(s['コスト']), effect: plain(s['発動時効果']), note: plain(s['特記']) }
}
const texts = (name, ids) => {
  const rows = Object.values(master(name))
  return Object.fromEntries([...new Set(ids)].map(id => {
    const row = rows.find(r => r.id === id)
    return [id, { name: row.name, text: plain(row.description) }]
  }))
}
const people = [...party, ...units]
const masters = { skills, items: texts('items', party.flatMap(p => Object.keys(p.items))), passives: texts('passives', people.flatMap(p => p.passives)) }
const images = Object.fromEntries(Object.entries({ man: '男冒険者', woman: '女冒険者', wolf: '人狼型シュラーカー', imp: '小人型シュラーカー' })
  .map(([key, file]) => [key, data(`static/images/characters/${file}.png`, 'image/png')]))

const real = fileURLToPath(new URL('static/js/battle/board/formation.js', root))
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('page.js', import.meta.url))], bundle: true, write: false, format: 'iife',
  define: { MASTERS: JSON.stringify(masters), IMAGES: JSON.stringify(images) },
  // 床の描画も、本番の陣形の寸法を使う。
  plugins: [{ name: 'formation', setup: b => b.onResolve({ filter: /^\.\/formation\.mjs$/ }, () => ({ path: real })) }],
})
const fonts = [['Cinzel', 'Cinzel-wght.woff2', 900], ['Zen Antique', 'ZenAntique-Regular.ttf', 400]].map(([family, file, weight]) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(${data('typst_manual/動画/common/fonts/' + file, 'font/' + file.split('.').at(-1))}); }`)
const css = [...fonts, ...['static/css/modules/common_ui.css', 'static/css/modules/room_theme.css', 'static/css/modules/system_window.css', 'static/css/modules/modals.css',
  'static/css/modules/battle_board.css', 'scripts/battle_board_proto/opening.css', 'scripts/battle_prep_proto/page.css'].map(path => read(path)),
  `:root { --cave: url(${data('static/images/backgrounds/暗い遺跡洞窟.webp', 'image/webp')}); }`].join('\n')
// 行動チャートの編集画面は、本番のファイルをそのまま読み込む。
const scripts = ['static/js/common/system_window.js', 'static/js/modals/behavior_flow_editor_modal.js'].map(path => read(path))
const output = new URL('_local/battle_prep_proto/', root)
mkdirSync(output, { recursive: true })
writeFileSync(new URL('index.html', output), read('scripts/battle_prep_proto/page.html')
  .replace('<!--STYLE-->', () => `<style>${css}</style>`)
  .replace('<!--SCRIPT-->', () => [...scripts, outputFiles[0].text].map(text => `<script>${text}</script>`).join('\n')))
console.log('Built _local/battle_prep_proto/index.html')
