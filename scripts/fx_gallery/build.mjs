import { effectSamples } from './samples.mjs';
import { gemSounds } from './sounds.mjs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = relative => readFile(path.join(root, relative), 'utf8');
const sounds = {};
const soundDir = process.env.GALLERY_SOUND_DIR || path.join(root, '_local/sound_lab');
for (const file of new Set(Object.values(gemSounds).flat().map(note => note.file))) {
  let bytes;
  try {
    bytes = await readFile(path.join(soundDir, file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    continue;
  }
  if (bytes.length > 60_000) throw new Error(`${file}: 60 KB を超えています`);
  sounds[file] = `data:audio/ogg;base64,${bytes.toString('base64')}`;
}
const assets = {};
for (const file of new Set(effectSamples.map(sample => sample.params.image).filter(Boolean))) {
  assets[file] = `data:image/png;base64,${(await readFile(path.join(root, file))).toString('base64')}`;
}
const result = await build({
  entryPoints: [path.join(root, 'scripts/fx_gallery/gallery.js')], bundle: true,
  format: 'iife', write: false, target: 'es2020', charset: 'utf8',
  minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false,
  define: { __GALLERY_ASSETS__: JSON.stringify(assets),
    __GALLERY_SOUNDS__: JSON.stringify(sounds) },
});
const index = await read('static/index.html');
const fonts = index.match(/<link[^>]+href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g).join('\n');
const script = source => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`;
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ジェムリア · 演出の一覧</title>${fonts}
<style>${(await read('static/css/modules/common_ui.css')).match(/^:root \{[^}]*--ui-fx-damage:[^}]*\}/m)[0]}\n${await read('static/css/modules/motion_fx.css')}\n${await read('static/css/modules/hidden_passive.css')}
${await read('scripts/fx_gallery/gallery.css')}</style></head>
<body><header><p class="eyebrow">GEMLIA / MOTION STUDIES</p><h1>演出の一覧</h1>
<p>光、数字、結晶。時刻を動かして、ひとつずつ確かめる。</p>
<nav><a href="#effects">演出単体 · ${new Set(effectSamples.map(sample => sample.effect)).size}</a><a href="#hidden-passive">伏せたパッシブ</a></nav>
<p class="guide">つまみで停止・コマのクリックで移動。段階と見本を切り替えて比較できます。</p></header>
<main><section id="effects"><h2>演出単体 <small>EFFECT LIBRARY</small></h2><div class="cards"></div></section>
<section id="hidden-passive"><h2>伏せたパッシブ</h2>
<div class="gallery-passive-case"><div class="gallery-passive-token" aria-hidden="true">◆<span class="new-passive-badge" hidden>New!!</span></div>
<div class="gallery-passive-card" aria-live="polite"></div>
<div><label>演出 <select data-passive-level><option value="light">軽め</option><option value="normal" selected>通常</option><option value="rich">派手</option></select></label>
<button type="button" data-passive-preview>明かす</button> <button type="button" data-passive-end>ラウンド終了</button></div></div>
</section></main>
<footer>本番と同じ演出定義を使用 · Google Fonts 以外の読み込みなし</footer>
${script((await read('static/js/fx/fx_core.js')) + (await read('static/js/fx/hidden_passive_fx.js')))}
${script(await read('static/js/fx/fx_effects.js'))}
${script(result.outputFiles[0].text)}
</body></html>\n`;
const bytes = Buffer.byteLength(html);
if (bytes > 2 * 1024 * 1024) throw new Error(`HTMLが2MBを超えています: ${bytes} bytes`);
const output = path.join(process.env.GALLERY_OUTPUT_DIR || path.join(root, '_local/fx_gallery'), 'fx_gallery.html');
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, html, 'utf8');
console.log(`${output}\n${bytes.toLocaleString('en-US')} bytes (${(bytes / 1024 / 1024).toFixed(3)} MiB)`);
