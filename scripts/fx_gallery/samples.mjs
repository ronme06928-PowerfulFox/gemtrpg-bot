// 演出の見本。値はこのファイルに集約する。
const sample = (id, effect, label, params = {}, anchor = '.portrait') =>
  ({ id, effect, label, params, anchor, level: 'normal' });

export const effectSamples = [
  ...['full', 'band', 'missing', 'long'].map(mode => sample(`gem-${mode}`, 'gem-blessing',
    `宝石の加護 / ${mode}`, { mode: mode === 'band' ? 'band' : 'full', actorName: mode === 'long' ? '星々の記憶を受け継ぐ永遠なる旅人'.repeat(3) : '加護を受ける者',
      skillName: mode === 'long' ? '夜明けまで続く宝石の永遠の祈り'.repeat(3) : '宝石に宿る祈り',
      ...(mode === 'missing' ? {} : { image: '/static/images/characters/女冒険者.png' }) }, '.stage')),
  ...['victory', 'defeat'].map(outcome => sample(`conclusion-${outcome}`, 'combat-conclusion', `戦闘終結 / ${outcome}`, { outcome }, '.stage')),
  sample('float-damage', 'float-text', 'HP −9', { text: '−9', tone: 'damage' }),
  sample('float-heal', 'float-text', 'HP +12', { text: '+12', tone: 'heal' }),
  sample('chat', 'chat-dice', '2d6+5 → 13', {
    text: '13', range: { min: 7, max: 17 },
  }, '.chat-total'),
  sample('chat-unknown', 'chat-dice', '合計 18 / 式不明', { text: '18' }, '.chat-total'),
];
