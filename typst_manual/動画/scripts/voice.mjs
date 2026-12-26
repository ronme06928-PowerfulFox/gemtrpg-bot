// 台本（narration.md）の声を VOICEVOX で作る。一度作った声は voice/cache/ から読む。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { decodeWav, encodeWav, joinParts } from './r1-audio.mjs';
import { decode } from './sound-mix.mjs';

const SERVER = 'http://127.0.0.1:50021';

// 声と声の間は ffmpeg で止まるので、つないだままにせず毎回つなぎ直す。
async function request(url, init) {
  const answer = await fetch(SERVER + url, { ...init, headers: { ...init?.headers, Connection: 'close' }, signal: AbortSignal.timeout(180000) });
  assert.ok(answer.ok, `${url}: ${answer.status}`);
  return answer;
}

async function synthesize(voice, reading, settings, file) {
  assert.equal(await (await request('/version')).json(), '0.26.0');
  const query = await (await request(`/audio_query?speaker=${voice.id}&text=${encodeURIComponent(reading)}`, { method: 'POST' })).json();
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...query, ...settings }) };
  fs.writeFileSync(file, Buffer.from(await (await request(`/synthesis?speaker=${voice.id}`, init)).arrayBuffer()));
  console.log('声', query.kana);
}

/** turns は台本の段ごとの発言。返り値は段ごとの { samples（48kHzモノラル）, seconds, cues（秒）, role, text }。 */
export async function makeVoices(deck, turns) {
  const config = JSON.parse(fs.readFileSync(path.join(deck, 'voice/config.json'), 'utf8')), cache = path.join(deck, 'voice/cache');
  fs.mkdirSync(cache, { recursive: true });
  const voices = [];
  for (const { role, display, ttsParts } of turns) {
    const { id, speedScale, pitchScale, intonationScale } = config.voices[role], parts = [];
    const settings = { speedScale, pitchScale, intonationScale, prePhonemeLength: .08, postPhonemeLength: .1, outputSamplingRate: 24000, outputStereo: false };
    for (const part of ttsParts) {
      if (!part.trim()) { parts.push(null); continue; }
      const reading = Object.entries(config.readings).reduce((text, [shown, spoken]) => text.replaceAll(shown, spoken), part);
      const hash = createHash('sha256').update(JSON.stringify({ version: config.voicevox, voice: id, reading, settings })).digest('hex');
      const file = path.join(cache, `${hash}.wav`);
      if (!fs.existsSync(file)) await synthesize({ id }, reading, settings, file);
      parts.push(decodeWav(fs.readFileSync(file)).samples);
    }
    const { samples, cues } = joinParts(parts, 24000, config.partGap);
    const level = decode('pipe:0', { input: encodeWav(samples, 24000), filter: 'loudnorm=I=-20:TP=-3:LRA=7', channels: 1 });
    voices.push({ samples: level, seconds: level.length / 48000, cues, role, text: display });
  }
  return voices;
}
