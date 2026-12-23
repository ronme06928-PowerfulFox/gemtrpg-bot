// PR60-24 の試作を組み立てる：node scripts/catalog_preview/pr24/build.mjs
// 本物の管理画面のコード（今の本番）に「効果から文章を作る」を重ね、/_local/catalog_preview/pr24/index.html に書く。
// 見るときは _local を配る（local-outputs）。作った文章の往復は measure.mjs で数える。
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = relative => readFile(path.join(root, relative), 'utf8');
const localPython = path.join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const python = process.env.PYTHON || (existsSync(localPython) ? localPython : 'python');
const exported = spawnSync(python, [path.join(root, 'scripts/catalog_preview/export_api.py')], {
  cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
});
if (exported.status !== 0) throw new Error(`API の書き出しに失敗: ${exported.stderr || exported.error}`);
const data = exported.stdout.trim().replace(/</g, '\\u003c');

const buildScript = await read('scripts/build_frontend.mjs');
const classic = [...buildScript.match(/CLASSIC_SCRIPTS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
const scripts = [`const skillTagNames = ${await read('data/skill_tag_names.json')};`];
for (const file of ['js/common/glossary_ui.js', 'js/common/skill_effect_text.js', 'js/legacy_globals.js', ...classic.filter(file => file.startsWith('js/master_data/'))]) scripts.push(await read(`static/${file}`));
scripts.push(await read('scripts/catalog_preview/pr24/writer.js'));
scripts.push(await read('scripts/catalog_preview/pr19/harness.js'));
scripts.push(await read('scripts/catalog_preview/pr24/overrides.js'));
const fonts = (await read('static/index.html')).match(/<link[^>]+href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g).join('\n');
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>効果から文章を作る · PR60-24 試作</title>
${fonts}
<style>${await read('static/dist/app.bundle.css')}\n${await read('scripts/catalog_preview/pr24/writer.css')}</style>
<script>const catalogNoCorrectionNotes = ${await read('data/skill_no_correction_notes.json')};
window.__PR19_DATA__ = ${data};</script>
</head><body>
${scripts.map(source => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n')}
</body></html>
`;
const out = path.join(root, '_local/catalog_preview/pr24');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'index.html'), html, 'utf8');
console.log(`${path.join(out, 'index.html')} ${Buffer.byteLength(html).toLocaleString('en-US')} bytes`);
