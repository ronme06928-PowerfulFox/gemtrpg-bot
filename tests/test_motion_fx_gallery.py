"""計画56: 本番の演出の定義をそのまま使う単体HTML。"""
import json
import os
import re
import subprocess
from html.parser import HTMLParser

import pytest

from tests.test_motion_fx_frontend import ROOT, _run_node


def test_gem_audition_table_uses_file_cues_in_comparison_order():
    _run_node(r"""
(async () => {
  const { gemSounds } = await import('./scripts/fx_gallery/sounds.mjs');
  assert.deepStrictEqual(gemSounds, JSON.parse(JSON.stringify(gemSounds)));
  assert.deepStrictEqual(Object.keys(gemSounds), ['C1', 'S1', 'S2', 'S3']);
  for (const [id, notes] of Object.entries(gemSounds)) {
    assert.deepStrictEqual(notes, [{t: .06, file: id.toLowerCase() + '.ogg', gain: 1, rate: 1}]);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
""")


def test_gallery_samples_cover_exactly_the_registered_effects_and_variants():
    _run_node(r"""
(async () => {
  const { effectSamples } = await import('./scripts/fx_gallery/samples.mjs');
  const context = {};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('static/js/fx/fx_core.js', 'utf8'), context);
  const defined = [], define = context.Fx.define;
  context.Fx.define = (name, def) => { defined.push(name); define(name, def); };
  vm.runInContext(fs.readFileSync('static/js/fx/fx_effects.js', 'utf8'), context);
  assert.deepStrictEqual([...new Set(effectSamples.map(s => s.effect))].sort(), defined.sort());
  assert.strictEqual(new Set(effectSamples.map(s => s.id)).size, effectSamples.length);
  for (const sample of effectSamples) assert.ok(sample.label && ['light','normal','rich'].includes(sample.level));
  for (const known of [true, false]) assert.ok(effectSamples.some(s => s.effect === 'chat-dice' && !!s.params.range === known));
})().catch(e => { console.error(e); process.exitCode = 1; });
""")


class ResourceParser(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in {"src", "href"} and value:
                assert value.startswith(("data:", "#", "https://fonts.googleapis.com", "https://fonts.gstatic.com")), value


@pytest.fixture(scope="module")
def gallery_page(tmp_path_factory):
    sound_dir = tmp_path_factory.mktemp('gallery-sounds')
    output_dir = tmp_path_factory.mktemp('gallery-html')
    for name in ('c1', 's1', 's2', 's3'):
        (sound_dir / f'{name}.ogg').write_bytes(b'OggS test sound')
    result = subprocess.run(
        ["node", "scripts/fx_gallery/build.mjs"], cwd=ROOT,
        capture_output=True, text=True, encoding="utf-8", timeout=120,
        env={**os.environ, "GALLERY_SOUND_DIR": str(sound_dir), "GALLERY_OUTPUT_DIR": str(output_dir)},
    )
    assert result.returncode == 0, result.stderr
    return output_dir / 'fx_gallery.html'


def test_gallery_build_is_one_self_contained_html_under_2mb(gallery_page):
    output = gallery_page.parent
    assert sorted(p.name for p in output.iterdir()) == ["fx_gallery.html"]
    page = gallery_page
    assert page.stat().st_size <= 2 * 1024 * 1024
    html = page.read_text(encoding="utf-8")
    ResourceParser().feed(html)
    for url in re.findall(r"url\(\s*['\"]?([^)'\"\s]+)", html):
        assert not url.startswith(("http:", "https:", "/", "./", "../")), url
    assert '<script type="module"' not in html
    assert "fx_player.js" not in html
    assert "localStorage" not in html
    assert html.count('data:audio/ogg;base64,') == 4
    assert html.count('<script>') == 3


def test_built_page_mounts_all_cards_seeks_remounts_and_plays_without_file_reads(gallery_page):
    # ブラウザがfile://を拒否する環境でも、完成したHTMLの3つのscriptをそのまま実行する。
    # レイアウト・フォントの視覚確認の代わりにはしない。
    _run_node(f'const galleryPath = {json.dumps(str(gallery_page))};\n' + r"""
const page = fs.readFileSync(galleryPath,'utf8');
const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const doc = makeDocument();
const all = [];
const originalCreate = doc.createElement;
function matches(node, selector) {
  const anchor = selector.match(/\[data-anchor="([^"]+)"\]/);
  if (anchor && node.dataset.anchor !== anchor[1]) return false;
  const attr = selector.match(/\[data-actor-id="([^"]+)"\]/);
  if (attr && node.dataset.actorId !== attr[1]) return false;
  const simple = selector.replace(/\[[^\]]+\]/g,'');
  const classes = [...simple.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
  if (!classes.every(c => (node.className||node.attributes.class||'').split(' ').includes(c))) return false;
  const tag = simple.match(/^\w+/)?.[0];
  if (tag && node.tagName !== tag) return false;
  if (simple.startsWith('#') && node.id !== simple.slice(1)) return false;
  return true;
}
function descendants(node) { return node.children.flatMap(child => [child,...descendants(child)]); }
function query(node, selector) {
  const parts = selector.split(' ');
  return descendants(node).find(candidate => {
    if (!matches(candidate,parts.at(-1))) return false;
    let ancestor = candidate.parentNode;
    for (let i=parts.length-2; i>=0; i--) {
      while (ancestor && !matches(ancestor,parts[i])) ancestor=ancestor.parentNode;
      if (!ancestor) return false;
      ancestor=ancestor.parentNode;
    }
    return true;
  });
}
doc.createElement = tag => {
  const node = originalCreate(tag);
  all.push(node);
  node.dataset = {};
  node.events = {};
  node.addEventListener = (name,handler) => { node.events[name]=handler; };
  node.append = (...children) => children.forEach(child => node.appendChild(child));
  node.replaceChildren = (...children) => {node.children=[];node.append(...children);};
  node.classList.toggle = (name,on) => {
    if(on) node.classList.add(name);
    else node.className=node.className.split(' ').filter(c=>c!==name).join(' ');
  };
  node.querySelector = selector => query(node,selector);
  Object.defineProperty(node,'offsetWidth',{get:()=>parseFloat(node.style.width)||320});
  node.getBoundingClientRect = () => ({left:0,top:0,width:node.offsetWidth,height:parseFloat(node.style.height)||280});
  return node;
};
doc.createTextNode = text => { const n=doc.createElement('text');n.textContent=text;return n; };
doc.createElementNS = (_,tag) => doc.createElement(tag);
doc.body = doc.createElement('body');
doc.documentElement = {clientWidth:375};
for (const id of ['effects']) {
  const section=doc.createElement('section');section.id=id;
  const cards=doc.createElement('div');cards.className='cards';section.append(cards);doc.body.append(section);
}
doc.querySelector = selector => query(doc.body,selector);
doc.getElementById = id => all.find(node => node.id === id);
let now=0,raf,audioContexts=0;
const voices=[], masterLevels=[];
class AudioContext {
  constructor() { audioContexts++; }
  get state() { return 'running'; }
  get currentTime() { return now/1000; }
  createGain() {
    return {connect(){}, disconnect(){}, gain:{
      setValueAtTime(value){ masterLevels.push(value); }, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){}
    }};
  }
  decodeAudioData(bytes) { assert.ok(bytes.byteLength > 4); return Promise.resolve({duration: 1.5}); }
  createBufferSource() {
    const voice={connect(){},disconnect(){},playbackRate:{},starts:[],stops:[],
      start(t){ this.starts.push(t); }, stop(t){ this.stops.push(t); }};
    voices.push(voice);
    return voice;
  }
}
const context={document:doc,console,AudioContext,atob,performance:{now:()=>now},requestAnimationFrame:callback=>{raf=callback;},addEventListener:()=>{}};
context.window=context;
vm.createContext(context);
for (const script of scripts) vm.runInContext(script,context);
const cards=all.filter(node=>node.className.split(' ').includes('gallery-card'));
assert.strictEqual(cards.length,4);
for (const card of cards) {
  assert.strictEqual(Boolean(card.querySelector('.sound-choice')), card.dataset.effect==='gem-blessing');
  assert.strictEqual(Boolean(card.querySelector('.sound-volume')), card.dataset.effect==='gem-blessing');
  assert.strictEqual(Boolean(card.querySelector('.sound-repeat')), card.dataset.effect==='gem-blessing');
  const stage=card.querySelector('.stage-host').children[0];
  assert.ok(descendants(stage).some(node=>node.className.split(' ').includes('fx-root')));
  assert.ok(card.querySelector('.filmstrip').children.length>=4);
  const seek=card.querySelector('.seek'), clock=card.querySelector('.clock');
  seek.value='0.2';seek.events.input();
  assert.ok(clock.value.startsWith('0.20'));
  if(card.dataset.effect==='chat-dice') assert.strictEqual(stage.querySelector('.chat-total').style.visibility,'hidden');
  const shot=snapshot(stage);
  seek.value='0.5';seek.events.input();seek.value='0.2';seek.events.input();
  assert.strictEqual(snapshot(stage),shot);
  const level=card.querySelector('.level');level.value='rich';level.events.change();
  assert.strictEqual(card.dataset.level,'rich');
  assert.notStrictEqual(card.querySelector('.stage-host').children[0],stage);
  card.querySelector('.filmstrip').children[0].events.click();
  assert.ok(clock.value.startsWith('0.00'));
  card.querySelector('.play').events.click();now+=100;raf(now);
  assert.ok(clock.value.startsWith('0.10'));
  card.querySelector('.pause').events.click();now+=100;raf(now);
  assert.ok(clock.value.startsWith('0.10'));
  const end=Number(seek.max);
  seek.value=String(end);seek.events.input();
  card.querySelector('.loop').checked=true;
  card.querySelector('.play').events.click();now+=end*1000+200;raf(now);
  assert.ok(clock.value.startsWith('0.20'));
  card.querySelector('.pause').events.click();
  const select=card.querySelector('.sample');
  if(select) {
    select.value=select.children.at(-1).value;select.events.change();
    assert.strictEqual(card.dataset.sample,select.value);
  }
}
(async () => {
const gem=cards.find(card=>card.dataset.effect==='gem-blessing');
const playSound=gem.querySelector('.play').events.click;
const pauseSound=gem.querySelector('.pause').events.click;
const choice=gem.querySelector('.sound-choice'), volume=gem.querySelector('.sound-volume');
const sample=gem.querySelector('.sample'), seekSound=gem.querySelector('.seek');
const setSeek=value=>{seekSound.value=String(value);seekSound.events.input();};
const selectSound=value=>{choice.value=value;choice.events.change();};
const advance=ms=>{now+=ms;raf(now);};
const lastVoice=()=>voices.at(-1);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);
assert.strictEqual(audioContexts,0);
assert.strictEqual(Number(volume.value),.55);
assert.deepStrictEqual(choice.children.map(option=>option.value), ['off','C1','S1','S2','S3']);
sample.value='gem-full';sample.events.change();
setSeek(0); await playSound(); pauseSound();
assert.strictEqual(voices.length,0);
selectSound('C1');
setSeek(0); await playSound();
assert.strictEqual(voices.length,1);
assert.ok(masterLevels.includes(.55));
close(lastVoice().starts[0],now/1000+.06);
pauseSound(); assert.strictEqual(lastVoice().stops.length,1);
setSeek(.07); await playSound(); assert.strictEqual(voices.length,1);
setSeek(0); await playSound(); setSeek(.02);
assert.strictEqual(lastVoice().stops.length,1);
setSeek(0); await playSound(); selectSound('off');
assert.strictEqual(lastVoice().stops.length,1);
const prior=voices.length;
await playSound(); assert.strictEqual(voices.length,prior);
selectSound('S3'); sample.value='gem-band';sample.events.change();
setSeek(0); await playSound(); close(lastVoice().starts[0],now/1000+.045);
setSeek(.045); await playSound(); close(lastVoice().starts[0],now/1000);
pauseSound();
sample.value='gem-full';sample.events.change();
gem.querySelector('.loop').checked=true;
const startCount=voices.length;
await gem.querySelector('.sound-repeat').events.click();
assert.strictEqual(voices.length,startCount+1);
for(let i=2;i<=5;i++) {
  advance(1600); advance(1950);
  assert.strictEqual(voices.length,startCount+i-1);
  advance(50);
  assert.strictEqual(voices.length,startCount+i);
}
advance(3601);
assert.strictEqual(voices.length,startCount+5);
})().catch(error => { console.error(error); process.exitCode = 1; });
for(const image of descendants(doc.body).filter(node=>node.tagName==='img')) {
  assert.ok(!image.attributes.src || String(image.src || image.attributes.src).startsWith('data:'),'image must be embedded');
}
assert.ok(!snapshot(doc.body).includes('NaN'));
""")
