export const STATUS_CONFIG = {
    '出血': { icon: 'bleed.svg', color: '#dc3545' },
    '破裂': { icon: 'rupture.svg', color: '#28a745' },
    '亀裂': { icon: 'fissure.svg', color: '#007bff' },
    '戦慄': { icon: 'fear.svg', color: '#17a2b8' },
    '荊棘': { icon: 'thorns.svg', color: '#155724' },
    '荊棘重絡': { icon: 'thorns-overlap.svg', color: '#1e7e34' },
    '凝魔': { icon: 'gyoma.svg', color: '#6f42c1' },
    '蓄力': { icon: 'chikuryoku.svg', color: '#b4490a' },
    // 派生。元のアイコンの上に、変化を示す絵を重ねてある。
    '凝魔-血漿': { icon: 'gyoma-plasma.svg', color: '#6f42c1' },
    '蓄力-誘爆': { icon: 'chikuryoku-burst.svg', color: '#b4490a' },
};

export const VARIANT_NAMES = {
    '凝魔': { blood_plasma: '凝魔-血漿' },
    '蓄力': { burst_guidance: '蓄力-誘爆', explosion_guidance: '蓄力-誘爆', induce_burst: '蓄力-誘爆', induced_burst: '蓄力-誘爆' },
};

window.STATUS_CONFIG = STATUS_CONFIG; // キャラ詳細の窓（modals.js）も使う
