// 探索・戦闘の前後・ホロウの演出の試作を /_local/session_feel_proto/ に作る。本番のバンドルには入らない。
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

const root = new URL('../../', import.meta.url)
const read = path => readFile(new URL(path, root))
const uri = async (path, type) => 'data:' + type + ';base64,' + (await read(path)).toString('base64')
const pictures = await Promise.all([uri('static/images/backgrounds/暗い遺跡洞窟.webp', 'image/webp'),
  ...['男冒険者', '女冒険者', '人狼型シュラーカー', '小人型シュラーカー'].map(n => uri('static/images/characters/' + n + '.png', 'image/png'))])
const sounds = { dice: await uri('static/audio/dice-roll.mp3', 'audio/mpeg'), relic: await uri('static/audio/gem-blessing.mp3', 'audio/mpeg') }
const { outputFiles: [script] } = await build({ entryPoints: [new URL('main.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], bundle: true, write: false, format: 'esm', minify: true, charset: 'utf8',
  define: { IMAGES: JSON.stringify(pictures), SOUNDS: JSON.stringify(sounds) } })
const page = async name => (await read('scripts/session_feel_proto/' + name)).toString()
const html = (await page('page.html')).replace('/* style */', await page('page.css')).replace('/* script */', () => script.text)
const output = new URL('_local/session_feel_proto/', root)
await mkdir(output, { recursive: true })
await writeFile(new URL('index.html', output), html)
console.log('Built _local/session_feel_proto/index.html')
