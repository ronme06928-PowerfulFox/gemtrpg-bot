import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '../../_local/ui_dock_proto');
const index = pathToFileURL(join(out, 'index.html')).href;
const takeShots = process.argv.includes('--shots');
const takeCandidates = takeShots || process.argv.includes('--candidates');
assert(existsSync(join(out, 'index.html')), 'Run build.mjs first.');

const browser = [
  process.env.UI_DOCK_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(path => path && existsSync(path));
assert(browser, 'Set UI_DOCK_CHROME to a Chromium-based browser executable.');
const profile = mkdtempSync(join(tmpdir(), 'ui-dock-check-'));
const child = spawn(browser, [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const exited = new Promise(resolve => child.once('close', resolve));
let socket;
let request = 0;
const pending = new Map();
const exceptions = [];

function send(method, params = {}) {
  const id = ++request;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out: ${method}`));
    }, 12000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(fn, ...args) {
  const result = await send('Runtime.evaluate', {
    expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description);
  return result.result.value;
}

async function ready(url = index) {
  await send('Page.navigate', { url });
  for (let wait = 0; wait < 100; wait++) {
    if (await evaluate(() => document.body?.dataset.ready === 'true' && document.readyState === 'complete')) {
      await evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      return;
    }
    await delay(60);
  }
  throw new Error(`Page did not initialize: ${url}`);
}

const click = selector => evaluate(selector => document.querySelector(selector).click(), selector);
const value = (selector, next) => evaluate((selector, next) => {
  const element = document.querySelector(selector);
  element.value = next;
  element.dispatchEvent(new Event('change', { bubbles: true }));
}, selector, next);
const visible = selector => evaluate(selector => !document.querySelector(selector).hidden, selector);
const focus = () => evaluate(() => document.activeElement.id);
const activate = async key => {
  const codes = { Tab: 9, Enter: 13, Escape: 27, ArrowDown: 40, ' ': 32 };
  const options = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: codes[key] };
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
  await send('Input.dispatchKeyEvent', { ...options, type: text ? 'keyDown' : 'rawKeyDown', text });
  await send('Input.dispatchKeyEvent', { ...options, type: 'keyUp' });
};

async function metrics(width, height, deviceScaleFactor = 1) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
}

async function capture(selector) {
  const clip = await evaluate(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x: Math.floor(x + scrollX), y: Math.floor(y + scrollY), width: Math.ceil(width), height: Math.ceil(height), scale: 1 };
  }, selector);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  return data;
}

async function shot(name, selector) {
  writeFileSync(join(out, 'shots', `${name}.png`), Buffer.from(await capture(selector), 'base64'));
}

async function checkQuiz(variant) {
  await click('#start-test');
  await evaluate(() => {
    if (getComputedStyle(document.activeElement, '::after').content !== 'none') {
      throw new Error('Test reveals tooltip');
    }
    for (let question = 0; question < 10; question++) {
      const prompt = document.querySelector('#test-prompt').textContent;
      if (!prompt.startsWith(`${question + 1}/10`)) throw new Error('Question number did not advance');
      const buttons = [...document.querySelectorAll('#dock .dock-button:not([hidden])')];
      const target = buttons.find(button => prompt.includes(`「${button.dataset.label.split('（')[0]}」`));
      if (!target) throw new Error(`No available target for ${prompt}`);
      if (question === 0) buttons.find(button => button !== target).click();
      target.click();
    }
  });
  const result = `#result-${variant}`;
  const readResult = () => evaluate(selector => document.querySelector(selector).textContent, result);
  assert.match(await readResult(), /平均 .*誤答 1/);
  await ready();
  assert.match(await readResult(), /誤答 1/);
}

try {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let wait = 0; !existsSync(portFile) && wait < 150; wait++) await delay(60);
  assert(existsSync(portFile), 'Chromium did not start.');
  const [port] = readFileSync(portFile, 'utf8').split(/\r?\n/);
  const [page] = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
  socket = new WebSocket(page.webSocketDebuggerUrl);
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id);
    clearTimeout(task.timer);
    if (message.error) task.reject(new Error(message.error.message));
    else task.resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.bringToFront');
  if (takeCandidates) mkdirSync(join(out, 'shots'), { recursive: true });
  await metrics(1360, 1240);

  const skill = '#dock-immediate-icon';
  const items = '#dock-item-icon';
  await ready();
  await click('[data-variant-choice="d"]');
  await click(skill);
  const iconsOnBoard = () => evaluate(() => [...document.querySelectorAll('#dock svg, .window-glyph svg, .item-glyph svg')]
    .map(svg => svg.outerHTML));
  const baseline = await iconsOnBoard();
  await click('[data-variant-choice="dc"]');
  const first = await iconsOnBoard();
  assert.equal(first.filter((svg, index) => svg !== baseline[index]).length, 2);
  await value('#match-candidate', 'tokens');
  const second = await iconsOnBoard();
  assert.equal(second.filter((svg, index) => svg !== first[index]).length, 1);
  assert(await visible('#skill-window'));
  await click('[data-variant-choice="d"]');
  assert.deepEqual(await iconsOnBoard(), baseline);
  assert(!(await visible('#candidate-control')));
  await click('[data-variant-choice="dc"]');
  assert.deepEqual(await iconsOnBoard(), second);
  await click('#dock-settings-icon');
  assert(await visible('#settings-flyout'));
  if (takeShots) {
    for (const variant of ['a', 'b', 'c', 'd', 'dp']) {
      await ready();
      await click(`[data-variant-choice="${variant}"]`);
      await click(skill);
      await value('#skill', 'B-01');
      await click(items);
      await evaluate(() => document.activeElement.blur());
      await shot(`${variant}-1280-100`, '#capture');
      await value('#viewport-width', '1024');
      await value('#viewport-zoom', '125');
      await shot(`${variant}-1024-125`, '#capture');
    }
  }
  for (const variant of ['a', 'b', 'c', 'd', 'dp']) {
    await ready();
    await click(`[data-variant-choice="${variant}"]`);
    await click(skill);
    await click(items);
    for (const [width, zoom] of [[1024, 100], [1024, 125], [1024, 150], [1280, 100], [1280, 125], [1280, 150]]) {
      await value('#viewport-width', String(width));
      await value('#viewport-zoom', String(zoom));
      assert(await evaluate((width, zoom) => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const room = bounds('#room');
        const skill = bounds('#skill-window');
        const item = bounds('#item-window');
        return Math.abs(room.width - width * zoom / 100) < 1 &&
          skill.left >= room.left && skill.right < item.left && item.right <= room.right &&
          item.bottom < room.bottom;
      }, width, zoom), `Window fit at ${width}/${zoom}%`);
    }
    await value('#viewport-width', '1280');
    await value('#viewport-zoom', '100');
    await click('#item-close');
    assert.equal(await focus(), 'dock-item-icon');
    await click('#skill-close');
    assert.equal(await focus(), 'dock-immediate-icon');
    await activate('Enter');
    assert(await visible('#skill-window'));
    assert.equal(await focus(), 'skill');
    // A native select uses ArrowDown to choose its next option.
    await activate('ArrowDown');
    assert.equal(await evaluate(() => document.querySelector('#skill').value), 'B-01');
    await activate('Tab');
    assert.equal(await focus(), 'execute');
    await activate(' ');
    assert(await evaluate(() => document.querySelector('#execute').disabled));
    assert.match(await evaluate(() => document.querySelector('#room-message').textContent), /猛攻の輝き/);
    assert.equal(await focus(), 'skill-minimize');
    await activate('Enter');
    assert(!(await visible('#skill-window')));
    assert.equal(await focus(), 'dock-immediate-icon');
    assert.equal(await evaluate(sel => document.querySelector(sel).dataset.windowState, skill), 'minimized');
    await activate('Enter');
    assert(await visible('#skill-window'));
    assert.equal(await evaluate(() => document.querySelector('#skill').value), 'B-01');
    await activate('Escape');
    assert(!(await visible('#skill-window')));
    assert.equal(await focus(), 'dock-immediate-icon');

    await activate('Tab');
    assert.equal(await focus(), 'dock-item-icon');
    await activate('Enter');
    assert(await visible('#item-window'));
    assert.equal(await focus(), 'use-potion');
    await activate(' ');
    assert.equal(await evaluate(() => document.querySelector('#count-potion').textContent), '×2');
    for (let index = 0; index < 4; index++) await activate('Tab');
    assert.equal(await focus(), 'item-minimize');
    await activate('Enter');
    assert(!(await visible('#item-window')));
    assert.equal(await focus(), 'dock-item-icon');
    await activate('Enter');
    assert(await visible('#item-window'));
    assert.equal(await evaluate(() => document.querySelector('#count-potion').textContent), '×2');
    for (let index = 0; index < 5; index++) await activate('Tab');
    assert.equal(await focus(), 'item-close');
    await activate('Enter');
    assert(!(await visible('#item-window')));
    assert.equal(await focus(), 'dock-item-icon');
    console.log(`${variant.toUpperCase()}: skill and item keyboard flows; six width/zoom combinations passed.`);

    await checkQuiz(variant);
  }

  await click('[data-variant-choice="emoji"]');
  await value('#room-kind', 'hollow');
  await checkQuiz('emoji');
  assert.match(await evaluate(() => document.querySelector('#result-emoji').textContent), /ホロウの部屋/);
  for (const variant of ['d', 'dp']) {
    await click(`[data-variant-choice="${variant}"]`);
    await value('#room-kind', 'hollow');
    for (const id of ['dock-hollow-party', 'dock-hollow-relic', 'dock-hollow-add']) {
      assert(await visible(`#${id}`));
      assert.equal(await evaluate(id => document.querySelector(`#${id} svg`).getAttribute('viewBox'), id), '0 0 24 24');
    }
    for (const id of ['dock-add-char-icon', 'dock-staging-icon', 'dock-quick-edit-icon']) assert(!(await visible(`#${id}`)));
    assert.equal(await evaluate(() => document.querySelector('#dock-hollow-relic .count-mark').textContent), '3');
    await click('#dock-settings-icon');
    assert(await visible('#settings-flyout'));
    await activate('Escape');
    assert(!(await visible('#settings-flyout')));
    for (const state of ['normal', 'hover', 'focus', 'disabled', 'used', 'open', 'minimized', 'auto']) {
      await value('#dock-state', state);
      assert.equal(await evaluate(() => document.querySelector('#dock-immediate-icon').dataset.demo, state), state);
      if (state === 'disabled') assert(await evaluate(() => document.querySelector('#dock-immediate-icon').disabled));
      if (state === 'used' || state === 'disabled') assert.equal(await evaluate(() =>
        Number(getComputedStyle(document.querySelector('#dock-immediate-icon .glyph')).opacity)), state === 'used' ? 1 : .68);
      if (state === 'open') assert(await visible('#skill-window'));
      if (state === 'minimized') assert(!(await visible('#skill-window')));
      const mark = { disabled: '×', used: '✓', open: '▣', minimized: '−' }[state];
      if (mark) assert(await evaluate((id, mark) =>
        [...document.querySelectorAll(`${id} .dock-mark:not([hidden])`)].some(el => el.textContent === mark), skill, mark));
    }
    await value('#room-kind', 'normal');
    assert(!(await visible('#dock-hollow-party')));
  }
  await value('#room-kind', 'hollow');
  await click(skill);
  await click(items);
  const contrast = await evaluate(() => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function parse(color) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }
    function luminance(color) {
      const channels = parse(color).map(value => value / 255).map(value =>
        value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    }
    function compare(label, ink, background, minimum) {
      const values = [luminance(ink), luminance(background)].sort((a, b) => b - a);
      const ratio = (values[0] + .05) / (values[1] + .05);
      if (ratio < minimum) throw new Error(`${label}: ${ratio} < ${minimum}`);
      return { label, ratio: Number(ratio.toFixed(2)), minimum };
    }
    function check(label, selector, foreground, surface, minimum) {
      const element = document.querySelector(selector);
      const ink = getComputedStyle(element)[foreground];
      const background = getComputedStyle(document.querySelector(surface)).backgroundColor;
      return compare(label, ink, background, minimum);
    }
    return [
      check('masthead', '.mast h1', 'color', 'body', 4.5),
      check('muted toolbar text', '.condition-row label', 'color', 'body', 4.5),
      check('room status', '#round-status', 'color', '#room', 4.5),
      check('emerald header button', '.op.go', 'color', '.op.go', 4.5),
      check('topaz header button', '.op.end', 'color', '.op.end', 4.5),
      check('ruby header button', '.op.danger', 'color', '.op.danger', 4.5),
      check('allied token', '.ally figcaption', 'color', '.ally figcaption', 4.5),
      check('enemy token', '.enemy figcaption', 'color', '.enemy figcaption', 4.5),
      check('marble title', '#skill-title', 'color', '#skill-window', 4.5),
      check('inventory name', '.item-name', 'color', '#item-window', 4.5),
      check('inventory count', '.item-count', 'color', '#item-window', 4.5),
      check('inventory action', '#use-potion', 'color', '#use-potion', 4.5),
      check('disabled execute', '#execute', 'color', '#execute', 4.5),
      check('count badge', '.count-mark', 'color', '.count-mark', 4.5),
      check('dock frame', '#dock-match-icon', 'borderTopColor', '#dock-match-icon', 3),
      check('marble input frame', '#skill', 'borderTopColor', '#skill-window', 3),
      check('night input frame', '#room-kind', 'borderTopColor', '#room-kind', 3),
      ...['ruby', 'sapphire', 'quartz', 'amethyst'].flatMap(token => {
        const color = getComputedStyle(document.body).getPropertyValue(`--dock-gem-${token}`);
        const selector = `[data-face="main"][style*="--dock-gem-${token}"]`;
        const face = document.querySelector(selector);
        if (!face || luminance(getComputedStyle(face).fill) !== luminance(color)) throw new Error(`Unapplied gem: ${token}`);
        return ['#292e43', '#454055', '#27384a'].map(surface =>
          compare(`${token} on ${surface}`, color, surface, 3));
      }),
    ];
  });
  for (const row of contrast) {
    assert(row.ratio >= row.minimum, `${row.label}: ${row.ratio} < ${row.minimum}`);
  }
  console.table(contrast);
  console.log('Hollow, state samples, settings, and ten-question results persistence passed.');

  if (takeShots) {
    await metrics(1360, 1100, 1.25);
    await ready();
    await click('[data-variant-choice="d"]');
    const crop = await capture('#dock .dock-group');
    await metrics(1360, 1100, 1);
    await evaluate(async crop => {
      const sheet = document.querySelector('#sheet');
      document.querySelector('#capture').hidden = true;
      sheet.replaceChildren();
      sheet.hidden = false;
      sheet.style.minWidth = '0';
      const title = document.createElement('h1');
      title.textContent = 'D｜Windows 125% 相当の画素を4倍に拡大';
      const img = new Image();
      img.src = `data:image/png;base64,${crop}`;
      await img.decode();
      img.style.imageRendering = 'pixelated';
      img.width = img.naturalWidth * 4;
      img.height = img.naturalHeight * 4;
      sheet.append(title, img);
    }, crop);
    await shot('grid-windows-125-detail', '#sheet');
    await metrics(1560, 1200, 2);
    await ready(`${index}?view=dock-states`);
    await shot('dock-states', '#sheet');
    await ready(`${index}?view=pairs`);
    await shot('pairs', '#sheet');
    for (const variant of ['a', 'b', 'c', 'd', 'dp', 'emoji']) {
      await ready(`${index}?view=icons-${variant}`);
      await shot(`icons-${variant}`, '#sheet');
    }
  }
  await metrics(1320, 1080, 2);
  await ready(`${index}?view=candidates`);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.candidate-table tbody tr')].map(row =>
    [...row.querySelectorAll('td:nth-child(2) svg, td:nth-child(3) svg')].map(svg => svg.getBoundingClientRect().width))),
    Array.from({ length: 7 }, () => [32, 64]));
  assert.match(await evaluate(() => document.querySelector('.candidate-table tbody th').textContent), /宝石付きの砂時計（採用）/);
  if (takeCandidates) await shot('candidates', '#sheet');
  assert.equal(await evaluate(() => document.querySelector('a[href="?view=exploration"]').textContent), '探索のドック');
  await ready(`${index}?view=exploration`);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('#exploration-candidates tbody tr')].map(row =>
    [...row.querySelectorAll('td:nth-child(2) svg, td:nth-child(3) svg')].map(svg => svg.getBoundingClientRect().width))),
    Array.from({ length: 8 }, () => [32, 64]));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.map-reference svg')]
    .map(svg => svg.getBoundingClientRect().width)), [32, 64]);
  for (const id of ['dock-background-icon', 'dock-exploration-roll-icon', 'dock-to-battle-btn']) {
    const glyph = () => evaluate(id => document.querySelector(`#sample-${id} svg`).outerHTML, id);
    const first = await glyph();
    await value(`#choice-${id}`, '1');
    assert.notEqual(await glyph(), first, id);
    await value(`#choice-${id}`, '0');
    assert.equal(await glyph(), first, id);
  }
  if (takeCandidates) await shot('exploration-candidates', '#exploration-candidates');
  console.log('Candidate swaps, baseline restore, and 32/64 px comparison passed.');
  assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
} finally {
  socket?.close();
  child.kill();
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
