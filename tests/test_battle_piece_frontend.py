"""盤面の駒（計画73 73-1）。絵の見分けと、足元の情報の更新を確かめる。"""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]

# 駒が使う分だけの DOM。文字は textContent だけで入り、HTML として読む口を持たない。
SETUP = r"""
import assert from 'node:assert/strict';
class El {
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
  dispatchEvent() {}
  constructor(tag) {
    this.tagName = tag; this.children = []; this.dataset = {}; this.attributes = {}; this.text = ''; this.className = '';
    this.vars = {};
    this.style = { setProperty: (k, v) => { this.vars[k] = v; }, removeProperty: k => { delete this.vars[k]; } };
    const names = () => new Set(this.className.split(' ').filter(Boolean));
    const save = set => { this.className = [...set].join(' '); };
    this.classList = {
      add: n => save(names().add(n)), remove: n => { const s = names(); s.delete(n); save(s); },
      contains: n => names().has(n),
      toggle: (n, on) => on ? this.classList.add(n) : this.classList.remove(n),
    };
  }
  append(...rows) { this.children.push(...rows); }
  closest() { return null; }
  replaceChildren(...rows) { this.children = rows; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  addEventListener(name, fn) { this['on' + name] = fn; }
  animate(frames) { this.moved = Object.keys(frames); return { finished: Promise.resolve() }; }
  set textContent(v) { this.text = String(v); this.children = []; }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(''); }
  querySelector(sel) {
    for (const child of this.children) {
      if (sel.startsWith('.') ? child.classList.contains(sel.slice(1)) : child.tagName === sel) return child;
      const found = child.querySelector(sel);
      if (found) return found;
    }
    return null;
  }
  look() {
    return { tag: this.tagName, cls: this.className, text: this.text, vars: this.vars, data: this.dataset,
      attributes: this.attributes, title: this.title, src: this.src, children: this.children.map(c => c.look()) };
  }
}
globalThis.window = {};
const drawing = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
globalThis.document = { createElement: tag => Object.assign(new El(tag), tag === 'canvas' && { getContext: () => drawing, toDataURL: () => 'data:image/webp;base64,AA' }), addEventListener() {} };
await import('./static/portrait_maker/figure.js');
await import('./static/portrait_maker/scene.js');
const { pieceView, createPiece, updatePiece, critical } = await import('./static/js/battle/board/piece.js');
const { transparentEdge, opaqueBounds, portraitOf } = await import('./static/js/battle/board/portrait.js');
const base = { id: 'a', name: 'リオ', hp: 40, maxHp: 40, mp: 20, maxMp: 20, states: [{ name: 'FP', value: 3 }] };
const draw = (char, side = 'ally', fresh = false) => {
  const el = createPiece(char.id);
  updatePiece(el, pieceView(char, side, fresh));
  return el;
};
const hp = el => el.querySelector('.piece-hp').querySelector('.piece-number');
"""


def run(script):
    result = subprocess.run(["node", "--input-type=module", "-e", SETUP + script], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


def test_only_transparency_on_the_outer_edge_selects_a_frameless_piece():
    run(r"""
const rgba = new Uint8ClampedArray(4 * 5 * 3).fill(255);
rgba[7 * 4 + 3] = 0;
assert.equal(transparentEdge(rgba, 5, 3), false, '中の穴は使わない');
for (const i of [1, 5, 9, 12]) {
  rgba[4 * i + 3] = 0;
  assert.equal(transparentEdge(rgba, 5, 3), true);
  rgba[4 * i + 3] = 200;
  assert.equal(transparentEdge(rgba, 5, 3), false, '切り出しの端のにじみでは枠なしにしない');
  rgba[4 * i + 3] = 255;
}
const figure = new Uint8ClampedArray(4 * 6 * 5);
for (const [x, y] of [[2, 1], [3, 3]]) figure[(y * 6 + x) * 4 + 3] = 255;
assert.deepEqual(opaqueBounds(figure, 6, 5), { x: 2, y: 1, w: 2, h: 3 });
assert.equal(opaqueBounds(new Uint8ClampedArray(4 * 6 * 5), 6, 5), null);
""")


def test_pictures_become_frameless_plate_or_initial():
    run(r"""
const clear = new Uint8ClampedArray(4 * 9); clear[4 * 4 + 3] = 255;
const solid = new Uint8ClampedArray(4 * 9).fill(255);
const loads = [];
const tools = {
  load: async (url, cors) => {
    loads.push([url, cors]);
    if (url === 'missing' || (url === 'foreign' && cors)) throw new Error('blocked');
    return { url };
  },
  read: img => ({ pixels: img.url === 'cutout' ? clear : solid, w: 3, h: 3 }),
  trim: async (img, box) => `trimmed:${img.url}:${box.w}x${box.h}@${box.y}`,
};
assert.deepEqual(await portraitOf('cutout', tools), { kind: 'cutout', src: 'trimmed:cutout:1x1@1' });
assert.deepEqual(await portraitOf('solid', tools), { kind: 'plate', src: 'solid' });
assert.deepEqual(await portraitOf('foreign', tools), { kind: 'plate', src: 'foreign' }, '許可のない絵は立て札');
const { PortraitFigure } = window, made = [];
PortraitFigure.draw = async url => { made.push(url); return PortraitFigure.read(url) ? 'cutout' : url; };
const maker = '/static/portrait_maker/figure.svg#body=male&scene=';
assert.deepEqual(await portraitOf(maker + 'ruins', tools), { kind: 'plate', src: maker + 'ruins' }, '背景を選んだ工房の絵は立て札');
assert.deepEqual(await portraitOf(maker, tools), { kind: 'cutout', src: 'trimmed:cutout:1x2@0' }, '背景なしは枠なし。上の余白を残して背の差を出す');
assert.deepEqual(await portraitOf('missing', tools), { kind: 'initial' });
assert.deepEqual(await portraitOf('', tools), { kind: 'initial' });
const before = loads.length;
await portraitOf('cutout', tools);
await portraitOf('foreign', tools);
assert.equal(loads.length, before, '同じURLは読み直さない');
await portraitOf('missing', tools);
assert(loads.length > before, '失敗は覚えない');
""")


def test_a_late_picture_does_not_replace_a_newer_one():
    run(r"""
const waits = new Map();
const pictures = url => new Promise(done => waits.set(url, done));
const el = createPiece('a');
const show = image => updatePiece(el, pieceView({ ...base, image }, 'ally'), pictures);
show('old.png'); show('new.png');
waits.get('new.png')({ kind: 'plate', src: 'new.png' });
await null; await null;
waits.get('old.png')({ kind: 'cutout', src: 'old.png' });
await null; await null;
const portrait = el.querySelector('.piece-portrait');
assert.equal(portrait.dataset.kind, 'plate');
assert.equal(portrait.querySelector('img').src, 'new.png');
assert.equal(portrait.querySelector('.piece-frame').querySelector('img').src, 'new.png', '立て札は縁の中に絵を入れる');
show('');
assert.equal(portrait.dataset.kind, 'initial');
assert.equal(portrait.querySelector('img'), null);
assert.equal(portrait.textContent, 'リ');
// 頭文字は名前の変更に追従する。
updatePiece(el, pieceView({ ...base, name: 'ナギ' }, 'ally'), pictures);
assert.equal(portrait.textContent, 'ナ');
assert.equal(pieceView({ ...base, image: 'crop.png', imageOriginal: 'full.png' }, 'ally').image, 'full.png');
""")


def test_hp_number_moves_only_when_hp_changes():
    run(r"""
const el = draw(base);
const number = hp(el);
const set = changes => updatePiece(el, pieceView({ ...base, ...changes }, 'ally'));
const motion = () => ['is-hit', 'is-healed'].filter(n => number.classList.contains(n)).join();
assert.equal(motion(), '', '最初の表示では動かない');
set({ hp: 40, states: [{ name: 'FP', value: 4 }] });
assert.equal(motion(), '', '全て吸収した時は動かない');
set({ hp: 31 });
assert.equal(motion(), 'is-hit');
assert.equal(number.textContent, '31');
assert.equal(number.dataset.n, '31');
number.onanimationend({ animationName: 'piece-star' });
assert.equal(motion(), '');
set({ hp: 35 });
assert.equal(motion(), 'is-healed');
set({ hp: 20 });
assert.equal(motion(), 'is-hit', '回復の光の途中でも、減ったら揺れる');
assert.equal(critical(10, 40), true);
assert.equal(critical(11, 40), false);
assert.equal(critical(0, 40), false);
set({ hp: 11 }); assert.equal(el.classList.contains('is-low'), false);
set({ hp: 10 }); assert.equal(el.classList.contains('is-low'), true);
""")


def test_first_draw_and_updates_reach_the_same_look():
    run(r"""
const next = { ...base, name: 'リオ・改', hp: 9, mp: 4, color: '#abcdef',
  states: [{ name: 'FP', value: 7 }, { name: '出血', value: 5 }, { name: '破裂', value: 0 }],
  special_buffs: [{ name: '凝魔', count: 2 }, { name: '蓄力', count: 9, delay: 1 }] };
const updated = draw(base);
updatePiece(updated, pieceView(next, 'enemy', true));
hp(updated).onanimationend({ animationName: 'piece-star' });
assert.deepEqual(updated.look(), draw(next, 'enemy', true).look());
updatePiece(updated, pieceView(base, 'ally'));
hp(updated).onanimationend({ animationName: 'piece-star' });
assert.deepEqual(updated.look(), draw(base).look());
""")


def test_feet_show_present_values_statuses_and_side():
    run(r"""
const states = [['FP', 3], ['HP', 9], ['荊棘', 2], ['出血', 5], ['謎の弱体', -2], ['戦慄', 1]].map(([name, value]) => ({ name, value }));
const view = pieceView({ ...base, states, special_buffs: [
  { name: '凝魔', count: 2, variant: 'blood_plasma' }, { name: '凝魔', count: 1 },
  { name: '蓄力', data: { count: 4, variant: 'burst_guidance' } }] }, 'enemy');
assert.equal(view.fp, 3);
assert.deepEqual(view.statuses.map(s => [s.name, s.value, s.label || '']),
  [['出血', 5, ''], ['戦慄', 1, ''], ['荊棘', 2, ''], ['凝魔', 3, '凝魔-血漿'], ['蓄力', 4, '蓄力-誘爆'], ['謎の弱体', -2, '']]);
const el = createPiece('a');
updatePiece(el, view);
const row = el.querySelector('.piece-states');
assert.equal(row.children.length, 5);
assert.equal(row.children[4].textContent, '＋2');
assert.match(row.children[4].title, /蓄力-誘爆 4[\s\S]*謎の弱体 -2/);
assert.equal(row.children[0].querySelector('img').src, '/static/images/bleed.svg');
assert.equal(row.children[3].querySelector('img').src, '/static/images/gyoma-plasma.svg');
assert.equal(row.children[3].title, '凝魔-血漿 3');
assert.equal(row.children[3].querySelector('img').alt, '凝魔-血漿');
assert.equal(el.dataset.side, 'enemy');
assert.equal(el.querySelector('.piece-hp').textContent, '40', '最大値は出さない');
assert.equal(el.querySelector('.piece-mp').textContent, '20');
assert.equal(draw({ ...base, color: '#abcdef' }, '').vars['--team'], '#abcdef');
assert.equal('--team' in draw({ ...base, color: '#abcdef' }).vars, false);
""")


def test_names_are_written_as_plain_text():
    run(r"""
const name = '<img src=x onerror=alert(1)>';
const el = draw({ ...base, name });
assert.equal(el.querySelector('.piece-name').textContent, name);
assert.equal(el.querySelector('.piece-name').children.length, 0);
""")


def test_piece_is_dimmed_only_while_it_cannot_act():
    run(r"""
const off = buff => draw({ ...base, special_buffs: [buff] }).classList.contains('is-disabled');
for (const buff_id of ['Bu-02', 'Bu-03', 'Bu-04', 'Bu-Immobilize']) assert.equal(off({ buff_id, delay: 0, lasting: 1 }), true);
assert.equal(off({ buff_id: 'Bu-04', delay: 1, lasting: 1 }), false);
assert.equal(off({ buff_id: 'Bu-04', lasting: 0 }), false);
assert.equal(off({ buff_id: 'Bu-05', lasting: 1 }), false);
""")


def test_new_passive_mark_follows_the_round():
    run(r"""
const el = draw(base, 'ally', true);
const mark = el.querySelector('.new-passive-badge');
assert.equal(mark.textContent, 'New!!');
assert.equal(mark.attributes['aria-label'], 'パッシブが公開されました');
updatePiece(el, pieceView(base, 'ally', true));
assert.equal(el.querySelector('.new-passive-badge'), mark);
updatePiece(el, pieceView(base, 'ally', false));
assert.equal(el.querySelector('.new-passive-badge'), null);
""")


BOARD = r"""
const layer = new El('div');
layer.querySelectorAll = () => layer.children;
El.prototype.remove = function () { layer.children = layer.children.filter(c => c !== this); };
layer.appendChild = el => layer.children.push(el);
const map = Object.assign(new El('div'), { clientWidth: 1220, clientHeight: 510 });
const others = { 'game-map': new El('div'), 'map-backdrop': new El('div'), 'battle-bg-settings-btn': new El('button') };
document.querySelectorAll = selector => (selector === '#map-token-layer .map-token' ? layer.children : []);
document.getElementById = id => ({ 'map-token-layer': layer, 'map-viewport': map, ...others })[id] || null;
Object.assign(window, { isPlacedCharacter: c => Number.isInteger(c.post) && c.post >= 0,
  updateBattleRound() {}, Fx: { play: (name, { text, tone }) => floats.push([text, tone]) } });
const floats = [];
const { store } = await import('./static/js/battle/core/BattleStore.js');
const { boardPresentationCoordinator: board } = await import('./static/js/battle/core/BoardPresentationCoordinator.js');
const { renderBoard, applyStat } = await import('./static/js/battle/board/board.js');
const people = [{ ...base, type: 'ally', post: 0 }, { ...base, id: 'b', type: 'enemy', post: 1 },
  { ...base, id: 'waiting', post: null }, { ...base, id: 'down', post: 2, hp: 0 }];
store.setState({ phase: 'select', round: 1, characters: people, slots: {}, intents: {} });
board.initialize();
board.subscribe(() => renderBoard());
renderBoard();
const piece = id => layer.children.find(c => c.dataset.id === id);
"""


def test_board_places_living_characters_and_removes_the_rest():
    run(BOARD + r"""
assert.deepEqual(layer.children.map(c => c.dataset.id), ['a', 'b']);
const { formation } = await import('./static/js/battle/board/formation.js');
const spots = (allies, enemies) => formation({ allies, enemies, width: 1220, height: 510 });
const at = (id, spot) => {
  assert.deepEqual([piece(id).style.left, piece(id).style.top, piece(id).style.width],
    [`${spot.x}px`, `${spot.y}px`, `${spot.w}px`]);
  assert.equal(piece(id).vars['--piece-portrait'], `${spot.portrait}px`);
};
at('a', spots(3, 2)[0]); // 倒れた3人目の枠も空けておく
at('b', spots(3, 2)[4]);
const kept = piece('a');
store.setState({ characters: [{ ...people[0], hp: 12 }], post_counts: { ally: 4, enemy: 1 } });
assert.equal(piece('b'), undefined, 'いなくなった人は、消える途中でも駒として扱わない');
assert.deepEqual(layer.children[1].moved, ['opacity', 'filter'], '戦闘中にいなくなる人は、色を失って消える');
await null; await null;
assert.deepEqual(layer.children.map(c => c.dataset.id), ['a']);
assert.equal(piece('a'), kept, '同じ人物の駒は作り直さない');
at('a', spots(4, 1)[0]);
assert.equal(hp(kept).textContent, '12');
store.setState({ characters: [{ ...people[0], hp: 12 }, { ...people[1], is_summoned: true }], post_counts: { ally: 4, enemy: 2 } });
assert.deepEqual([kept.moved, piece('b').moved], [undefined, ['opacity', 'translate', 'filter']], '戦闘中に出る人だけが動いて現れる');
map.clientWidth = 0;
renderBoard();
assert.equal(layer.children.length, 0);
map.clientWidth = 1220;
renderBoard();
at('a', spots(4, 1)[0]);
""")


def test_stat_message_updates_the_same_view_and_waits_while_frozen():
    run(BOARD + r"""
store.setState({ phase: 'ready' });
const stat = (name, new_value, old_value) => applyStat({ char_id: 'a', stat: name, new_value, old_value, max_value: 40 });
stat('HP', 31, 40);
assert.equal(hp(piece('a')).textContent, '31');
assert(hp(piece('a')).classList.contains('is-hit'));
stat('FP', 5, 3);
stat('出血', 2, 0);
assert.match(piece('a').querySelector('.piece-fp').textContent, /5/);
assert.equal(piece('a').querySelector('.piece-states').textContent, '2');
stat('出血', 0, 2);
assert.equal(piece('a').querySelector('.piece-states').textContent, '');
assert.deepEqual(floats, [['-9', 'damage'], ['FP +2', 'state-change'], ['出血 +2', 'state-change'], ['出血 -2', 'state-change']]);
stat('image', 'x', 'y');
assert.equal(floats.length, 4, '数でない更新は数字を出さない');

store.setState({ phase: 'select' });
stat('MP', 1, 3);
assert.equal(floats.length, 4, '戦闘の間は、駒の上に数字を出さない');
board.freeze('resolve-flow');
stat('HP', 8, 31);
assert.equal(hp(piece('a')).textContent, '31', '演出中は描き替えない');
board.release('resolve-flow');
assert.equal(hp(piece('a')).textContent, '8', '固定を解いたら最新になる');
board.destroy();
""")


def test_portrait_record_is_read_and_scene_is_laid_behind():
    run(r"""
const { PortraitFigure, PortraitScene } = window, { fields, initial, read, url } = PortraitFigure;
const look = { ...initial, body: 1, outfit: 3, cloth: '#34487e', ears: 0, tail: 0, weapon: 1, scene: 1 };
assert.deepEqual(read(url(look)), look, '記録から同じ姿に戻る');
assert.match(url(look), /^\/static\/portrait_maker\/figure\.svg#[\w=&-]+$/);
const start = url(look).split('#')[0] + '#';
assert.deepEqual(read(start), initial, '欠けた項目は初めの姿');
assert.deepEqual(read(start + 'outfit=none&dye=red&body=male&other=1&dye="'), { ...initial, body: 1 }, '知らない値は使わない');
for (const other of ['', undefined, null, 'https://example.test/a.webp#body=male']) assert.equal(read(other), null);

const img = new El('img');
PortraitScene.show(img, url(look));
assert.equal(img.src, url(look));
assert.match(img.style.background, /scene-ruins\.webp/);
PortraitScene.show(img, 'a.webp');
assert.equal(img.style.background, '', '工房の絵でなければ重ねない');
assert.match(PortraitScene.of(url(initial)), /^url\(data:image/);
assert.equal(PortraitScene.of(url({ ...look, scene: 2 })), '');
assert.equal(PortraitScene.attr('a.webp'), '');
assert.match(PortraitScene.attr(url(look)), /^ style="background:url\([^"]+"$/);
""")
