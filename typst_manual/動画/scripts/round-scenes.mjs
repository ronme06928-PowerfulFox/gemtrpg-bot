// 「1ラウンドの流れ」の時間割。絵コンテ（storyboard-v4.md）の順に、画面の動き・声・間を並べる。
// 一拍は「画面が変わる→落ち着く→話す→余韻」。間の考え方はF01 Part 14「間の設計」。
const REST = { settle: .4, talk: .6, notice: 1.5, topic: 1.2, scene: 1 };
const FADE = .3, PAN = .8;
export const OPENING = 2.6, CREDITS = 5;

// カメラ。盤面（1280×720）のどこを中心に、何倍で映すか。
const WHOLE = { x: 640, y: 360, zoom: 1 };
const NEAR = { x: 640, y: 315, zoom: 1.5 };    // 矢印の弧まで入る寄り
const LOW = { x: 640, y: 345, zoom: 1.5 };     // 足元に札を置く寄り
const DUEL = { x: 640, y: 394, zoom: 1 };      // 「勝利」を字幕の上へ出す
const ALLY = { x: 500, y: 240, zoom: 2.3 }, ENEMY = { x: 793, y: 240, zoom: 2.3 }; // 技の欄
const PAGE = { x: 640, y: 262, zoom: 2.3 };    // 効果文
const FEET = { x: 640, y: 387, zoom: 2.3 };    // 足元の数値

// 対決の映像の中の、囲む場所（盤面の座標）。
const box = (x, y, w, h) => ({ x: x - w / 2, y: y - h / 2, w, h });
const DUEL_RECTS = {
  allyPower: box(594, 164, 66, 72), enemyPower: box(682, 164, 66, 72), allyBase: box(434, 206, 40, 17), allyDie: box(494, 206, 28, 28),
  damage: box(924, 354, 88, 56), win: box(462, 598, 128, 28),
};

/** voices は段の順の声、sounds は場面ごとの本番の音、rects は盤面の要素の場所。 */
export function direct(voices, sounds, rects) {
  const at = { ...rects, ...DUEL_RECTS };
  const plan = { steps: [0], scenes: [{ at: 0, scene: 'idle' }], plays: [], camera: [], hand: [], page: [], arrow: [], flash: [], fades: [], lit: [], marks: [], phases: [], captions: [] };
  const audio = { voices: [], app: [], own: [] };
  let now = 0, line = 0;

  const wait = seconds => { now += seconds; };
  const move = (track, to, dur, from = now) => plan[track].push({ at: from, dur, to });
  const camera = (view, from = now) => plan.camera.push({ at: from, dur: PAN, ...view });
  const sound = (name, from = now) => audio.own.push({ at: from, name });
  const appSound = (name, gain, from = now) => audio.app.push({ at: from, name, gain });
  const phase = (n, from = now) => { plan.phases.push({ at: from, n }); sound('phase', from); };
  const scene = (name, from = now) => {
    plan.scenes.push({ at: from, scene: name });
    if (name !== 'duel') for (const one of sounds[name]) audio.app.push({ ...one, at: from + one.at });
  };
  // 対決は等倍（1秒60コマ）で流す。流さないコマの音は鳴らない。
  const play = (from, to) => {
    plan.plays.push({ at: now, from, to });
    for (const one of sounds.duel) if (one.at >= from && one.at < to) audio.app.push({ ...one, at: now + (one.at - from) / 60 });
    wait((to - from) / 60);
  };
  // 出した物は hide か unmark で消す。
  const show = (id, from = now, name) => { plan.fades.push({ id, in: from, out: null }); if (name) sound(name, from); };
  const hide = (...ids) => ids.forEach(id => { plan.fades.findLast(one => one.id === id).out = now; });
  const light = (id, from, to) => plan.lit.push({ id, in: from, out: to });
  const mark = (rect, from = now, pad = 5) => { const { x, y, w, h } = at[rect]; plan.marks.push({ x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2, in: from, out: null }); };
  const unmark = (from = now) => plan.marks.forEach(one => { one.out ??= from; });
  // 次の台詞を置く。返り値は始まり・終わりと、{cue} の時刻。
  const say = () => {
    const voice = voices[line++], start = now, end = start + voice.seconds;
    audio.voices.push({ at: start, samples: voice.samples });
    plan.captions.push({ in: start, out: end, role: voice.role, text: voice.text });
    now = end;
    return { start, end, cue: voice.cues.map(t => start + t) };
  };
  // ここまでを1段にする。
  const cut = (rest = REST.talk) => { wait(rest); plan.steps.push(now = Math.ceil(now * 60) / 60); };

  // C01 題と開始状態
  show('opening', -PAN); plan.fades[0].dur = PAN;
  wait(OPENING); cut(0);
  wait(REST.settle); say(); wait(REST.scene); hide('opening'); show('phases'); plan.phases.push({ at: 0, n: 0 }); wait(PAN); cut(REST.scene);

  // C02 スロット
  { const { cue, end } = say(); cue.forEach((from, i) => light(`phase-${i}`, from, cue[i + 1] ?? end)); cut(); }
  scene('round1'); wait(1.6); camera(NEAR); wait(PAN + REST.notice); say(); cut();
  mark('slotAlly'); say(); cut(); say(); unmark(); cut();
  say(); cut(); say(); cut(REST.topic);

  // C03 速度
  mark('slotAlly'); mark('slotEnemy'); wait(REST.settle); say(); cut(); say(); unmark(); cut();
  camera(LOW); wait(PAN); { const { cue } = say(); show('range-ally', cue[0], 'skill'); show('range-enemy', cue[0]); cut(); }
  { const { cue } = say(); light('cell-ally', cue[0], Infinity); light('cell-enemy', cue[1], Infinity); sound('fp', cue[0]); sound('fp', cue[1]); cut(); }
  say(); cut();
  { const { start, cue, end } = say(); light('agility-ally', start, end); light('agility-enemy', start, end); light('cells-ally', cue[0], end); light('cells-enemy', cue[0], end); cut(); }
  { const { cue } = say(); mark('slotAlly', cue[0]); mark('slotEnemy', cue[1]); cut(REST.topic); unmark(); hide('range-ally', 'range-enemy'); }

  // C04 宣言
  phase(1); camera(WHOLE); scene('declare'); move('hand', 1, .5, now + .4); wait(1 + REST.settle); say(); cut();
  { const { cue } = say(); scene('picked', cue[0]); appSound('pick', .4, cue[0]); move('page', 1, FADE, cue[0]); cut(REST.topic); }
  move('page', 0, FADE); move('hand', 0, .5); camera(NEAR); wait(PAN); scene('aimed'); wait(REST.settle);
  move('arrow', 1, .5); sound('arrow'); wait(.5 + REST.notice); say(); cut();
  say(); cut();
  { const { cue } = say(); scene('matched', cue[0]); appSound('aim', .4, cue[0]); appSound('commit', .5, cue[0] + .25); move('flash', 1, .1, cue[0]); move('flash', 0, .6, cue[0] + .1); cut(REST.topic); }

  // C05 解決へ
  { const { cue } = say(); show('gm', cue[0], 'gm'); phase(2, cue[0]); wait(REST.talk); scene('resolve'); wait(.6); hide('gm'); wait(.8); cut(0); }

  // C06〜C07 マッチの始まり
  scene('duel'); camera(DUEL); wait(.2); const start = now; play(0, 120); now = start + 1; say(); now = Math.max(now, start + 2); cut();
  mark('allyPower'); wait(REST.scene); say(); cut(); unmark();

  // C08 味方の威力
  camera(ALLY); wait(PAN); { const { start, cue } = say(); mark('allyBase', start); mark('allyDie', cue[0], 2); cut(); unmark(); }
  { const { cue } = say(); show('f-dice', cue[0], 'skill'); cut(); }
  { const { cue } = say(); show('f-fix', cue[0], 'skill'); cut(); }
  { const { cue } = say(); show('f-faces', cue[0], 'skill'); cut(); }
  { const { cue } = say(); show('f-new', cue[0], 'skill'); mark('allyDie', cue[1], 2); show('f-sum', cue[2], 'fp'); cut(REST.topic); unmark(); hide('f-dice', 'f-fix', 'f-faces', 'f-new', 'f-sum'); }

  // C09 敵の威力と決着
  camera(ENEMY); wait(PAN); { const { cue } = say(); show('formula-enemy', cue[0], 'fp'); cut(); hide('formula-enemy'); }
  camera(DUEL); wait(PAN); mark('allyPower'); mark('enemyPower'); say(); cut();
  say(); unmark(); wait(REST.settle); play(120, 172); cut(REST.scene);
  say(); cut();
  { const { cue } = say(); mark('win', cue[0]); cut(); unmark(); }

  // C10〜C11 攻撃とダメージ
  say(); wait(REST.settle); play(198, 255); cut(REST.scene);
  { const { start, cue } = say(); mark('allyPower', start); mark('damage', cue[0]); cut(REST.topic); unmark(); }

  // C12 盤面への帰還
  play(255, 389); scene('returned'); camera(LOW); wait(PAN); show('hp-enemy', now, 'panel'); wait(REST.talk); show('fp-win', now, 'fp'); wait(REST.scene);
  say(); cut(); say(); cut(); say(); cut(REST.topic); hide('hp-enemy', 'fp-win');

  // C13 効果のタイミング
  phase(3); camera(WHOLE); move('page', 1, FADE, now + .5); sound('paper', now + .5); wait(PAN + REST.settle); say(); camera(PAGE); wait(PAN); cut();
  mark('timing', now, 3); say(); cut(); say(); unmark(); cut(REST.topic);

  // C14 終了時FP
  move('page', 0, FADE); camera(LOW); wait(PAN); show('effect', now, 'paper'); wait(REST.settle);
  { const { cue } = say(); scene('ended', cue[0]); show('fp-ally', cue[0], 'fp'); show('fp-enemy', cue[0]); cut(); }
  say(); cut(); say(); cut(REST.topic); hide('effect', 'fp-ally', 'fp-enemy');

  // C15 次のラウンド
  camera(WHOLE); wait(PAN); { const { cue } = say(); scene('round2', cue[0]); phase(0, cue[0]); cut(REST.topic); }
  camera(FEET); wait(PAN); { const { cue } = say(); mark('fpAlly', cue[0], 2); mark('fpEnemy', cue[0], 2); mark('mpAlly', cue[1], 2); mark('mpEnemy', cue[1], 2); cut(); }
  say(); unmark(); cut(); say(); cut(REST.scene);
  show('credits'); plan.fades.at(-1).dur = PAN; wait(CREDITS); cut(0);

  if (line !== voices.length) throw new Error(`使っていない台詞がある: ${line} / ${voices.length}`);
  // 1秒以上だれも話さない間は、字幕を消す。短い間は、ちらつかないように次の台詞まで残す。
  plan.captions.forEach((one, i) => { const next = plan.captions[i + 1]; if (next && next.in - one.out < 1) one.out = next.in; });
  return { plan, audio, seconds: now };
}
