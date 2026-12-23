// 効果文を①②ごとに括る表示の試作を /_local/skill_effect_proto/ に作る。本番のバンドルには入らない。
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parse } from './effect_blocks.mjs';

const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const [page, style, blocks, script, theme, cache] = await Promise.all([
  read('scripts/skill_effect_proto/page.html'), read('scripts/skill_effect_proto/page.css'),
  read('scripts/skill_effect_proto/effect_blocks.mjs'), read('scripts/skill_effect_proto/page.js'),
  read('static/css/modules/book_theme_overrides.css'), read('data/cache/skills_cache.json'),
]);
const all = Object.values(JSON.parse(cache));

// 全部の技で、括った後に文が欠けていないかを確かめる。
const plain = text => text.replace(/[\s\n]/g, '');
let split = 0;
for (const skill of all) {
  const rows = parse(skill.発動時効果 || '');
  if (rows.length > 1) split += 1;
  const back = rows.map(row => row.source).join('');
  if (plain(back) !== plain(skill.発動時効果 || '')) throw new Error(`${skill.スキルID}: 文が欠けています`);
}
const ids = ['Pb-05', 'Ps-04', 'Pp-13', 'Ms-09', 'Mp-08', 'Mb-13', 'E-13', 'E-23'];
const skills = ids.map(id => all.find(skill => skill.スキルID === id));
const html = page.replace('<!--STYLE-->', () => `<style>${theme}\n${style}</style>`)
  .replace('<!--SCRIPT-->', () => `<script type="module">\n${blocks.replaceAll('export ', '')}\nconst SKILLS = ${JSON.stringify(skills)};\n${script}</script>`);
const output = new URL('_local/skill_effect_proto/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html, 'utf8');
console.log(`Built _local/skill_effect_proto/index.html（${all.length}件を確認、区切りが2つ以上は${split}件）`);
