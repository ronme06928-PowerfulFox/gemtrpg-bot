(function () {
  const relics = window.HollowRelics;
  const pins = window.HollowPins;
  const esc = value => window.CatalogWorkspaceParts.h(value ?? '');
  const labels = {buy:'買う', sell:'売る', fusion:'虚夢変転'};
  const button = (label, action, {primary = false, disabled = false, key = '', name = ''} = {}) =>
    `<button type="button" class="hollow-route-btn${primary ? ' primary' : ''}" data-shop-action="${action}"
      ${key ? `data-key="${esc(key)}"` : ''} ${name ? `aria-label="${esc(name)}"` : ''}
      ${disabled ? 'disabled' : ''}>${label}</button>`;
  const price = amount => relics.shards(`核片 ${amount}`);
  const figure = `<svg class="hollow-merchant-figure" viewBox="0 0 120 150" aria-hidden="true">
    <defs>
      <radialGradient id="hollow-merchant-lamp"><stop stop-color="#ffe7a8"/><stop offset=".5" stop-color="#f0b84a" stop-opacity=".7"/><stop offset="1" stop-color="#f0b84a" stop-opacity="0"/></radialGradient>
      <linearGradient id="hollow-merchant-robe" x2="0" y2="1"><stop stop-color="#8fd6d6" stop-opacity=".55"/><stop offset="1" stop-color="#8fd6d6" stop-opacity="0"/></linearGradient>
    </defs>
    <path d="M60 14c-13 0-22 10-22 23 0 9 4 15 8 19-14 6-22 22-24 44-1 14 2 30 6 44h64c4-14 7-30 6-44-2-22-10-38-24-44 4-4 8-10 8-19 0-13-9-23-22-23Z" fill="url(#hollow-merchant-robe)" stroke="#a9e6e6" stroke-opacity=".5"/>
    <path d="M44 30c4-10 28-10 32 0l-4 12H48Z" fill="#0a1220" opacity=".8"/>
    <line x1="92" y1="66" x2="92" y2="84" stroke="#a9e6e6" stroke-opacity=".6"/>
    <circle class="hollow-merchant-lamp" cx="92" cy="94" r="24" fill="url(#hollow-merchant-lamp)"/>
    <rect x="86" y="84" width="12" height="18" rx="3" fill="#f6d27a" stroke="#6b4a12"/>
    </svg>`;
  let scene, tab = 'buy', selected, dialog, pending;

  function offerView(state, manage, offer) {
    const {card, relic_id:id, price:cost, sold} = offer;
    if (!card) return '';
    const run = state.hollow.run;
    const affordable = cost <= run.shards;
    const pinnable = !manage && !sold && affordable && pins.canPin(state);
    const marks = pins.marks(state, id);
    const label = price(cost);
    const control = manage && !sold
      ? button(`買う · ${label}`,'buy',{key:id, primary:true, disabled:!affordable})
      : label;
    const footer = `<span class="hollow-shop-price">${control}
      ${sold ? '<b class="hollow-shop-sold">売約済み</b>' : affordable ? '' : '<small>所持不足</small>'}</span>`;
    return `<div class="hollow-shop-offer${sold ? ' is-sold' : ''}">
      ${relics.rewardCard(card, run, pinnable ? `type="button" ${pins.attrs(state, id)}` : '', marks, footer)}</div>`;
  }

  function buyView(state, manage, store) {
    const run = state.hollow.run;
    const hint = pins.hint(state, manage);
    const service = (name, detail, action, cost, done = false) => `<div class="hollow-shop-service">
      <div><b>${name}</b><small>${detail}</small></div>
      ${manage ? button(done ? '利用済み' : price(cost), action, {disabled:done || cost > run.shards,
        name:done ? `${name} 利用済み` : `${name} 核片 ${cost}`}) : done ? '<span>利用済み</span>' : price(cost)}</div>`;
    return `<div class="hollow-shop-goods">${store.stock.map(offer => offerView(state, manage, offer)).join('') ||
      '<p class="hr-sub">品がありません</p>'}</div>
      <div class="hollow-shop-services">
        ${service('休息','生存者の最大HP・MPの30% · 1回まで','rest',store.rest_price,store.rest_bought)}
        ${service('リロール','品ぞろえを引き直す','reroll',store.reroll_price)}</div>
      ${hint ? `<p class="hollow-pin-hint">${esc(hint)}</p>` : ''}`;
  }

  function sellView(run, store) {
    const cards = run.relic_cards.filter(card => Object.hasOwn(store.sell_prices, card.id));
    const item = cards.find(card => card.id === selected);
    return `<div class="hollow-shop-sell"><section><h3>所持の淵遺物</h3><div class="hollow-shop-relics">
      ${cards.map(card => `<button type="button" data-shop-action="pick" data-key="${esc(card.id)}"
        aria-label="${esc(card.name)}" aria-pressed="${card === item}">${relics.icon(card)}<span>${esc(card.name)}</span></button>`).join('') ||
        '<p class="hr-sub">売れる淵遺物がありません</p>'}</div></section>
      <section class="hr-detail" aria-label="売却の詳細">${item ? `${relics.icon(item,'is-big')}<h3>${esc(item.name)}</h3>
        ${relics.metadata(item)}${relics.description(item,true)}<p class="hr-sub">売却後も魔力負荷は残ります</p>
        ${button(`売る · ${price(store.sell_prices[item.id])}`,'sell',{key:item.id,primary:true})}`
        : '<p class="hr-sub">売る淵遺物を選んでください</p>'}</section></div>`;
  }

  function render(state, manage) {
    const run = state.hollow.run;
    const event = run.current_event;
    const {shop} = event;
    const active = manage ? tab : 'buy';
    const tabs = run.fusion ? ['buy','sell','fusion'] : ['buy','sell'];
    return `<section class="hr-screen hollow-shop">
      <header class="hr-head"><small>${run.floor}F</small><h2>${run.fusion ? 'ボス前の店' : '行商人'}</h2></header>
      <div class="hollow-shop-body"><aside class="hollow-merchant">${figure}<h3>${esc(event.name)}</h3>
        <p>${esc(event.text)}</p><div class="hollow-shop-purse">${relics.shards(`<b>${run.shards}</b> 核片`)}</div>
        ${relics.loadView(run,false)}</aside>
        <div class="hollow-shop-main">
          ${manage ? `<div class="hollow-shop-tabs" role="group" aria-label="店のメニュー">${tabs.map(key =>
            `<button type="button" data-shop-action="tab" data-key="${key}" aria-pressed="${active === key}">${labels[key]}</button>`).join('')}</div>` : ''}
          ${active === 'sell' ? sellView(run, shop) : active === 'fusion' ? relics.fusionView(run,true) : buyView(state, manage, shop)}
          ${!manage && run.fusion ? relics.fusionView(run,false) : ''}
        </div></div>
      ${manage ? `<footer class="hr-actions"><button class="hollow-route-btn danger" data-route-action="retreat">撤退</button>
        ${button(run.fusion ? '店を出てボスへ' : '店を出る','leave',{primary:true})}</footer>` : ''}
      </section>`;
  }

  function confirmation(run, action, item, cost) {
    const buying = action === 'buy';
    const after = run.mana_load + item.rank;
    const crossed = buying ? (run.load_stage?.stages || []).map((stage, index) =>
      stage.threshold > run.mana_load && stage.threshold <= after
        ? `<p class="hollow-shop-alert">購入後：負荷段階${index + 1}（${esc(stage.name)}を得る）</p>` : '').join('') : '';
    return `<div class="hollow-shop-confirm-item">${relics.icon(item)}<div><h3>${esc(item.name)}</h3>${relics.metadata(item)}</div></div>
      <dl><dt>核片</dt><dd>${relics.shards(`${run.shards} → ${run.shards + (buying ? -cost : cost)}`)}</dd>
      ${buying ? `<dt>魔力負荷</dt><dd class="hollow-shop-load">${run.mana_load} → ${after}</dd>` : ''}</dl>${crossed}`;
  }

  function trade(run, action, id) {
    const shop = run.current_event.shop;
    if (action === 'buy') {
      const offer = shop.stock.find(offer => offer.relic_id === id);
      if (!offer?.card || offer.sold || offer.price > run.shards) return null;
      return confirmation(run, action, offer.card, offer.price);
    }
    const item = run.relic_cards.find(card => card.id === id);
    return item && Object.hasOwn(shop.sell_prices, id) ? confirmation(run, action, item, shop.sell_prices[id]) : null;
  }

  function sync(state, manage) {
    const run = state?.hollow.run;
    const event = run?.current_event;
    const key = event?.type === 'merchant' && !event.resolved ? run.floor : null;
    if (scene !== key || !manage) {
      tab = 'buy';
      selected = null;
    }
    scene = key;
    if (pending && (!manage || key !== pending.floor || event.shop.rerolls !== pending.rerolls ||
        trade(run, pending.action, pending.id) !== pending.body)) {
      pending = null;
      dialog.close('cancel');
    }
  }

  function openConfirm(run, action, id, send) {
    const body = trade(run, action, id);
    if (!body || dialog?.open) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'hollow-window hollow-shop-confirm';
      dialog.dataset.theme = 'abyss';
      dialog.setAttribute('aria-labelledby','hollow-shop-confirm-title');
      dialog.onclose = event => {
        const confirmed = pending;
        pending = null;
        if (event.currentTarget.returnValue === 'confirm') confirmed?.send();
      };
      document.body.append(dialog);
    }
    const {rerolls} = run.current_event.shop;
    const label = labels[action];
    pending = {body, floor:run.floor, rerolls, action, id, send:() =>
      send(action, {relic_id:id, ...(action === 'buy' ? {rerolls} : {})})};
    dialog.returnValue = '';
    dialog.innerHTML = `<header><h2 id="hollow-shop-confirm-title">${action === 'buy' ? '購入' : '売却'}の確認</h2></header>
      ${body}<form method="dialog"><button class="hollow-route-btn" value="cancel" autofocus>キャンセル</button>
      <button class="hollow-route-btn primary" value="confirm">${label}</button></form>`;
    dialog.showModal();
  }

  function click(control, run, paint, send) {
    const {shopAction:action, key} = control.dataset;
    if (action === 'tab') { tab = key; return paint(); }
    if (action === 'pick') { selected = key; return paint(); }
    if (action === 'buy' || action === 'sell') return openConfirm(run, action, key, send);
    return send(action, action === 'reroll' ? {rerolls:run.current_event.shop.rerolls} : {});
  }

  function close() {
    pending = scene = selected = null;
    tab = 'buy';
    dialog?.remove();
    dialog = null;
  }

  window.HollowShop = {sync,close,render,confirmation,click};
})();
