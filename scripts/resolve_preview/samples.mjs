import { sceneSamples, characters } from '../fx_gallery/samples.mjs';
import { exchangeOf } from '../fx_gallery/exchange.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
const skillIds = {
  'ally-win': ['Pb-01', 'E-04'],
  'enemy-ko': ['Ps-01', 'E-05'],
  'long-names': ['Ms-06', 'Pb-10'],
  'one-sided': ['Pb-04', null],
  summation: ['E-11', 'Ps-01'],
  fizzle: ['Pp-06', 'E-04'],
  silhouette: ['Pb-07', 'Ps-03'],
  'mass-individual': ['E-33', 'Ps-01'],
};
function fromGallery(source, id, label, order) {
  const sample = copy(sceneSamples.find(row => row.id === source));
  sample.id = id;
  sample.label = label;
  sample.skillIds = { attacker: skillIds[id][0], defender: skillIds[id][1] };
  sample.step.attackerSkillId = sample.skillIds.attacker;
  sample.step.defenderSkillId = sample.skillIds.defender;
  delete sample.step.attackerSkillNameHint;
  delete sample.step.defenderSkillNameHint;
  sample.state.characters = ['a', 'd', 'e', 'f'].map((key, i) => ({ ...characters[order[i]], id: key }));
  return sample;
}
const allyWin = fromGallery('many-lines', 'ally-win', '01 · 味方勝利 / 戦慄殺到と破裂', [0, 1, 2, 3]);
allyWin.step.applied.fired_effects = [{ kind: 'grant', actor_id: 'a', target_id: 'd', name: '破裂', status: '破裂', delta: 3 }, { kind: 'effect', term_id: 'W-07', name: '戦慄殺到', actor_id: 'a', target_id: 'd',
  results: [{ name: 'MP', delta: -5 }, { name: 'buff:混乱(戦慄殺到)', delta: 1 }] }];
allyWin.step.applied.statuses = [];
const enemyKo = fromGallery('fear-ko', 'enemy-ko', '02 · 敵勝利 / 味方が戦闘不能', [3, 2, 1, 0]);
enemyKo.step.outcome = 'defender_win';
enemyKo.step.exchange = exchangeOf({ winner: 'defender', powers: [4, 8], ranges: [[4, 12], [2, 8]], damage: [{ target_id: 'a', hp: 8, hp_after: 0, source: 'dice' }] });
enemyKo.step.applied = { statuses: [], fired_effects: [] };
enemyKo.step.stacks.d.after = copy(enemyKo.step.stacks.d.before);
const longNames = fromGallery('many-lines', 'long-names', '03 · 長い名前 / 長いスキル文章', [1, 3, 0, 2]);
longNames.state.characters[0].name = '夜明けを待つ蒼天の誓いを継ぎし放浪の剣士';
longNames.state.characters[1].name = '星々の記憶と古き王国の意志を守る最後の騎士';
longNames.nameOverrides = {
  attacker: '幾千の夜を越え暁の彼方へと捧ぐ終わりなき剣',
  defender: '忘れ去られた星々の祈りを抱く永遠なる防壁',
};
const oneSided = fromGallery('rupture', 'one-sided', '04 · 一方攻撃 / 破裂爆発', [3, 1, 0, 2]);
const summation = fromGallery('summation', 'summation', '05 · 広域-合算 / 1人分の段', [2, 0, 3, 1]);
const fizzle = fromGallery('fear-ko', 'fizzle', '06 · 不発', [0, 2, 1, 3]);
fizzle.step.kind = 'fizzle';
fizzle.step.outcome = 'fizzle';
fizzle.step.exchange = null;
fizzle.step.applied = { statuses: [], fired_effects: [] };
fizzle.step.stacks.d.after = copy(fizzle.step.stacks.d.before);
const silhouette = fromGallery('rupture', 'silhouette', '07 · 立ち絵なし / シルエット', [2, 3, 0, 1]);
silhouette.step.kind = 'clash';
silhouette.step.exchange = exchangeOf({ damage: [{ target_id: 'd', hp: 9, hp_after: 21, source: 'dice' }, { target_id: 'd', hp: 6, hp_after: 15, source: 'rupture' }] });
silhouette.state.characters[0].image = null;
silhouette.state.characters[0].name = '影の旅人';
const individual = fromGallery('many-lines', 'mass-individual', '08 · 広域-個別', [1, 0, 2, 3]);
individual.step.kind = 'mass_individual';
const gem = copy(allyWin);
gem.id = 'gem-blessing'; gem.label = '09 · 宝石の加護 / 前置き2人 → 解決中';
gem.step.gemBlessingUsers = [{ side: 'attacker', actor_id: 'a', slot_id: 'sa' }];
gem.preludeStep = { kind: 'gem_blessing_prelude', gemBlessings: [
  { actor_id: 'a', skill_name: '星々の記憶を受け継ぐ永遠の宝石の祈り' },
  { actor_id: 'd', skill_name: '消えない灯火の加護' },
] };
gem.state.characters[1].image = null;
const extra = ['grant-consume', 'grant-effect-grant', 'self-charge', 'variant-grant',
  'clash-basic', 'clash-longest', 'triple-free', 'draw', 'guard-win', 'evade-break', 'hard-restored', 'hard-loser', 'reuse', 'defeat-midway'].map((id, i) => {
  skillIds[id] = skillIds['ally-win'];
  return fromGallery(id, id, `${10 + i} · ${sceneSamples.find(s => s.id === id).label}`, [0, 1, 2, 3]);
});
export const samples = [allyWin, enemyKo, longNames, oneSided, summation, fizzle, silhouette, individual, gem, ...extra];

// 本番traceと同じ前後の記録。長い名前の見本は8状態・狭い組の「+N」も確かめる。
const fullStacks = [
  ['出血', 7], ['破裂', 5], ['亀裂', 3], ['戦慄', 4], ['荊棘', 2], ['荊棘重絡', 1],
  ['凝魔', 15, '凝魔-血漿'], ['蓄力', 9, '蓄力-誘爆'],
].map(([status, value, name = status]) => ({ status, value, name }));
longNames.step.stacks.d = { before: structuredClone(fullStacks), after: structuredClone(fullStacks) };
longNames.step.stacks.d.after = [
  ['出血', 9], ['破裂', 5], ['亀裂', 2], ['荊棘', 2], ['荊棘重絡', 1],
  ['凝魔', 15, '凝魔-血漿'], ['蓄力', 9, '蓄力-誘爆'],
].map(([status, value, name = status]) => ({ status, value, name }));
allyWin.step.stacks.d.after = [
  { status: '出血', value: 5, name: '出血' }, { status: '破裂', value: 7, name: '破裂' },
  { status: '亀裂', value: 1, name: '亀裂' }, { status: '戦慄', value: 1, name: '戦慄' },
  { status: '凝魔', value: 8, name: '凝魔-血漿' },
];
