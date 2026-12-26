// 「1ラウンドの流れ」を1本のHTMLに組む。途中の物と完成品は _local/round/、完成品は _local/round/out/deck.html。
// 使い方：node typst_manual/動画/scripts/prepare-round.mjs（新しい台詞がある時だけ、VOICEVOX 0.26.0 を先に起動する）
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderCredits } from '../common/credits.mjs';
import { openingSound, renderOpening } from '../common/opening.mjs';
import { buildBoardHost } from './build-board-host.mjs';
import { direct } from './round-scenes.mjs';
import { decode, mix, peak, RATE, wav } from './sound-mix.mjs';
import { makeVoices } from './voice.mjs';

const video = path.resolve('typst_manual/動画'), source = path.join(video, '01_1ラウンドの流れ'), deck = path.join(video, '_local/round');
const engine = process.env.EGATARI || 'C:/Users/yharu/tools/egatari-studio-0.7.0';
const load = file => import(pathToFileURL(path.join(engine, file)));
const { launch, fileUrl } = await load('kit/browser.mjs');
const { inputHash } = await load('kit/core/portable.mjs');
const { parseNarration } = await load('kit/core/narration-core.mjs');

const read = file => fs.readFileSync(file, 'utf8');
const write = (file, data) => { fs.mkdirSync(path.dirname(path.join(deck, file)), { recursive: true }); fs.writeFileSync(path.join(deck, file), data); };
const copy = (from, to) => fs.cpSync(from, path.join(deck, to), { recursive: true });
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');

/** 盤面を1度開き、本番が鳴らす音と、囲む要素の場所を読む。 */
async function measure() {
  const browser = await launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(fileUrl(path.join(deck, 'host.html')));
  const found = await page.evaluate(async () => {
    await Board.ready;
    const slot = side => `.slot-badge[data-slot-id="${Object.entries(ROUND.before.slots).find(([, one]) => one.team === side)[0]}"]`;
    const part = (side, name) => `.map-token[data-side="${side}"] ${name}`;
    Board.draw({ scene: 'round1', t: 5 });
    const rects = { slotAlly: Board.rect(slot('ally')), slotEnemy: Board.rect(slot('enemy')) };
    Board.draw({ scene: 'ended', page: 1 });
    return { sounds: Board.sounds, rects: { ...rects, timing: Board.rect('#video-page .page-text em'),
      fpAlly: Board.rect(part('ally', '.piece-fp')), fpEnemy: Board.rect(part('enemy', '.piece-fp')),
      mpAlly: Board.rect(part('ally', '.piece-mp .piece-number')), mpEnemy: Board.rect(part('enemy', '.piece-mp .piece-number')) } };
  });
  await browser.close();
  return found;
}

const id = (name, html, tag = 'i') => `<${tag} data-id="${name}">${html}</${tag}>`;
const range = (side, agility, cells, rolled) => `<div class="note range at-foot at-${side}" data-id="range-${side}">${id(`agility-${side}`, `敏捷${agility}`, 'span')}<span>速度範囲</span>`
  + `<div class="cells" data-id="cells-${side}">${cells.map(n => (n === rolled ? id(`cell-${side}`, n) : `<i>${n}</i>`)).join('')}</div></div>`;
const piece = (name, html, kind = '') => `<div class="note ${kind}" data-id="${name}">${html}</div>`;
const change = (name, side, html) => `<div class="note at-foot at-${side}" data-id="${name}">${html}</div>`;
const NOTES = [
  `<div class="phases" data-id="phases">${['ラウンド開始', '選択フェーズ', '解決フェーズ', 'ラウンド終了'].map((name, n) => id(`phase-${n}`, name, 'span')).join('')}</div>`,
  range('ally', 13, [4, 5, 6, 7], 6), range('enemy', 7, [3, 4, 5, 6], 4),
  '<div class="gm" data-id="gm"><b>GM</b><span>解決開始</span></div>',
  `<div class="formula">${piece('f-dice', '4 ＋ 1d2')}${piece('f-fix', '物理補正3', 'is-reason')}${piece('f-faces', '2面 → 5面', 'is-reason')}${piece('f-new', '4 ＋ 1d5')}</div>`,
  `<div class="formula is-sum">${piece('f-sum', '4 ＋ 5 ＝ <strong>9</strong>')}</div>`,
  `<div class="formula">${piece('formula-enemy', '4 ＋ 2 ＝ <strong>6</strong>')}</div>`,
  change('hp-enemy', 'enemy', 'HP 30 → <strong>21</strong>'), change('fp-win', 'ally', 'FP 0 → <strong>1</strong>　勝利＋1'),
  '<div class="note effect" data-id="effect"><b>基本の一太刀</b>（ラウンド終了時）<br>FPを2得る。</div>',
  change('fp-ally', 'ally', 'FP 1 → <strong>3</strong>　効果＋2'), change('fp-enemy', 'enemy', 'FP 0 → <strong>2</strong>　効果＋2'),
].join('\n');

const host = await buildBoardHost(JSON.parse(read(path.join(source, 'round.json'))), deck);
write('host.html', host);
const lines = parseNarration(read(path.join(source, 'narration.md')));
assert.ok(lines.every((one, i) => one.stepKey === `${i + 1}` && one.turns.length === 1), '台本は1段に1発言、番号は1から順に');
const [{ sounds, rects }, voices] = await Promise.all([measure(), makeVoices(source, lines.map(one => one.turns[0]))]);
const { plan, audio, seconds } = direct(voices, sounds, rects);
audio.voices.forEach(({ at }, i) => assert.ok(at >= plan.steps[i + 1] && at < plan.steps[i + 2], `${i + 1}番の台詞が別の段にある`));
audio.voices.push({ at: 0, samples: decode('pipe:0', { input: openingSound(), channels: 1 }) });

// 全編を1本に重ねてから、段ごとに切り分ける。
const sound = mix(source, seconds, audio), segments = {}, timing = {};
fs.rmSync(path.join(deck, 'audio'), { recursive: true, force: true });
for (let k = 0; k + 1 < plan.steps.length; k++) {
  const [from, to] = [plan.steps[k], plan.steps[k + 1]], key = `s-round:${k}`, file = `steps/${String(k).padStart(2, '0')}.wav`, dur = +(to - from).toFixed(4);
  write(path.join('audio', file), wav(sound.slice(Math.round(from * RATE) * 2, Math.round(to * RATE) * 2)));
  timing[key] = { dur, hold: dur, lead: 0, pad_after: 0 };
  segments[key] = { file, dur, cues: [], sync: 'manual', kind: 'imported', inputHash: await inputHash(lines[k - 1] || { turns: [] }) };
}
write('audio/full.wav', wav(sound));
write('audio/manifest.json', JSON.stringify({ segments }));
write('timeline.json', JSON.stringify(timing));
write('egatari.json', JSON.stringify({ componentsCatalogue: '2' }));
for (const name of ['narration.md', 'round.css', 'themes', 'figs']) copy(path.join(source, name), name);
for (const name of ['opening.css', 'credits.css']) copy(path.join(video, 'common', name), name);
copy(path.join(video, 'common/components/battle-board'), 'components/battle-board');
copy(path.join(video, '../assets/gemuria_logo.png'), 'images/gemuria_logo.png');

// 盤面の用意がすむまで、再生・検査・書き出しを待たせる。
const WAIT = "window.DECK={get ready(){return !!this.started&&[...document.querySelectorAll('m-battle-board')].every(el=>el.hasAttribute('data-ready'))},set ready(on){this.started=on}};";
const licenses = ['Cinzel', 'ZenAntique'].map(name => read(path.join(video, `common/fonts/OFL-${name}.txt`))).join('\n');
const credits = renderCredits(JSON.parse(read(path.join(video, 'common/credits.json'))), JSON.parse(read(path.join(source, 'credits.json'))))
  .replace(/<section[^>]*>/, '<div class="credits credits-page" data-id="credits">').replace('</section>', '</div>').replace('class="body ', 'class="');
write('deck.html', `<!DOCTYPE html>
<html lang="ja" data-theme="gemuria"><head><meta charset="utf-8"><title>1ラウンドの流れ</title>
${['opening.css', 'credits.css', 'round.css'].map(name => `<link rel="stylesheet" href="${name}">`).join('')}<script>${WAIT}</script>
<script type="application/json" id="battle-board-host">${json(host)}</script><script type="text/plain" id="font-licenses">${licenses}</script></head>
<body><div id="stage"><section class="slide noconcl" id="s-round"><h2>1ラウンドの流れ</h2>
<m-battle-board aria-label="味方と敵が1人ずつ戦う、1ラウンドの盤面"><script type="application/json">${json(plan)}</script>
${NOTES}
${renderOpening('1ラウンドの流れ').replace('class="video-opening"', 'class="video-opening" data-id="opening"')}
${credits}
</m-battle-board></section></div></body></html>
`);
const built = spawnSync(process.execPath, [path.join(engine, 'kit/build.mjs'), path.join(deck, 'deck.html'), '--embed-audio'], { encoding: 'utf8' });
console.log(built.stdout + built.stderr);
console.log(`${Math.floor(seconds / 60)}分${(seconds % 60).toFixed(1)}秒　${plan.steps.length - 1}段　音の最大 ${(20 * Math.log10(peak(sound))).toFixed(1)}dB`);
process.exitCode = built.status;
