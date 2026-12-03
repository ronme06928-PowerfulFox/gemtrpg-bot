import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const out = join(root, '_local/ui_dock_proto');
const previous = join(root, '../gemria-template-kit/prototypes/action-dock/art');
const read = (base, file) => readFileSync(join(base, file), 'utf8');
const manifest = JSON.parse(read(here, 'manifest.json'));
const { palette, icons } = manifest;

const common = read(root, 'static/css/modules/common_ui.css');
const theme = name => {
  const start = common.indexOf(`[data-theme="${name}"] {`);
  const end = common.indexOf('\n}', start);
  assert(start >= 0 && end >= 0, `Missing theme ${name}`);
  return common.slice(start, end + 2);
};
const themeCss = [theme('night'), theme('marble'), read(root, 'scripts/ui_room_proto3/setting.css')].join('\n');
const relics = read(root, 'static/js/hollow/relics.js');
const relicPath = relics.match(/const gemPath = '([^']+)'/)?.[1];
assert(relicPath, 'Missing current Hollow relic icon');

const ids = new Set();
const originals = {};
function readGrid(file, id, base = here) {
  const grid = read(base, file);
  assert(grid.includes('viewBox="0 0 24 24"') && grid.includes('stroke-width="2"'), `Grid SVG: ${id}`);
  for (const [, shape, coordinates] of grid.matchAll(/<(polygon|polyline)[^>]*points="([^"]+)"/g)) {
    const points = coordinates.split(' ').map(point => point.split(',').map(Number));
    points.forEach(([x, y], index) => {
      assert([x, y].every(value => Number.isInteger(value) && value >= 0 && value <= 24), `Grid vertex: ${id}`);
      if (shape === 'polyline' && index === 0) return;
      const [prevX, prevY] = points.at(index - 1);
      assert(x === prevX || y === prevY || Math.abs(x - prevX) === Math.abs(y - prevY), `Grid angle: ${id}`);
    });
  }
  return grid;
}

for (const { id, role, files, gem, candidates = {} } of icons) {
  assert(!ids.has(id), `Duplicate icon ${id}`);
  ids.add(id);
  assert.equal(files.c, role === 'inventory' ? files.b : files.a, `Variant C: ${id}`);
  const line = read(here, files.a);
  assert(line.includes('viewBox="0 0 32 32"'), `SVG viewBox: ${id}`);
  const pixel = JSON.parse(read(here, files.b));
  assert.equal(pixel.width, 16);
  assert.equal(pixel.height, 16);
  assert.equal(pixel.rows.length, 16);
  for (const row of pixel.rows) {
    assert.equal(row.length, 16, `Grid width: ${id}`);
    assert([...row].every(cell => cell === '.' || Object.hasOwn(palette, cell)), `Grid palette: ${id}`);
  }
  assert.equal(files.dp, files.d, `Shared grid geometry: ${id}`);
  if (gem) assert(theme('night').includes(`--gem-${gem}:`), `Missing gem token: ${gem}`);
  originals[id] = {
    line, pixel, grid: readGrid(files.d, id),
    candidates: Object.fromEntries(Object.entries(candidates).map(([key, { file }]) =>
      [key, readGrid(file, `${id}/${key}`)])),
  };
}
const dataUrl = (name, type) => `data:image/${type};base64,${readFileSync(join(previous, name)).toString('base64')}`;
const assets = {
  LOGO: dataUrl('gemuria_logo.png', 'png'),
  RUINS: dataUrl('ruins.webp', 'webp'),
  ALLY: dataUrl('ally.webp', 'webp'),
  ENEMY: dataUrl('enemy.webp', 'webp'),
};
const resolveStartCandidates = manifest.resolveStartCandidates.map(({ name, file }) => ({
  name, svg: readGrid(file, name, root),
}));
const liveDock = new Map(JSON.parse(read(root, 'static/icons/manifest.json')).icons.map(icon => [icon.id, icon]));
const explorationCandidates = manifest.explorationCandidates.map(({ id, name, designs }) => {
  assert.ok(designs.length >= 2, `At least two designs: ${id}`);
  assert.equal(designs[0].file, `static/icons/${liveDock.get(id).file}`, `First design in app: ${id}`);
  return { id, name, designs: designs.map(design => ({
    name: design.name, svg: readGrid(design.file, design.name, root),
  })) };
});
const explorationOriginals = Object.fromEntries([
  'dock-add-char-icon', 'dock-staging-icon', 'dock-quick-edit-icon', 'dock-glossary-icon',
  'dock-sound-toggle-icon', 'dock-to-exploration-btn',
].map(id => [id, readGrid(`static/icons/${liveDock.get(id).file}`, id, root)]));
const fragments = {
  ...assets,
  THEME: themeCss,
  CSS: read(here, 'preview.css'),
  DATA: JSON.stringify({ ...manifest, originals, relicPath, resolveStartCandidates,
    explorationCandidates, explorationOriginals }).replaceAll('<', '\\u003c'),
  JS: read(here, 'preview.js'),
};
const html = read(here, 'page.html').replace(/@@([A-Z]+)@@/g, (token, name) => {
  assert(Object.hasOwn(fragments, name), `Unknown placeholder ${token}`);
  return fragments[name];
});
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html, 'utf8');
console.log('wrote', join(out, 'index.html'));
