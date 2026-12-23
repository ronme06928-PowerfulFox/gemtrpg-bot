const VARIANTS = {now: '現行', scale: '8段階', contrast: '8段階＋強弱'};
const params = new URLSearchParams(location.search);
const embed = params.has('embed');
const card = (id, name, category, rank, effect_text, cost_text = '') =>
  ({id, name, category, rank, effect_text, cost_text, target_text: '味方全体'});
const owned = [
  card('ore', '奇妙な紋様の鉄鉱石', '亀裂', 1, '味方の打撃スキルが的中した時、対象に2ラウンドの亀裂1を付与。味方1人につき1ラウンドに1回まで。'),
  card('skinner', '錆びた皮剥ぎ', '出血', 1, '出血を付与するとき、付与量＋1。'),
];
const goods = [
  card('miner', '最優秀炭鉱夫の証', '打撃', 2, '（1・2番目）打撃スキルが的中した時、的中させた本人がFPを1得る。対象の1人につき1ラウンドに1回まで。'),
  card('ration', '食べかけの非常食', '汎用', 1, 'ラウンド終了時、出撃中で生存している味方のうち現在HPが最も低い1人のHPを5回復する。'),
  owned[0],
];
const prices = [0, 30, 50];
const run = {
  floor: 6, shards: 75, mana_load: 12, relics: owned.map(item => item.id), relic_cards: owned,
  load_stage: {level: 0, next_threshold: 14, stages: [{threshold: 14, name: '発熱'}, {threshold: 20, name: '発熱の悪化'}]},
  current_event: {
    type: 'merchant', name: '灯の行商人', text: '「……灯の油代だけ置いていきな。核の欠片でいい」',
    shop: {
      rest_price: 25, rest_bought: false, reroll_price: 10, rerolls: 0, sell_prices: {ore: 10, skinner: 10},
      stock: goods.map(item => ({card: item, relic_id: item.id, price: prices[item.rank], sold: false})),
    },
  },
};
const state = {hollow: {run, members: [], host_user_id: 'host'}};
const view = document.querySelector('#hollow-map-view');
const side = document.querySelector('.proto-side');

function paint() {
  window.HollowShop.sync(state, true);
  view.innerHTML = window.HollowShop.render(state, true);
}

function send(action, args) {
  const {shop} = run.current_event;
  if (action === 'buy') {
    const offer = shop.stock.find(row => row.relic_id === args.relic_id);
    offer.sold = true;
    run.shards -= offer.price;
    run.mana_load += offer.card.rank;
    const {stages} = run.load_stage;
    run.load_stage = {stages, level: stages.filter(row => row.threshold <= run.mana_load).length,
      next_threshold: stages.find(row => row.threshold > run.mana_load)?.threshold};
  } else if (action === 'sell') {
    run.shards += shop.sell_prices[args.relic_id];
    run.relic_cards = run.relic_cards.filter(item => item.id !== args.relic_id);
    run.relics = run.relic_cards.map(item => item.id);
  } else if (action === 'rest') {
    shop.rest_bought = true;
    run.shards -= shop.rest_price;
  }
  paint();
}

function setVariant(name) {
  document.body.dataset.variant = name;
  side.hidden = true;
  document.body.classList.remove('is-side');
  mark();
}

function mark() {
  const open = !side.hidden;
  for (const button of document.querySelectorAll('.proto-bar button')) {
    button.setAttribute('aria-pressed', String('side' in button.dataset
      ? open : !open && button.dataset.variant === document.body.dataset.variant));
  }
}

function fitSide() {
  for (const figure of side.children) {
    const scale = figure.clientWidth / 865;
    const frame = figure.querySelector('iframe');
    frame.style.cssText = `width:865px;height:840px;transform:scale(${scale});margin-bottom:${840 * (scale - 1)}px`;
  }
}

function openSide() {
  side.innerHTML ||= Object.entries(VARIANTS).map(([key, label]) =>
    `<figure><figcaption>${label}</figcaption><iframe title="${label}" src="?embed&v=${key}"></iframe></figure>`).join('');
  side.hidden = false;
  document.body.classList.add('is-side');
  fitSide();
  mark();
}

view.addEventListener('click', event => {
  const control = event.target.closest('[data-shop-action]');
  if (control) window.HollowShop.click(control, run, paint, send);
});
document.querySelector('.proto-bar').addEventListener('click', event => {
  const {dataset} = event.target.closest('button') || {dataset: {}};
  if (dataset.variant) setVariant(dataset.variant);
  else if ('side' in dataset) openSide();
});
addEventListener('keydown', event => {
  const name = Object.keys(VARIANTS)[event.key - 1];
  if (name && !embed) setVariant(name);
});
addEventListener('resize', fitSide);

document.body.classList.toggle('is-embed', embed);
setVariant(Object.hasOwn(VARIANTS, params.get('v')) ? params.get('v') : 'now');
paint();
