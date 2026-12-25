import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const cache = async name => JSON.parse(await read(`data/cache/${name}_cache.json`));
const [samples, skills, catalogCss, commonCss, template, layoutCss, theme, script] = await Promise.all([
  read('scripts/ui_layout_proto/sample_units.json').then(JSON.parse),
  cache('skills'),
  read('static/css/modules/master_data.css'),
  read('static/css/modules/common_ui.css'),
  read('scripts/ui_layout_proto/page.html'),
  read('scripts/ui_layout_proto/page.css'),
  read('typst_manual/manual_theme.typ'),
  read('scripts/ui_layout_proto/page.js'),
]);

const plain = value => String(value ?? '').replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1');
const characters = samples.units.map(({payload}) => ({
  name: payload.name,
  sides: [payload.allow_ally && '味方', payload.allow_enemy && '敵'].filter(Boolean),
  status: [['HP', payload.hp], ['MP', payload.mp]].map(([label, value]) => ({label, value, max: value})),
  params: payload.params,
  skills: payload.skills.map(({id, name}) => ({id, name: name || skills[id]?.デフォルト名称 || id})),
}));

// Repeat the sample set to exercise scroll restoration and role filtering.
const units = Array.from({ length: 8 }, (_, copy) => characters.map((row, index) => ({
  ...row,
  id: `U-${String(copy * characters.length + index + 1).padStart(3, '0')}`,
  name: copy ? `${row.name} ${String(copy + 1).padStart(2, '0')}` : row.name,
  kind: 'ユニット',
  staff: copy >= 6,
}))).flat();
const master = Object.entries(skills).map(([id, row], index) => ({
  id, name: row['デフォルト名称'], kind: 'スキル', type: row['属性'],
  category: row['分類'], distance: row['距離'],
  power: row['基礎威力'], dice: row['ダイス威力'],
  effect: plain(row['発動時効果']), cost: plain(row['コスト']), note: plain(row['特記']),
  review: /^P[sbp]-/.test(id),
  author: ['制作者A', '制作者B', '制作者C'][index % 3],
  revision: index % 4 + 1,
}));

const unitNames = new Map(samples.units.map(({entry_id, payload}) => [entry_id, payload.name]));
const formations = new Map(samples.formations.map(({entry_id, payload}) => [entry_id, payload]));
const members = id => (formations.get(id)?.members || []).flatMap(({unit_id, count}) =>
  Array(count).fill(unitNames.get(unit_id)));
const emptyFields = {status: [], params: [], skills: []};
for (const [id, payload] of formations) {
  const side = payload.type === 'ally' ? '味方' : '敵';
  units.push({...emptyFields, id, name: payload.name, kind: '編成', sides: [side], groups: {[side]: members(id)}});
}
for (const {entry_id, payload} of samples.stages) {
  units.push({...emptyFields, id: entry_id, name: payload.name, kind: 'ステージ', sides: [],
    groups: {味方: members(payload.ally_formation_id), 敵: members(payload.enemy_formation_id)}});
}

const catalogCaches = [
  ['用語', 'glossary_catalog'], ['バフ', 'buff_catalog'], ['アイテム', 'items'],
  ['特殊パッシブ', 'passives'], ['輝化スキル', 'radiance_skills'], ['召喚テンプレート', 'summon_templates'],
];
const extraRows = await Promise.all(catalogCaches.map(async ([kind, file]) =>
  Object.entries(await cache(file)).map(([id, row]) => ({
    id, kind, name: row.display_name || row.name || row.baseName || id,
    effect: plain(row.description || row.long || row.short),
  }))));
master.push(...extraRows.flat());

const gemBlock = theme.split('#let gems = (')[1].split('\n)')[0];
const gems = [...gemBlock.matchAll(/shape: "([^"]+)", name: "([^"]+)", main: rgb\("([\da-f]+)"\), light: rgb\("([\da-f]+)"\)/g)]
  .map(([, shape, name, main, light]) => ({ shape, name, main: '#' + main, light: '#' + light }));
// 淡い面は、宝石の濃い色を紙の地（ひな形の --ui-bg）に16%混ぜて作る。
const PAPER = '#f7efdd';
const mix = (color, paper, rate) => '#' + [1, 3, 5].map(at => Math.round(
  parseInt(color.slice(at, at + 2), 16) * rate + parseInt(paper.slice(at, at + 2), 16) * (1 - rate),
).toString(16).padStart(2, '0')).join('');
const gemTokens = gems.map((gem, index) => `--gem-${index}: ${gem.main}; --gem-soft-${index}: ${mix(gem.main, PAPER, .16)};`).join('\n');
const skillBadges = {
  斬撃: {bg: '#daeaf8', color: '#1a5276'}, 打撃: {bg: '#fde8cc', color: '#a04000'}, 貫通: {bg: '#fadbd8', color: '#922b21'},
  物理: {bg: '#e8daef', color: '#6c3483'}, 魔法: {bg: '#d6eaf8', color: '#1a4d7a'}, 補助: {bg: '#d5f5e3', color: '#1d6a3a'},
  近接: {bg: '#ebe6e0', color: '#5d4037'}, 遠隔: {bg: '#d0f0f5', color: '#00695c'},
  '広域-個別': {bg: '#efefef', color: '#555'}, '広域-合算': {bg: '#e8e8e8', color: '#333'},
};
const sideBadges = {
  ally: {bg: '#e6f2ff', color: '#245f9b'},
  enemy: {bg: '#ffebea', color: '#9b342f'},
};

const tokens = [
  commonCss.match(/:root\s*\{([^}]+)\}/)[1],
  ...catalogCss.matchAll(/^\s*(--cat-[^;]+;)/gm),
].map(value => Array.isArray(value) ? value[1] : value).join('\n');
const data = JSON.stringify({ units, master, skillBadges, sideBadges }).replaceAll('<', '\\u003c');
const html = template.replace('<!--STYLE-->', () => `<style>:root {${tokens}\n${gemTokens}}\n${layoutCss}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>const DATA = ${data};\n${script}</script>`);
const output = new URL('_local/ui_layout_proto/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html, 'utf8');
console.log('Built _local/ui_layout_proto/index.html');
