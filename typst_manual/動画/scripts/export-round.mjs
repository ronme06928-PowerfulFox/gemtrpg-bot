// prepare-round.mjs が組んだHTMLを、MP4に書き出す（1920×1080、30コマ/秒）。
// 使い方：node typst_manual/動画/scripts/export-round.mjs [始まりの秒 終わりの秒]（省けば全編）
// egatari の書き出しは全コマを1枚ずつ撮り直して1時間を超える。ここでは、絵が変わらない間は前のコマを使い、4つに分けて撮る。
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const FPS = 30, WORKERS = 4, SCALE = 1.5;
const work = path.resolve('typst_manual/動画/_local/round'), out = path.join(work, 'out');
const engine = process.env.EGATARI || 'C:/Users/yharu/tools/egatari-studio-0.7.0';
const { launch, fileUrl } = await import(pathToFileURL(path.join(engine, 'kit/browser.mjs')));
const COLOR = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

function ffmpeg(args) {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8', cwd: work });
  if (run.status !== 0) throw new Error(run.stderr);
}

async function open() {
  const browser = await launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SCALE });
  page.on('pageerror', error => { throw error; });
  await page.goto(`${fileUrl(path.join(out, 'deck.html'))}?mode=video`);
  await page.waitForFunction(() => window.DECK && DECK.ready);
  await page.addStyleTag({ content: '#bar{display:none!important}' }); // 再生用の進み具合の線は、動画に入れない
  return { browser, page, cdp: await page.context().newCDPSession(page) };
}

/** from〜to 番目のコマを撮り、1本の部品にする。返り値は撮った枚数。 */
async function film(from, to, file) {
  const { browser, page, cdp } = await open();
  const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', `${FPS}`, '-c:v', 'png', '-i', 'pipe:0',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-threads', '3', ...COLOR, file], { cwd: work, stdio: ['pipe', 'inherit', 'inherit'] });
  const done = once(encoder, 'close');
  let last = null, picture = null, shots = 0;
  for (let n = from; n < to; n++) {
    const look = await page.evaluate(T => {
      const board = document.querySelector('m-battle-board'), { steps } = board.plan, k = Math.max(0, steps.findLastIndex((at, i) => at <= T && i + 1 < steps.length));
      DECK.seek(0, k, T - steps[k]);
      return board.look;
    }, n / FPS);
    if (look !== last) {
      await page.evaluate(() => new Promise(next => requestAnimationFrame(() => requestAnimationFrame(next))));
      picture = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1280, height: 720, scale: SCALE } })).data, 'base64');
      last = look;
      shots++;
    }
    if (!encoder.stdin.write(picture)) await once(encoder.stdin, 'drain');
  }
  encoder.stdin.end();
  const [code] = await done;
  await browser.close();
  if (code !== 0) throw new Error(`書き出しに失敗: ${file}`);
  return shots;
}

const seconds = await (async () => {
  const { browser, page } = await open(), end = await page.evaluate(() => document.querySelector('m-battle-board').plan.steps.at(-1));
  await browser.close();
  return end;
})();
const [begin = 0, end = seconds] = process.argv.slice(2).map(Number), first = Math.round(begin * FPS), last = Math.round(end * FPS);
const edges = Array.from({ length: WORKERS + 1 }, (_, i) => Math.round(first + (last - first) * i / WORKERS));
const parts = edges.slice(1).map((_, i) => `part-${i}.mp4`), started = Date.now();
const shots = await Promise.all(parts.map((file, i) => film(edges[i], edges[i + 1], file)));
fs.writeFileSync(path.join(work, 'parts.txt'), parts.map(file => `file '${file}'\n`).join(''));
const whole = process.argv.length < 4, name = path.join(out, whole ? '1ラウンドの流れ.mp4' : 'part.mp4');
ffmpeg(['-f', 'concat', '-i', 'parts.txt', '-ss', `${first / FPS}`, '-t', `${(last - first) / FPS}`, '-i', 'audio/full.wav', '-map', '0:v', '-map', '1:a',
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', name]);
for (const file of [...parts, 'parts.txt']) fs.rmSync(path.join(work, file));
console.log(`${name}\n${last - first}コマ（撮った絵 ${shots.join('＋')}）　${(fs.statSync(name).size / 1e6).toFixed(1)}MB　${Math.round((Date.now() - started) / 1000)}秒`);
