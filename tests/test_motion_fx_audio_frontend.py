from tests.test_motion_fx_frontend import ROOT, _run_node


def test_gem_sound_is_a_small_local_mp3():
    _run_node(r"""
const context = { Audio: class { load() {} }, console };
context.window = context;
context.addEventListener = () => {};
context.document = makeDocument();
vm.createContext(context);
vm.runInContext(fs.readFileSync('static/js/sound_fx.js', 'utf8'), context);
assert.equal(String(context.SoundFx.effectSources['gem-blessing']), '/static/audio/gem-blessing.mp3');
""")
    size = (ROOT / "static/audio/gem-blessing.mp3").stat().st_size
    assert 30_000 <= size <= 60_000


def test_named_sound_uses_the_audio_clock_and_falls_back_while_decoding():
    _run_node(r"""
(async () => {
  const played = [], ready = [], pans = [], queued = new Map(), unlock = new Map(), visibility = new Map();
  const sources = [], gains = [], shapers = [];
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
    createWaveShaper() {
      const node = { curve: null, connect() {} };
      shapers.push(node);
      return node;
    }
    createStereoPanner() {
      const node = { pan: { value: 0 }, connect() {}, disconnect() {} };
      pans.push(node);
      return node;
    }
    createBufferSource() {
      const node = { connect() {}, disconnect() {}, start(when) { this.when = when; },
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
  assert.equal(loads, new Set(Object.values(sound.effectSources).flat()).size);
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
  const [entry, master, first] = gains;   // 合流・全体の音量・1音ごとの大きさ
  assert.equal(master.gain.value, 0.31);
  assert.equal(first.gain.value, 1);
  stop();
  stop();
  assert.equal(sources[0].stopped, true);
  sound.playNamed('gem-blessing', 1450);
  sound.playNamed('gem-blessing', 3050);
  sound.playNamed('gem-blessing', 4650);
  assert.equal(sources.length, 4);
  sound.setVolume(0);
  assert.equal(master.gain.value, 0);
  assert.equal(await sound.playDiceRoll({force: true}), false);   // 音量0では、ダイスの音も鳴らさない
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
  // 音ごとの大きさは変えず、音量設定は全体へ1か所で掛ける。
  context.document.hidden = false;
  sound.setVolume(0.5);
  sound.playNamed('cut', 9000, { gain: 0.8, pan: 0.32 });
  assert.equal(gains.at(-1).gain.value, 0.8);
  assert.equal(master.gain.value, 0.5);
  assert.equal(pans.at(-1).pan.value, 0.32);
  sound.setVolume(0.25);
  assert.equal(gains.at(-1).gain.value, 0.8);
  assert.equal(master.gain.value, 0.25);
  sound.stopNamed();
  assert.equal(sources.at(-1).stopped, true);

  // 重なりの山だけを丸める。1音の大きさ（0.7まで）はそのまま通し、どれだけ重なっても1を超えない。
  assert.equal(shapers.length, 1);
  const { curve } = shapers[0], span = 1 / entry.gain.value;
  const through = x => curve[Math.round((x / span + 1) / 2 * (curve.length - 1))];
  for (const x of [0, 0.25, -0.5, 0.6875]) assert(Math.abs(through(x) - x) < 0.005, String(x));
  assert(through(1.5) > 0.9 && through(span) <= 1 && through(-span) >= -1);
  curve.forEach((y, i) => assert(!i || y >= curve[i - 1]));

  // 同じ音は2つまで。全部で8つを超える時は、いちばん小さい音が譲る。
  const count = () => sources.filter(source => source.when > 100 && !source.stopped).length;
  const late = 200000, names = ['roll', 'reroll', 'rise', 'cut', 'sweep', 'swing', 'blow', 'rush'];
  assert(sound.playNamed('cut', late) && sound.playNamed('cut', late));
  assert.equal(sound.playNamed('cut', late), null);
  sound.stopNamed();
  names.forEach((name, i) => assert(sound.playNamed(name, late, { gain: 0.3 + i / 10 })));
  assert.equal(count(), 8);
  const quietest = sources.at(-8);
  assert.equal(sound.playNamed('thrust', late, { gain: 0.2 }), null);
  assert.equal(quietest.stopped, undefined);
  assert(sound.playNamed('thrust', late, { gain: 0.9 }));
  assert.equal(quietest.stopped, true);
  assert.equal(count(), 8);
  assert(sound.playNamed('gem-blessing', late + 5000));   // 重ならない時刻なら数えない

  // 素材が何種類かある音は、番号の順に鳴らし分ける。
  sound.stopNamed();
  sound.effectSources.set = ['a', 'b', 'c'];
  unlock.get('pointerdown')();
  await new Promise(setImmediate);
  ready.slice(-3).forEach((resolve, i) => resolve({duration: 0.1, i}));
  await new Promise(setImmediate);
  const heard = [undefined, 1, 2, 3, 7].map(take => { sound.playNamed('set', late, { take }); return sources.at(-1).buffer.i; });
  assert.deepStrictEqual(heard, [0, 1, 2, 0, 1]);
})().catch(e => {console.error(e);process.exit(1)});
""")
