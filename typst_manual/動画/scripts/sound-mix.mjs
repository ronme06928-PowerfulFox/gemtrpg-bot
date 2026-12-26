// 動画の音。声・アプリの効果音・動画だけの効果音を、48kHzステレオの1本に重ねる。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const RATE = 48000;
const TRIM = 'silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB:start_silence=0.005:stop_periods=1:stop_duration=0.12:stop_threshold=-40dB:stop_silence=0.025';

function ffmpeg(args, input) {
  const run = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  return run.stdout;
}

export const decode = (file, { input, filter, channels = 2 } = {}) =>
  new Float32Array(new Uint8Array(ffmpeg(['-i', file, ...(filter ? ['-af', filter] : []), '-f', 'f32le', '-ar', `${RATE}`, '-ac', `${channels}`, 'pipe:1'], input)).buffer);

export const wav = samples => ffmpeg(['-f', 'f32le', '-ar', `${RATE}`, '-ac', '2', '-i', 'pipe:0', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
  Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));

export const peak = samples => samples.reduce((high, x) => Math.max(high, Math.abs(x)), 0);

const memo = make => { const kept = new Map(); return key => kept.get(key) ?? kept.set(key, make(key)).get(key); };

/** アプリの効果音。名前と素材の対応は static/js/sound_fx.js の表から読む。声と並べても聞こえるよう、アプリの音量を最大にした時の大きさで鳴らす。 */
const APP = Object.fromEntries([...fs.readFileSync('static/js/sound_fx.js', 'utf8').matchAll(/^\s+'?([\w-]+)'?: \[('\/static\/audio\/[^\]]+)\]/gm)]
  .map(([, name, files]) => [name, files.match(/\/static[^']+/g)]));
const appSound = memo(file => decode(`.${file}`));

/**
 * seconds の長さに、voices（{ at, samples }）・app（{ at, name, gain, pan, take }）・own（{ at, name }）を重ねる。
 * own の素材と大きさは deck の sfx/cues.json で決める。
 */
export function mix(deck, seconds, { voices, app, own }) {
  const out = new Float32Array(Math.round(seconds * RATE) * 2);
  const put = (at, samples, gains) => {
    const start = Math.round(at * RATE) * 2;
    samples.forEach((x, i) => { if (start + i < out.length) out[start + i] += x * gains[i % 2]; });
  };
  const { sources } = JSON.parse(fs.readFileSync(path.join(deck, 'sfx/cues.json'), 'utf8'));
  const ownSound = memo(name => {
    const { file, peakDb, trimSilence } = sources[name], samples = decode(path.join(deck, 'sfx', file), { filter: trimSilence && TRIM });
    const gain = 10 ** ((peakDb + 6) / 20) / peak(samples), fade = .008 * RATE * 2;
    return samples.map((x, i) => x * gain * Math.min(1, (samples.length - 1 - i) / fade));
  });
  for (const { at, samples } of voices) put(at, samples.reduce((both, x, i) => { both[i * 2] = both[i * 2 + 1] = x; return both; }, new Float32Array(samples.length * 2)), [1, 1]);
  for (const { at, name, gain, pan = 0, take = 0 } of app) {
    const files = APP[name];
    put(at, appSound(files[take % files.length]), [Math.min(1, 1 - pan), Math.min(1, 1 + pan)].map(side => side * gain));
  }
  for (const { at, name } of own) put(at, ownSound(name), [1, 1]);
  if (peak(out) >= 1) throw new Error(`音が割れる: ${peak(out)}`);
  return out;
}
