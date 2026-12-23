// 計画73の試遊に、緩急・受けた側の近くの数字・ラウンドの締めを重ねた版を作る。元のファイルは読むだけで書き換えない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = new URL('../../', import.meta.url)
// 作業用の複製には計画73の試作が無いので、そのときは元のリポジトリから読む。
const origin = [root, new URL('../../../', root)].find(u => existsSync(new URL('scripts/battle_board_proto/film.js', u)))
if (!origin) throw Error('計画73の試作（scripts/battle_board_proto/）が見つかりません。')
const board = new URL('scripts/battle_board_proto/', origin), mine = n => fileURLToPath(new URL(n, import.meta.url)).replaceAll('\\', '/')

// 1か所ずつだけ差し替える。元が変わって場所が見つからなければ止める。
const patches = {
  'film.js': [
    ["import { fieldChanges } from './changes.mjs'", "import { fieldChanges } from './changes.mjs'\nimport { lengthOf, pace, rateAt, weigh } from '" + mine('tempo.mjs') + "'"],
    ["    if (!timeline) return finish()\n", `    if (!timeline) return finish()
    const tuned = !special && new URLSearchParams(location.search).get('pace') !== 'even'
    const plan = tuned && pace(timeline, weigh(timeline.matches, people))
    window.tempo = { even: timeline.end/60, tuned: plan ? lengthOf(plan, timeline.end) : timeline.end/60, matches: timeline.matches?.length, hits: timeline.matches?.map(m => m.hit), get frame() { return frame } }
`],
    [".06 * Number($('filmRate').value)", ".06 * Number($('filmRate').value) * (plan ? rateAt(plan, frame) : 1)"],
  ],
  'stage.js': [["        const x = impact.labelX\n        const y = 370 - 55 *", "        const hurt = s.actors[1 - s.winner], x = hurt.x + dir*hurt.h*.56\n        const y = hurt.ground - hurt.h*.7 - 40 *"]],
  'play.mjs': [
    ["import { samples } from './exchange.mjs'", "import { digest } from '" + mine('digest.mjs') + "'\nimport { samples } from './exchange.mjs'"],
    ["animate(people, steps, () => $('report').showModal(),", `animate(people, steps, () => round.special || changesOnly || !steps.some(s => s.film) ? $('report').showModal() :
      digest({ people:round.people, steps, changes, likeness, title:$('verdict').textContent, last:!next, next:() => show(next), detail:() => $('report').showModal() }),`],
  ],
}
const used = new Set()
const patch = { name: 'tempo', setup(b) {
  b.onLoad({ filter: /battle_board_proto[\\/](film\.js|stage\.js|play\.mjs)$/ }, ({ path }) => {
    const name = path.split(/[\\/]/).at(-1)
    let contents = readFileSync(path, 'utf8')
    for (const [from, to] of patches[name]) {
      if (contents.split(from).length !== 2) throw Error(name + ' の差し替え位置が変わりました：' + from.slice(0, 50))
      contents = contents.replace(from, () => to)
    }
    used.add(name)
    return { contents, loader: 'js' }
  })
} }

// 素材と画面は、組み上がっている play.html から受け取り、スクリプトだけを差し替える。
const built = readFileSync(new URL('_local/battle_board_proto/play.html', origin), 'utf8')
const pictures = built.match(/"data:image\/(?:webp|png);base64,[^"]+"/g).slice(0, 12)
const lab = readFileSync(new URL('build.mjs', board), 'utf8')
const section = (from, to) => lab.slice(lab.indexOf(from), lab.indexOf(to))
if (pictures.length !== 12 || !section('function part(', 'const common')) throw Error('計画73の組み立てが変わりました。')
const copies = [new URL('_local/battle_lab/gemria-battle-tempo.html', origin), new URL('../資料類/gemria-battle-tempo.html', origin)]
const source = readFileSync(copies.find(existsSync), 'utf8')
const slash = Function('source', 'read', section('function part(', 'const common') + '\nreturn slash')(source, n => readFileSync(new URL(n, board), 'utf8'))
const { outputFiles: [script] } = await build({ entryPoints: [fileURLToPath(new URL('hand.js', board))], bundle: true, write: false, format: 'iife',
  define: { TRIAL: 'true', BOARD_IMAGES: '[' + pictures.join() + ']' },
  plugins: [patch, { name: 'lab', setup(b) { b.onResolve({ filter: /^lab-slash$/ }, () => ({ path: 'slash', namespace: 'lab' })); b.onLoad({ filter: /.*/, namespace: 'lab' }, () => ({ contents: slash })) } }] })
if (used.size !== 3) throw Error('差し替えの済んでいないファイルがあります。')
const cut = built.indexOf('\n<script>') + 1, css = readFileSync(new URL('digest.css', import.meta.url), 'utf8')
if (!cut || !built.includes('</style>')) throw Error('play.html のスクリプトの位置が変わりました。')
const page = built.slice(0, cut).replace('</style>', () => css + '</style>').replace('<title>', '<title>緩急版　') + '<script>\n' + script.text + '\n</script>\n</body>\n</html>\n'
const output = new URL('_local/session_feel_proto/', root)
mkdirSync(output, { recursive: true })
writeFileSync(new URL('battle_tempo.html', output), page)
console.log('Built _local/session_feel_proto/battle_tempo.html')
