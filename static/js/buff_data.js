/**
 * バフ・デバフ・状態異常の定義データ
 */
window.BUFF_DATA = {
    // 静的定義 (説明文などを固定したい場合)
    STATIC_DATA: {
        "混乱": {
            name: "混乱",
            description: "MPが尽き、意識が朦朧としている。受けるダメージ1.5倍、まともな行動ができない。",
            type: "debuff"
        },
        "行動不能": {
            name: "行動不能",
            description: "次のラウンド、行動できない。",
            type: "debuff"
        },
        "再回避ロック": {
            name: "再回避",
            description: "このラウンド中、特定のスキルでしか回避できない。",
            type: "debuff"
        },
        "挑発中": {
            name: "挑発",
            description: "次のラウンド、攻撃対象を自分に固定する。",
            type: "debuff"
        },
        "破裂威力減少無効": {
            name: "破裂威力減少無効",
            description: "このラウンドでこのキャラに誘発する破裂爆発は、破裂の値を消費しない。",
            type: "buff"
        }
    },

    /**
     * バフ名から定義データを検索して返す
     * @param {string} buffId
     */
    get: function (buffId, catalogId = null) {
        // 1. 静的定義チェック
        if (this.STATIC_DATA[buffId]) return this.STATIC_DATA[buffId];

        // 2. バフ図鑑キャッシュを確認
        const catalog = (typeof window !== 'undefined' && window.buffCatalogData) ? window.buffCatalogData : null;
        if (catalog && typeof catalog === 'object') {
            if (catalogId && catalog[catalogId]) {
                return catalog[catalogId];
            }

            if (catalog[buffId]) {
                return catalog[buffId];
            }

            const byName = Object.values(catalog).find(entry => entry && entry.name === buffId);
            if (byName) return byName;
        }

        // 3. フォールバック
        return { name: buffId, description: "効果不明", type: "unknown" };
    }
};
