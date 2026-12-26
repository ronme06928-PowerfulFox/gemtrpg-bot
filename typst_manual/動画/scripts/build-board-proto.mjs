// 計画54 N3 の試作：記録した対決を、止める・寄る・飛ばす・鳴らす短いデッキ。出力は _local/board-proto/out/deck.html。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { buildBoardHost } from './build-board-host.mjs';

const video = path.resolve('typst_manual/動画'), deck = path.join(video, '_local/board-proto');
const engine = process.env.EGATARI || 'C:/Users/yharu/tools/egatari-studio-0.7.0';
const load = file => import(pathToFileURL(path.join(engine, file)));
const { launch, fileUrl } = await load('kit/browser.mjs');
const { inputHash } = await load('kit/core/portable.mjs');
const SR = 48000, VOLUME = .55; // アプリの音量の初めの値
const WHOLE = { x: 640, y: 360, zoom: 1 };

// hold は、動きが終わってから次の段までの間。
const SHOTS = [
  { hold: 1.5, plays: [{ at: .6, from: 0, to: 120 }] },                                             // 走り寄り、9と6が決まった所で止める
  { hold: 2, camera: { at: 0, dur: .8, x: 505, y: 175, zoom: 2.3 } },                               // 味方の技の欄へ寄る
  { hold: 1.5, camera: { at: 0, dur: .8, ...WHOLE }, plays: [{ at: 1.2, from: 120, to: 172 }] },    // ぶつかって割れ、「勝利」で止める
  { hold: 2, plays: [{ at: .3, from: 198, to: 255 }] },                                             // 9→4→9 の数え直しを飛ばして攻撃へ
  { hold: 1.5, plays: [{ at: .3, from: 255, to: 389 }] },                                           // 元の場所へ帰る
];
const lasts = ({ plays = [], camera, hold }) => hold + Math.max(camera ? camera.at + camera.dur : 0, ...plays.map(p => p.at + (p.to - p.from) / 60));

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const round = JSON.parse(fs.readFileSync(path.join(video, '01_1ラウンドの流れ/round.json'), 'utf8'));
const host = await buildBoardHost(round, deck);
write(path.join(deck, 'host.html'), host);

async function readCues() {
  const browser = await launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(fileUrl(path.join(deck, 'host.html')));
  const cues = await page.evaluate(() => Board.ready.then(() => Board.cues));
  await browser.close();
  return cues;
}

const SOURCES = Object.fromEntries([...fs.readFileSync('static/js/sound_fx.js', 'utf8').matchAll(/^\s+'?([\w-]+)'?: \[('\/static\/audio\/[^\]]+)\]/gm)]
  .map(([, name, files]) => [name, files.match(/\/static[^']+/g)]));
const pcm = new Map();
function samplesOf({ name, take = 0 }) {
  const files = SOURCES[name], file = files[take % files.length];
  if (!pcm.has(file)) {
    const run = spawnSync('ffmpeg', ['-v', 'error', '-i', `.${file}`, '-f', 'f32le', '-ar', `${SR}`, '-ac', '2', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
    if (run.status !== 0) throw new Error(run.stderr.toString());
    pcm.set(file, new Float32Array(new Uint8Array(run.stdout).buffer));
  }
  return pcm.get(file);
}

/** 段の中で流すコマに置かれた音だけを、左右の位置ごと重ねる。飛ばしたコマの音は鳴らない。 */
function mix(shot, cues) {
  const out = new Float32Array(Math.round(lasts(shot) * SR) * 2);
  for (const { at, from, to } of shot.plays || []) {
    for (const cue of cues.filter(({ at: f }) => f >= from && f < to)) {
      const start = Math.round((at + (cue.at - from) / 60) * SR) * 2, { gain = 1, pan = 0 } = cue;
      const side = [Math.min(1, 1 - pan), Math.min(1, 1 + pan)];
      samplesOf(cue).forEach((x, i) => { if (start + i < out.length) out[start + i] += x * gain * VOLUME * side[i % 2]; });
    }
  }
  const top = out.reduce((high, x) => Math.max(high, Math.abs(x)), 0);
  if (top >= 1) throw new Error(`音が割れる: ${top}`);
  return out;
}

function wav(samples) {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', `${SR}`, '-ac', '2', '-i', 'pipe:0', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
    { input: Buffer.from(samples.buffer), maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  return run.stdout;
}

const cues = await readCues(), segments = {}, timing = { 's-duel:0': { dur: 0, hold: 0, lead: 0, pad_after: 0 } };
for (const [i, shot] of SHOTS.entries()) {
  const key = `s-duel:${i + 1}`, dur = +lasts(shot).toFixed(2), file = `steps/duel-${i + 1}.wav`;
  timing[key] = { dur, hold: dur, lead: 0, pad_after: 0 };
  write(path.join(deck, 'audio', file), wav(mix(shot, cues)));
  segments[key] = { file, dur, cues: [], sync: 'manual', kind: 'imported', inputHash: await inputHash({ turns: [] }) };
}
write(path.join(deck, 'audio/manifest.json'), JSON.stringify({ segments }));
write(path.join(deck, 'timeline.json'), JSON.stringify(timing));
write(path.join(deck, 'egatari.json'), JSON.stringify({ componentsCatalogue: '2' }));
write(path.join(deck, 'components/battle-board/index.js'), fs.readFileSync(path.join(video, 'common/components/battle-board/index.js')));

// 盤面の用意がすむまで、再生・検査・書き出しを待たせる。
const WAIT = "window.DECK={get ready(){return !!this.started&&[...document.querySelectorAll('m-battle-board')].every(el=>el.hasAttribute('data-ready'))},set ready(on){this.started=on}};";
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
write(path.join(deck, 'deck.html'), `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><title>盤面の持ち込みの試作</title>
<style>#s-duel{background:#0e151e}#s-duel h2,#s-duel .pn{display:none}m-battle-board{display:block;position:absolute;inset:0;overflow:hidden}</style><script>${WAIT}</script>
<script type="application/json" id="battle-board-host">${json(host)}</script></head>
<body><div id="stage"><section class="slide noconcl" id="s-duel"><h2>対決</h2>
<m-battle-board aria-label="味方と敵の対決。味方の威力9が敵の威力6に勝ち、敵に9ダメージを与える"><script type="application/json">${json(SHOTS)}</script></m-battle-board>
</section></div></body></html>
`);
const built = spawnSync(process.execPath, [path.join(engine, 'kit/build.mjs'), path.join(deck, 'deck.html'), '--embed-audio'], { encoding: 'utf8' });
console.log(built.stdout + built.stderr);
process.exitCode = built.status;
