from tests.test_motion_fx_frontend import ROOT, _run_node


def test_gem_sound_is_a_small_local_mp3():
    _run_node(r"""
const context = { Audio: class { load() {} }, console };
context.window = context;
context.addEventListener = () => {};
context.document = makeDocument();
vm.createContext(context);
vm.runInContext(fs.readFileSync('static/js/sound_fx.js', 'utf8'), context);
assert.equal(context.SoundFx.effectSources['gem-blessing'], '/static/audio/gem-blessing.mp3');
""")
    size = (ROOT / "static/audio/gem-blessing.mp3").stat().st_size
    assert 30_000 <= size <= 60_000


def test_named_sound_uses_the_audio_clock_and_falls_back_while_decoding():
    _run_node(r"""
(async () => {
  const played = [], ready = [], pans = [], queued = new Map(), unlock = new Map(), visibility = new Map();
  const sources = [], gains = [];
  let loads = 0, nextTimer = 0;
  class AudioContext {
    state = 'running';
    currentTime = 4.2;
    destination = {};
    getOutputTimestamp() { return { contextTime: 4.19, performanceTime: 1000 }; }
    decodeAudioData() { return new Promise(resolve => ready.push(resolve)); }
    createGain() {
      const node = { gain: { value: null }, connect() {}, disconnect() {} };
      gains.push(node);
      return node;
    }
    createStereoPanner() {
      const node = { pan: { value: 0 }, connect() {}, disconnect() {} };
      pans.push(node);
      return node;
    }
    createBufferSource() {
      const node = { playbackRate: { value: 1 }, connect() {}, disconnect() {}, start(when) { this.when = when; },
        stop() { this.stopped = true; } };
      sources.push(node);
      return node;
    }
  }
  class Audio {
    constructor(src) { this.src = src; this.paused = true; }
    load() {}
    pause() { this.paused = true; }
    addEventListener() {}
    removeEventListener() {}
    async play() { this.paused = false; played.push([this.src, this.volume]); }
  }
  const context = {
    Audio, AudioContext, console, document: makeDocument(),
    performance: {now: () => 1000},
    fetch: async () => { loads++; return {ok: true, arrayBuffer: async () => new ArrayBuffer(1)}; },
    setTimeout: (callback, ms) => { queued.set(++nextTimer, {callback, ms}); return nextTimer; },
    clearTimeout: id => queued.delete(id),
    localStorage: {getItem: () => null, setItem() {}},
  };
  context.window = context;
  context.addEventListener = (name, fn) => unlock.set(name, fn);
  context.document.addEventListener = (name, fn) => visibility.set(name, fn);
  vm.runInNewContext(fs.readFileSync('static/js/sound_fx.js', 'utf8'), context);
  const sound = context.SoundFx;
  assert.equal(sound.getSettings().volume, 0.55);
  assert.equal(sound.playNamed('gem-blessing'), null);
  unlock.get('pointerdown')();
  unlock.get('keydown')();
  await new Promise(setImmediate);
  assert.equal(loads, new Set(Object.values(sound.effectSources)).size);
  sound.setVolume(0.31);
  const cancelFallback = sound.playNamed('gem-blessing', 1450);
  assert.equal(queued.get(1).ms, 450);
  assert.equal(sources.length, 0);
  queued.get(1).callback();
  assert.deepStrictEqual(played, [['/static/audio/gem-blessing.mp3', 0.31]]);
  cancelFallback();
  assert.equal(queued.size, 0);
  ready.forEach(resolve => resolve({duration: 1.54}));
  await new Promise(setImmediate);
  const stop = sound.playNamed('gem-blessing', 1450);
  assert(Math.abs(sources[0].when - 4.64) < 1e-9);
  assert.equal(sources[0].stopped, undefined);
  assert.equal(gains[0].gain.value, 0.31);
  stop();
  stop();
  assert.equal(sources[0].stopped, true);
  sound.playNamed('gem-blessing', 1450);
  sound.playNamed('gem-blessing', 3050);
  sound.playNamed('gem-blessing', 4650);
  assert.equal(sources.length, 4);
  sound.setVolume(0);
  assert.equal(gains[1].gain.value, 0);
  sound.setEnabled(false);
  assert(sources.slice(1).every(source => source.stopped));
  assert.equal(sound.playNamed('gem-blessing'), null);
  sound.setEnabled(true);
  sound.playNamed('gem-blessing', 1450);
  context.document.hidden = true;
  visibility.get('visibilitychange')();
  assert.equal(sources.at(-1).stopped, true);
  assert.equal(sound.playNamed('gem-blessing'), null);
  assert.equal(sound.playNamed('toString'), null);
  // 大きさは音量設定に掛かり、音量を変えても比を保つ。
  context.document.hidden = false;
  sound.setVolume(0.5);
  sound.playNamed('cut', 9000, { gain: 0.8, rate: 1.5, pan: 0.32 });
  assert(Math.abs(gains.at(-1).gain.value - 0.4) < 1e-9);
  assert.equal(sources.at(-1).playbackRate.value, 1.5);
  assert.equal(pans.at(-1).pan.value, 0.32);
  sound.setVolume(0.25);
  assert(Math.abs(gains.at(-1).gain.value - 0.2) < 1e-9);
  sound.stopNamed();
  assert.equal(sources.at(-1).stopped, true);
})().catch(e => {console.error(e);process.exit(1)});
""")
