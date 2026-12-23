// 試作のための架空の卓。人物・台詞・出目はここだけに置く。
import * as C from './clips.mjs'
import * as H from './hollow.mjs'

export const SKILLS = ['五感', '採取', '本能', '鑑定', '対話', '尋問', '諜報', '窃取', '隠密', '運動', '制作', '回避']
const people = [
  { id: 'ryuka', name: 'リュカ', look: [0, 0], color: '#5fc4ff', x: -300, h: 262, speed: 7, hp: 42, max: 42, side: 'ally', skills: { 運動: 3, 隠密: 2, 五感: 1, 回避: 2, 鑑定: 0 } },
  { id: 'mirei', name: 'ミレイ', look: [1, 0], color: '#ffb45f', x: -95, h: 250, speed: 9, hp: 31, max: 31, side: 'ally', skills: { 五感: 2, 鑑定: 3, 対話: 2, 隠密: 1 } },
  { id: 'kai', name: 'カイ', look: [0, 150], color: '#b89bff', x: 110, h: 250, speed: 4, hp: 38, max: 38, side: 'ally', skills: { 本能: 3, 運動: 1, 隠密: 0, 尋問: 2 } },
]
export const foes = [
  { id: 'wolf', name: '人狼型シュラーカー', look: [2, 0], color: '#ff7d6b', x: 215, y: -26, h: 275, speed: 6, hp: 40, max: 40, side: 'enemy' },
  { id: 'scout', name: '小人型シュラーカー', look: [3, 0], color: '#ff9f7a', x: 388, y: 20, h: 184, speed: 5, hp: 15, max: 15, side: 'enemy' },
]
export const initial = () => ({
  screen: 'stage', mode: 'explore', place: ['inn'], title: { name: '宿場町ラドナ', sub: '日暮れ' }, people: structuredClone(people), foes: [],
  speech: null, tell: null, ask: null, roll: null, card: null, event: null, clues: [], relics: [], load: 12, dark: 0, spot: null, order: null, marks: [], map: { floor: 0 }, log: [],
})

const N = (x, k, ...to) => ({ x, k, to })
export const tier1 = {
  tier: 1, first: 1, floor: 3, at: 0, path: { 1: 0, 2: 1, 3: 0 }, pins: {},
  rows: [
    [N(-1, 'battle', 0, 1), N(.1, 'battle', 1), N(1.1, 'battle', 2)], [N(-1.1, 'battle', 0), N(-.1, 'battle', 0, 1), N(1, 'elite', 1)],
    [N(-.5, 'elite', 0, 1), N(.6, 'battle', 1, 2)], [N(-1, 'pool', 0), N(.1, 'battle', 0), N(1.1, 'chest', 0)], [N(0, 'camp', 0, 1, 2)],
    [N(-1, 'battle', 0), N(0, 'pool', 0, 1), N(1, 'shop', 1)], [N(-.6, 'elite', 0, 1), N(.6, 'battle', 1, 2)], [N(-1, 'battle', 0), N(0, 'chest', 0), N(1, 'battle', 0)],
    [N(0, 'camp', 0)], [N(0, 'boss')]].map(nodes => ({ nodes })),
}
export const tier2 = {
  tier: 2, first: 11, floor: 11, at: 0, path: { 11: 0 }, pins: {},
  rows: [[N(0, 'town', 0, 1, 2)], [N(-1, 'battle', 0), N(0, 'battle', 0, 1), N(1, 'elite', 1)], [N(-.6, 'pool', 0, 1), N(.6, 'battle', 1)], [N(-.6, 'battle', 0), N(.6, 'elite', 0)], [N(0, 'camp')]].map(nodes => ({ nodes })),
}
export const POOL = {
  text: '壁一面の晶石が、誰かの声で囁いている。耳を澄ませば、言葉が聞き取れそうだ。',
  choices: [{ label: '声に応える', skill: '対話', target: 9 }, { label: '晶石を砕いて黙らせる', skill: '運動', target: 8 }, { label: '囁きを書き留める' }, { label: '通り過ぎる' }],
}
export const RELIC = { name: '囁きの耳飾り', rank: 'II', body: '自分の攻撃が命中した時、FPを1得る。', load: 5, color: '#5fd6d2' }
export const CLUE = ['擦れた紋章', '門柱の紋章は、三日以内に誰かが触れている。指の跡は、内側から付いていた。']
export const RUN = {
  floor: 23, title: '青晶坑の先遣隊', marks: [[3, 'elite', '精鋭を制圧'], [4, 'pool', '囁く晶洞'], [10, 'boss', 'T1 のボスを制圧'], [15, 'camp', '全員で野営'], [19, 'elite', '精鋭を制圧'], [23, 'fall', '撤退']],
  relics: ['#5fd6d2', '#e2556b', '#e0a65a', '#86b9ff', '#c1a0ff', '#e2556b', '#5fd6d2'],
  cards: [['ryuka', '決着の一撃 4回', '最大威力 31（10F ボス戦闘）'], ['mirei', '判定成功 5回', '4F で囁きに応え、耳飾りを入手'], ['kai', '味方を庇った 3回', '19F でミレイへの攻撃を防御']],
}

const say = (id, text, reacts, hold) => ({ make: () => C.speak(id, text, reacts), hold })
const strike = q => ({ make: s => C.strike(s, q) })
export const HITS = {
  light: { by: 'mirei', to: 'scout', skill: '火花', base: 11, dice: [5], heavy: false },
  heavy: { by: 'ryuka', to: 'wolf', skill: '三連斬', base: 6, dice: [4, 5, 3], heavy: true },
}
export const chapters = [['explore', '探索'], ['battle', '戦闘の前後'], ['hollow', 'ホロウ'], ['record', '遠征の記録']]
// 通し再生。遊ぶ順のまま、同じ部品を時刻で並べる。
export const tour = [
  { chapter: 'explore', make: () => C.tell('宿場町の夕暮れ。遺跡から戻らない調査隊を捜してほしい、と宿の主人は言った。') },
  say('ryuka', '三日も戻らないなら、急いだ方がいい。', [['mirei', 'agree', .9]]),
  say('kai', '……宿代は、前払いだったのか？', [['ryuka', 'laugh', 1], ['mirei', 'laugh', 1.15]]),
  { make: () => C.scene(['road']), hold: .6 },
  { make: s => C.ask(s, { ids: ['ryuka', 'mirei', 'kai'], skill: '隠密', target: 8 }), hold: 1 },
  { make: s => C.roll(s, [[4, 3], [5, 4], [2, 3]]), hold: 1.6 },
  { make: () => C.scene(['ruin']), hold: .6 },
  { make: () => C.tell('門柱に、擦れた紋章が残っている。') },
  { make: s => C.ask(s, { ids: ['mirei'], skill: '鑑定', target: 9 }), hold: 1.1 },
  { make: s => C.roll(s, [[2, 5]]), hold: 1.4 },
  { make: () => C.clue(...CLUE) },
  say('mirei', '内側から……？　出ようとした人がいる。', [['kai', 'think', .8], ['ryuka', 'surprise', 1.1]]),
  { chapter: 'battle', make: () => C.ambush(foes), hold: .5 },
  strike(HITS.light),
  { make: s => C.strike(s, HITS.heavy), hold: .2 },
  { make: () => C.victory('調査隊の足跡は、さらに下へ続く'), hold: .5 },
  { chapter: 'hollow', make: () => H.enterMap(tier1, '入穴 3F に到着'), hold: .8 },
  { make: () => H.pin('mirei', '4:0'), hold: .3 }, { make: () => H.pin('kai', '4:0'), hold: .6 },
  { make: s => H.descend(s, 0), hold: .4 },
  { make: () => C.tell(POOL.text) },
  { make: s => C.ask(s, { ids: ['mirei'], skill: '対話', target: 9 }), hold: .9 },
  { make: s => C.roll(s, [[3, 4]]), hold: 1.3 },
  { make: s => H.relic(s, RELIC) },
  { make: () => H.backToMap(), hold: .5 },
  { make: s => H.nextTier(s, tier2), hold: .9 },
  { chapter: 'record', make: () => H.expeditionEnd(RUN), hold: 4 },
]
