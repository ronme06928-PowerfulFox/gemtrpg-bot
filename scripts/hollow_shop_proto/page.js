// 核片と行商人（計画35 §4.10）の試作。データは見本（日照の黒鉄の遺物ほか）。値段・量は計画書の仮の値。
const $ = (selector, root = document) => root.querySelector(selector);
const esc = value => String(value).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
const PRICE = [0, 30, 50, 80, 120, 170];
const SELL = rank => Math.floor(PRICE[rank] / 3);
const REST_PRICE = 25;
// 魔力負荷の段階（設計表 §8.4 の仮の区切り）
const STAGES = [{at: 14, cost: '発熱'}, {at: 20, cost: '発熱の悪化'}];
const stageOf = load => STAGES.filter(x => x.at <= load).length;
const COLORS = {
  出血: '#e06a6a', 亀裂: '#8fd0ff', 斬撃: '#e8e8e8', 打撃: '#c9a27a', 汎用: '#9aa3b8', 蓄力: '#f0d27a',
};
const RELICS = {
  ore: {name: '奇妙な紋様の鉄鉱石', cat: '亀裂', rank: 1, text: '味方の打撃スキルが的中した時、対象に2ラウンドの亀裂1を付与。味方1人につき1ラウンドに1回まで。'},
  ration: {name: '食べかけの非常食', cat: '汎用', rank: 1, text: 'ラウンド終了時、出撃中で生存している味方のうち現在HPが最も低い1人のHPを5回復する。'},
  miner: {name: '最優秀炭鉱夫の証', cat: '打撃', rank: 2, text: '（1・2番目）打撃スキルが的中した時、的中させた本人がFPを1得る。対象の1人につき1ラウンドに1回まで。'},
  whet: {name: '刃毀れの砥石', cat: '斬撃', rank: 1, text: '斬撃スキルの最終威力＋1。'},
  hammer: {name: '鈍色の鎚頭', cat: '打撃', rank: 2, text: '打撃スキルで的中したとき、相手の破裂＋1。'},
  skinner: {name: '錆びた皮剥ぎ', cat: '出血', rank: 1, text: '出血を付与するとき、付与量＋1。'},
  hilt: {name: '双つ裂きの柄', cat: '斬撃', rank: 2, text: '斬撃スキルの的中時、相手に亀裂1。'},
  jar: {name: '蓄えの壺', cat: '蓄力', rank: 2, text: '戦闘突入時、1番目の味方が蓄力3を得る。'},
};
const STOCK_POOL = ['ration', 'miner', 'ore', 'whet', 'hammer', 'hilt', 'jar'];
const PINS = [{who: 'ミ', color: '#a7cfff', me: true}, {who: 'カ', color: '#a0e4bf'}];
const ICONS = {
  battle: '<path d="M20 3h-5l-9 9-2-2-1.5 1.5 3 3L3 17l1.5 1.5L7 16l3 3 1.5-1.5-2-2 9-9z"/>',
  elite: '<path d="M21 3h-4.5l-6 6 4.5 4.5 6-6zM3 3h4.5l11 11 2-2 1.5 1.5-3 3 2.5 2.5-1.5 1.5-2.5-2.5-3 3-1.5-1.5 2-2zM5.5 16.5l3-3 2 2-3 3 1 1L7 21l-4-4 1.5-1.5z"/>',
  miasma: '<path d="M12 3a9 9 0 1 0 9 9h-2.2A6.8 6.8 0 1 1 12 5.2a4.6 4.6 0 1 1-4.6 4.6h2.2a2.4 2.4 0 1 0 2.4-2.4z"/>',
  // 行商人：灯を提げた手
  merchant: '<path d="M9 2h6v2h-1v2.2A5 5 0 0 1 17 11v6a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3v-6a5 5 0 0 1 3-4.8V4H9zm3 7.5c-1.4 1.6-2 2.8-2 3.8a2 2 0 0 0 4 0c0-1-.6-2.2-2-3.8zM5 21h14v1.5H5z"/>',
};
const LINES = {
  shop: '「……灯の油代だけ置いていきな。核の欠片でいい。地上の金はここじゃ光らない」',
  town: '「町の灯の下なら、俺も少しは顔が見えるだろう。品は同じだ」',
};

const fresh = () => ({
  shards: 75, load: 12, relics: ['ore', 'skinner'], materials: {},
  stock: [{key: 'miner', sold: false}, {key: 'ration', sold: false}, {key: 'ore', sold: false}],
  rerolls: 0, rested: false, pins: {miner: ['カ']},
  elitePick: null, eliteCards: ['hammer', 'hilt', 'jar'],
});
let run = fresh();
const state = {viewer: 'host', screen: 'shop', tab: 'buy', sellPick: null};

const cat = name => `<span class="cat" style="--c:${COLORS[name]}"><i></i>${esc(name)}</span>`;
const icon = (key, attrs = '', big = false, tag = 'span') => {
  const r = RELICS[key];
  return `<${tag} ${tag === 'button' ? 'type="button"' : 'aria-hidden="true"'} class="relic-icon${big ? ' is-big' : ''}" style="--c:${COLORS[r.cat]}" title="${esc(r.name)}" ${attrs}>
    <span class="rank">${ROMAN[r.rank]}</span></${tag}>`;
};
const shard = (n, big = false) => `<span class="price"><span class="shard-icon${big ? ' big' : ''}"></span>${n}</span>`;
const rerollPrice = () => 10 * (run.rerolls + 1);

function bump() {
  const purse = $('.purse');
  purse.classList.remove('is-bump'); void purse.offsetWidth; purse.classList.add('is-bump');
}

function renderShop() {
  const town = state.screen === 'town';
  $('[data-shop-kicker]').textContent = town ? '10F の後 · 石灯の町' : '6F 行商人 · 日照の黒鉄';
  $('[data-shop-title]').textContent = town ? '町の店' : '行商人';
  $('[data-merchant-line]').textContent = town ? LINES.town : LINES.shop;
  $('[data-purse]').textContent = run.shards;
  $('[data-shop-load]').textContent = run.load;
  document.body.dataset.shopTab = state.viewer === 'player' ? 'buy' : state.tab;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === document.body.dataset.shopTab)));

  $('[data-goods]').innerHTML = run.stock.map(({key, sold}, i) => {
    const r = RELICS[key], owned = run.relics.includes(key), price = PRICE[r.rank];
    const pins = (run.pins[key] || []).map(who => {
      const p = PINS.find(x => x.who === who);
      return `<span class="pin${p.me && state.viewer === 'player' ? ' is-me' : ''}" style="--pc:${p.color}" title="${p.who === 'ミ' ? 'ミナ' : 'カイ'}">${who}</span>`;
    }).join('');
    return `<article class="good${sold ? ' is-sold' : ''}" data-good="${i}">
      <span class="pins">${pins}</span>
      ${icon(key, '', true)}<h3>${esc(r.name)}</h3>
      <div class="meta">${cat(r.cat)}<span>ランク ${ROMAN[r.rank]}</span></div>
      <p class="text">${esc(r.text)}</p>
      ${owned ? `<span class="owned-note">所持済み：素材${ROMAN[r.rank]}になる</span>` : ''}
      <span class="load-up">魔力負荷 ＋${r.rank}</span>
      <span class="player-price">${shard(price)}</span>
      <button type="button" class="ui-btn primary buy" data-buy="${i}" ${sold || run.shards < price ? 'disabled' : ''}>買う ${shard(price)}</button>
    </article>`;
  }).join('');

  $('[data-services]').innerHTML = `
    <div class="service"><div><b>休息</b><small>生存者の最大 HP・MP の30%を回復。1回まで</small></div>
      <button type="button" class="ui-btn" data-rest ${run.rested || run.shards < REST_PRICE ? 'disabled' : ''}>${run.rested ? '休んだ' : `休む ${shard(REST_PRICE)}`}</button></div>
    <div class="service"><div><b>リロール</b><small>ショップの品ぞろえを更新。行うたびにコストが10上昇</small></div>
      <button type="button" class="ui-btn" data-reroll ${run.shards < rerollPrice() ? 'disabled' : ''}>リロール ${shard(rerollPrice())}</button></div>`;

  const pick = state.sellPick && RELICS[state.sellPick];
  $('[data-sell]').innerHTML = `
    <div><h3 class="sub-head" style="margin-top:0">所持の淵遺物</h3>
      <div class="relic-grid">${run.relics.map(key => icon(key, `data-sell-pick="${key}" aria-pressed="${state.sellPick === key}"`, false, 'button')).join('') || '<p class="empty">なし</p>'}</div>
      <h3 class="sub-head">汎用素材</h3>
      <div class="material-row">${Object.entries(run.materials).map(([rank, n]) => `<span class="material">素材${ROMAN[rank]} ×${n}</span>`).join('') || '<p class="empty">なし</p>'}</div>
      <p class="empty small" style="margin-top:6px">汎用素材は売れない</p></div>
    <article class="sell-detail">${pick ? `${icon(state.sellPick, '', true)}<h4>${esc(pick.name)}</h4>
      <div class="meta">${cat(pick.cat)} ランク ${ROMAN[pick.rank]}</div>
      <p class="text" style="margin:0;line-height:1.7">${esc(pick.text)}</p>
      <p class="note">買値 ${PRICE[pick.rank]} の3分の1。手放しても魔力負荷は減らない</p>
      <button type="button" class="ui-btn primary" data-sell-do>売る（${shard(SELL(pick.rank))}）</button>`
      : '<p class="empty">売る淵遺物を選ぶ</p>'}</article>`;
}

function renderNormal() {
  $('[data-normal-before]').textContent = run.shards;
  $('[data-normal-after]').textContent = run.shards + 15;
}

function renderElite() {
  $('[data-elite-load]').textContent = run.load;
  $('[data-elite-cards]').innerHTML = run.eliteCards.map(key => {
    const r = RELICS[key];
    return `<button type="button" class="reward-card" data-elite="${key}" aria-pressed="${run.elitePick === key}" ${state.viewer === 'host' ? '' : 'tabindex="-1"'}>
      ${icon(key, '', true)}<h3>${esc(r.name)}</h3>
      <div class="meta">${cat(r.cat)}<span>ランク ${ROMAN[r.rank]}</span></div>
      <p class="text">${esc(r.text)}</p>
      <span class="load-up">魔力負荷 ＋${r.rank}</span></button>`;
  }).join('');
  $('[data-elite-take]').disabled = !run.elitePick;
}

function renderMapbit() {
  const rows = [
    [4, ['battle', 'miasma']], [5, ['elite', 'battle', 'battle']], [6, ['battle', 'merchant']], [7, ['miasma', 'battle', 'elite']],
  ];
  const label = {battle: '通常戦闘', elite: '精鋭戦闘', miasma: '魔素だまり', merchant: '行商人'};
  const node = type => `<span class="mnode t-${type}" title="${label[type]}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[type]}</svg></span>`;
  $('[data-mapbit]').innerHTML = rows.map(([floor, types]) =>
    `<div class="mapbit-row is-band"><span>${floor}F</span><div>${types.map(node).join('')}</div></div>`).join('');
  $('[data-legend]').innerHTML = Object.keys(label).map(type => `<span>${node(type)}${label[type]}</span>`).join('')
    + '<span>点線の帯：保証の範囲（4〜7F）</span>';
}

function log(line) {
  $('[data-log]').insertAdjacentHTML('beforeend', `<p class="sys">${esc(line)}</p>`);
  $('[data-log]').scrollTop = 1e9;
}

function render() {
  document.body.dataset.viewer = state.viewer;
  document.body.dataset.screen = state.screen;
  document.querySelectorAll('[data-set]').forEach(b => b.setAttribute('aria-pressed', String(state[b.dataset.set] === b.dataset.value)));
  $('[data-viewer-label]').textContent = state.viewer === 'host' ? 'リオ（ホスト）' : 'ミナ（プレイヤー）';
  const where = {shop: '6F 行商人', town: '10F 町', normal: '3F 制圧', elite: '5F 報酬', mapbit: '地図'}[state.screen];
  $('[data-strip-state]').textContent = `ラン中 · T1 · ${where}`;
  $('[data-strip-load]').textContent = run.load;
  $('[data-strip-shards]').textContent = run.shards;
  $('[data-dock-count]').textContent = run.relics.length;
  renderShop(); renderNormal(); renderElite(); renderMapbit();
}

// 淵遺物の購入と売却だけ確認する（負荷は減らず、売った遺物は戻らない）。休息とリロールは確認しない。
let pending = null;
function openConfirm(action) {
  pending = action;
  const buying = action.kind === 'buy';
  const key = buying ? run.stock[action.index].key : action.key, r = RELICS[key];
  const delta = buying ? -PRICE[r.rank] : SELL(r.rank);
  const loadAfter = buying ? run.load + r.rank : run.load;
  const owned = buying && run.relics.includes(key);
  const up = STAGES.filter(x => x.at > run.load && x.at <= loadAfter);
  $('[data-confirm-title]').textContent = `${r.name}を${buying ? '買う' : '売る'}`;
  $('[data-confirm-body]').innerHTML = `
    <div class="confirm-relic">${icon(key)}<span>${cat(r.cat)} ランク ${ROMAN[r.rank]}${owned ? '<br><small>所持済み：素材' + ROMAN[r.rank] + 'になる</small>' : ''}</span></div>
    <dl class="confirm-rows">
      <dt>核片</dt><dd>${shard(run.shards)} → ${shard(run.shards + delta)}</dd>
      ${buying ? `<dt>魔力負荷</dt><dd>${run.load} → <b class="load-after">${loadAfter}</b></dd>` : ''}
    </dl>
    ${up.map(x => `<p class="stage-alert">購入後：負荷段階${stageOf(x.at)}（${esc(x.cost)}を得る）</p>`).join('')}`;
  $('[data-confirm-ok]').textContent = buying ? '買う' : '売る';
  $('[data-confirm]').showModal();
}
function confirmed() {
  if (!pending) return;
  if (pending.kind === 'buy') {
    const item = run.stock[pending.index], r = RELICS[item.key];
    run.shards -= PRICE[r.rank]; run.load += r.rank; item.sold = true; delete run.pins[item.key];
    log(`${r.name} を核片${PRICE[r.rank]}で買った。${gain(item.key)}（魔力負荷 ＋${r.rank}）`);
  } else {
    const r = RELICS[pending.key];
    run.relics = run.relics.filter(k => k !== pending.key); run.shards += SELL(r.rank);
    log(`${r.name} を売った（核片 ＋${SELL(r.rank)}。魔力負荷は ${run.load} のまま）`);
    state.sellPick = null;
  }
  pending = null; render(); bump();
}

function gain(key) {
  const r = RELICS[key];
  if (run.relics.includes(key)) { run.materials[r.rank] = (run.materials[r.rank] || 0) + 1; return `${r.name} は所持済み。素材${ROMAN[r.rank]}を得た`; }
  run.relics.push(key); return `${r.name} を手に入れた`;
}

document.addEventListener('click', event => {
  const t = event.target;
  const set = t.closest('[data-set]');
  if (set) { state[set.dataset.set] = set.dataset.value; render(); return; }
  if (t.closest('[data-reset]')) { run = fresh(); state.sellPick = null; $('[data-log]').innerHTML = ''; render(); return; }
  const tab = t.closest('[data-tab]');
  if (tab) { state.tab = tab.dataset.tab; renderShop(); return; }

  if (state.viewer === 'player') {
    // プレイヤーは品の札に推薦ピン（1つの場面で1本）
    const good = t.closest('[data-good]');
    if (good && !good.classList.contains('is-sold')) {
      const key = run.stock[Number(good.dataset.good)].key;
      const had = (run.pins[key] || []).includes('ミ');
      Object.keys(run.pins).forEach(k => { run.pins[k] = run.pins[k].filter(w => w !== 'ミ'); });
      if (!had) run.pins[key] = [...(run.pins[key] || []), 'ミ'];
      renderShop();
    }
    return;
  }

  const buy = t.closest('[data-buy]');
  if (buy && !buy.disabled) { openConfirm({kind: 'buy', index: Number(buy.dataset.buy)}); return; }
  if (t.closest('[data-confirm-cancel]')) { $('[data-confirm]').close(); return; }
  if (t.closest('[data-confirm-ok]')) { $('[data-confirm]').close(); confirmed(); return; }
  if (t.closest('[data-rest]')) {
    run.shards -= REST_PRICE; run.rested = true; log(`休息：核片${REST_PRICE}。生存者の HP・MP を30%回復`); render(); bump(); return;
  }
  if (t.closest('[data-reroll]')) {
    const price = rerollPrice();
    run.shards -= price; run.rerolls += 1;
    const pool = [...STOCK_POOL].sort(() => Math.random() - .5).slice(0, 3);
    run.stock = pool.map(key => ({key, sold: false})); run.pins = {};
    log(`品ぞろえを更新した（核片${price}）`); render(); bump(); return;
  }
  const sellPick = t.closest('[data-sell-pick]');
  if (sellPick) { state.sellPick = sellPick.dataset.sellPick; renderShop(); return; }
  if (t.closest('[data-sell-do]') && state.sellPick) { openConfirm({kind: 'sell', key: state.sellPick}); return; }
  if (t.closest('[data-leave]')) { log('店を出た'); state.screen = 'mapbit'; render(); return; }
  if (t.closest('[data-back-map]')) { run.shards += 15; log('3F 制圧。核片 ＋15'); state.screen = 'mapbit'; render(); return; }

  const elite = t.closest('[data-elite]');
  if (elite) { run.elitePick = elite.dataset.elite; renderElite(); return; }
  if (t.closest('[data-elite-take]') && run.elitePick) {
    const r = RELICS[run.elitePick];
    run.shards += 30; run.load += r.rank;
    log(`5F 精鋭：${gain(run.elitePick)}。核片 ＋30（魔力負荷 ＋${r.rank}）`);
    run.elitePick = null; state.screen = 'mapbit'; render(); return;
  }
  if (t.closest('[data-elite-skip]')) {
    run.shards += 60; log('5F 精鋭：淵遺物を見送った。核片 ＋60（2倍）');
    run.elitePick = null; state.screen = 'mapbit'; render();
  }
});

const params = new URLSearchParams(location.search);
for (const key of ['viewer', 'screen']) if (params.get(key)) state[key] = params.get(key);
log('6F 行商人のマスに入った');
render();
