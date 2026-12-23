// 計画73 第12回のキャラ詳細の見本。値は仮。能力値の名前は本番のキャラ画面（static/js/modals.js）と同じ。
import { traits } from './declaration.mjs'

export const PARAMS = ['筋力','生命力','体格','精神力','敏捷','直感','経験','物理補正','魔法補正']

// 状態の説明は用語図鑑（data/cache/glossary_catalog_cache.json の long）から写す。
export const glossary = {
  出血: 'ラウンド終了時、これの値だけダメージを受ける。その後、これの値を半分にする（端数切捨て）。',
  破裂: '特定のスキルによって蓄積し、破裂爆発によって消費される。',
  亀裂: 'スキルでダメージを受ける時、これの値だけ受けるダメージが上がる。付与された亀裂は、付与したスキルが定めるラウンド数が過ぎると消える。',
  荊棘: 'これを付与された状態でスキルを使用した時、それが攻撃スキルならこれの値だけダメージを受ける。それ以外のスキルならダメージは発生しない。スキル終了後、これを消滅させる。',
  蓄力: '特殊なバフスタック。これを消費することで様々な効果を得る。これが10あるごとに1、所有者の物理補正が上昇する。',
  凝魔: '特殊なバフスタック。これを消費することで様々な効果を得る。これが10あるごとに1、所有者の魔法補正が上昇する。'
}
glossary['凝魔・血漿'] = glossary.凝魔
export const explain = name => glossary[name] ?? '用語図鑑に未登録の状態（見本）。'

// 人物ごとのタグ・能力値・所持スキル（技の一覧の番号）。
const sheets = {
  リュカ: { tags: ['人間','剣士','前衛'], params: [9,8,7,5,8,6,4,2,0], skills: [1,7,3,2,10,9] },
  ミレイ: { tags: ['人間','魔術師','後衛'], params: [4,5,4,10,6,8,4,0,3], skills: [2,5,8,4,6] },
  カイ: { tags: ['人間','剣士','斥候'], params: [8,7,6,4,9,7,3,2,0], skills: [7,1,10,3] },
  セナ: { tags: ['人間','癒し手','後衛'], params: [3,6,4,11,5,8,5,0,3], skills: [8,4,6,2] },
  ユナ: { tags: ['人間','魔術師','中衛'], params: [4,6,5,9,7,7,3,0,2], skills: [4,8,2,5] },
  ガルド: { tags: ['人間','盾役','前衛'], params: [10,11,10,4,4,5,6,3,0], skills: [9,3,1,6] },
  遺跡の番兵: { tags: ['シュラーカー','人狼型','精鋭'], params: [11,10,9,5,6,5,0,3,1], skills: [2,1,3] },
  鋼の斥候: { tags: ['シュラーカー','小人型'], params: [6,6,4,4,10,7,0,1,0], skills: [1,10] },
  門衛: { tags: ['シュラーカー','人狼型'], params: [9,9,8,4,5,5,0,2,0], skills: [1,2,3] },
  追跡兵: { tags: ['シュラーカー','小人型'], params: [6,6,5,4,9,8,0,1,0], skills: [2,1,10] },
  影の射手: { tags: ['シュラーカー','小人型','射手'], params: [5,5,4,6,9,9,0,0,2], skills: [2,1,5] },
  鉄の大盾: { tags: ['シュラーカー','人狼型','盾役'], params: [10,12,11,4,3,4,0,3,0], skills: [3,1,9] }
}

export function profile(p, list) {
  if (p.profile) return { ...p.profile, skills: p.skills }
  const sheet = sheets[p.name]
  const kit = traits[p.art - 1]
  return {
    tags: sheet.tags,
    params: PARAMS.map((name, i) => [name, sheet.params[i]]),
    skills: sheet.skills.map(n => list[n - 1]).filter(Boolean),
    passive: kit.passive,
    buff: kit.buff
  }
}
