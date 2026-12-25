// 試作の見本。資源の形（編成・ユニット・行動パターン・遭遇）は本番と同じにする。スキルの中身はビルドでマスターから写す。
const step = (...actions) => ({ actions, targets: actions.map(() => 'target_enemy_random') })
const below = (percent, to) => ({ priority: 10, to_loop_id: to, reset_step_index: true,
  when_all: [{ source: 'self', param: 'HP割合', operator: 'LTE', value: percent }] })
const pattern = (id, name, note, loops) => ({ id, name, note, profile: {
  enabled: true, version: 1, slot_generation_mode: 'step_actions', initial_loop_id: Object.keys(loops)[0],
  loops: Object.fromEntries(Object.entries(loops).map(([key, [steps, ...transitions]]) => [key, { repeat: true, steps, transitions }])) } })

const unit = (id, name, image, hp, params, skills, patterns, passives = []) => ({ id, name, image, hp, mp: 0, fp: 0,
  params: Object.entries(params).map(([label, value]) => ({ label, value })), skills, patterns, default_pattern_id: patterns[0].id, passives })

export const units = [
  unit('U-01', '鋼の斥候', 'imp', 40, { 敏捷: 6, 物理補正: 1, 行動回数: 1 }, ['E-00', 'E-01', 'E-02'], [
    pattern('basic', '基本', '殴ってから突進する', { 通常: [[step('E-00'), step('E-02')]] }),
    pattern('rush', '突撃', '最初から突進を続ける', { 突撃: [[step('E-02')]] }),
  ]),
  unit('U-02', '遺跡の門衛', 'wolf', 70, { 敏捷: 4, 物理補正: 2, 行動回数: 1 }, ['E-04', 'E-05', 'E-28'], [
    pattern('guard', '守り', '出血を重ねる', { 通常: [[step('E-04'), step('E-28')]] }),
    pattern('fury', '激昂', '半分を切ると攻めに変わる', { 通常: [[step('E-04'), step('E-05')], below(50, '激昂')], 激昂: [[step('E-28'), step('E-05')]] }),
  ]),
  unit('U-03', '遺跡の獣王', 'wolf', 220, { 敏捷: 5, 物理補正: 4, 行動回数: 3 }, ['E-04', 'E-05', 'E-14', 'E-23', 'E-28', 'E-34'], [
    pattern('king', '王の威', '体力が減ると瓦礫を呼ぶ', {
      様子見: [[step('E-04', 'E-05'), step('E-23', 'E-28')], below(60, '暴走')],
      暴走: [[step('E-34', 'E-05'), step('E-14', 'E-28', 'E-23')], below(25, '決死')],
      決死: [[step('E-14', 'E-14', 'E-23')]] }),
    pattern('calm', '手加減', '人数が少ない時', { 様子見: [[step('E-04'), step('E-05', 'E-28')]] }),
  ], ['Pa-05']),
  unit('U-04', '鉄根の小人', 'imp', 55, { 敏捷: 3, 物理補正: 2, 行動回数: 1 }, ['E-31', 'E-33', 'E-03'], [
    pattern('root', '基本', '破裂と亀裂を付ける', { 通常: [[step('E-31'), step('E-33')]] }),
  ]),
]

const row = (unit_id, count, pattern_id = null) => ({ unit_id, count, pattern_id })
export const formations = [
  { id: 'F-01', name: '見張りの一団', members: [row('U-01', 2), row('U-02', 1)] },
  { id: 'F-02', name: '獣王と近衛', members: [row('U-03', 1), row('U-01', 1), row('U-02', 1, 'guard')] },
  { id: 'F-03', name: '鉄根の群れ', members: [row('U-04', 4), row('U-01', 3)] },
]
export const stages = [
  { id: 'ST-01', name: '遺跡の見張り台', field: '崩れた足場', avatar: 'なし' },
  { id: 'ST-02', name: '崩れた祭壇', field: '獣王の咆哮', avatar: '砕けた王冠' },
]
export const encounters = [
  { id: 1, name: '見張り台の一団', memo: '入口で足止め。逃がしても可', formation: 'F-01', stage: 'ST-01', boss: false, done: true },
  { id: 2, name: '遺跡の獣王', memo: '4人想定。3人以下なら近衛を1体減らす', formation: 'F-02', stage: 'ST-02', boss: true, done: false },
  { id: 3, name: '帰り道の群れ', memo: '時間が余った時だけ', formation: 'F-03', stage: 'ST-01', boss: false, done: false },
]

const hero = (id, name, image, hp, mp, params, skills, items, passives) => ({ id, name, image, hp, maxHp: hp, mp, maxMp: mp, fp: 0,
  params: Object.entries(params).map(([label, value]) => ({ label, value })), skills, items, passives })
export const party = [
  hero('rio', 'リオ', 'man', 62, 12, { 敏捷: 6, 物理補正: 3, 魔法補正: 0, 行動回数: 2 },
    ['Ps-00', 'Ps-01', 'Ps-03', 'Ps-04', 'Ps-05', 'D-00', 'D-02'], { 'I-00': 2, 'I-01': 1 }, ['Pa-00']),
  hero('mirei', 'ミレイ', 'woman', 44, 30, { 敏捷: 5, 物理補正: 0, 魔法補正: 4, 行動回数: 1 },
    ['Ms-00', 'Ms-01', 'Ms-04', 'Mb-01', 'Mb-04', 'D-01'], { 'I-02': 1 }, []),
  hero('kai', 'カイ', 'man', 78, 8, { 敏捷: 3, 物理補正: 2, 魔法補正: 0, 行動回数: 1 },
    ['Ps-08', 'Ps-09', 'Ps-11', 'D-02', 'D-05'], { 'I-00': 3 }, ['Pa-06']),
  hero('sena', 'セナ', 'woman', 50, 22, { 敏捷: 7, 物理補正: 1, 魔法補正: 2, 行動回数: 1 },
    ['Mp-01', 'Mp-03', 'Mp-11', 'D-03', 'D-04'], {}, ['Pa-04']),
]
