// 間隔の段階（UI 基盤計画 §7.7）の試作を /_local/ui_spacing_proto/ に作る。本番のバンドルには入らない。
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const [source, page, frame, scale, contrast, app, pins, relics, shop] = await Promise.all([
  read('scripts/ui_spacing_proto/page.html'),
  read('scripts/ui_spacing_proto/page.js'),
  read('scripts/ui_spacing_proto/frame.css'),
  read('scripts/ui_spacing_proto/scale.css'),
  read('scripts/ui_spacing_proto/contrast.css'),
  read('static/dist/app.bundle.css'),
  read('static/js/hollow/pins.js'),
  read('static/js/hollow/relics.js'),
  read('static/js/hollow/shop.js'),
]);
// 本物の描画コードが使う外の関数のうち、店の画面に要る物だけを置く。
const stub = `const currentUserId = 'host';
window.CatalogWorkspaceParts = {h: value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')};`;
const html = source
  .replace('<!--STYLE-->', () => `<style>${app.replaceAll('/static/', '../../static/')}</style>
<style>${frame}\n${scale}\n${contrast}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>\n${[stub, pins, relics, shop, page].join('\n')}</script>`);
const output = new URL('_local/ui_spacing_proto/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html, 'utf8');
console.log('Built _local/ui_spacing_proto/index.html');
