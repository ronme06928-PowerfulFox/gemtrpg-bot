<!-- 旧: 20 / 17_Phase3_Strict_Errata / 15 / 03 を統合。20 が正本。(2026-05-09) -->

# JSON定義マニュアル（正本・統合版）

**最終更新日**: 2026-11-10（計画60 PR60-14：マスター7種類のDB管理）
**系統**: C — データ定義（JSON）
**統合元**: 20_JSON_Definition_Strict_v2 / 17_Phase3_Strict_Errata / 15_JSON_Definition_Master / 03_Integrated_Data_Definitions
**優先順位**: 本書 > 旧20 = 旧17 > 旧15 > 旧03

---

## 本書の位置づけ

本書は旧 20（strict v2 正本）を中心に、旧 17（Phase3 差分補正）・旧 15（運用マスター）・旧 03（データ定義ガイド）を統合した JSON 定義の唯一正本です。矛盾がある場合は新しい記述（旧20・旧17）を優先します。

---

## 1. 基本方針
1. `schema` は必須。値は `skill_json_rule_v2`。
2. `APPLY_BUFF` / `REMOVE_BUFF` は `buff_id` 必須。
3. `buff_name` 単独指定は新規入力で禁止。
4. 不整合はエラー停止（黙って補正しない）。

---

## 2. スキル特記JSON（rule_data）
### 2.1 最小形
```json
{
  "schema": "skill_json_rule_v2",
  "id": "SKILL_X00",
  "power_bonus": [],
  "cost": [],
  "effects": []
}
```

### 2.2 必須/推奨
- 必須: `schema`, `effects`（配列）
- 推奨: `id`, `tags`, `target_scope`

### 2.3 効果行の対象（`effects[].target`）

`PARTY_HP_LOWEST` は、効果を処理する時点で出撃中の同陣営の生存者から、現在HPが最も低い1人を選ぶ。召喚と控えは候補から外す。同じHPなら、ホロウの味方はラン開始時の編成順、通常戦闘とホロウの敵はキャラ一覧の順で先の1人を選ぶ。候補がいないときは効果が発動しない。

淵遺物の装着対象は遺物データの `target` で指定する。`{"type":"nth","n":[1,2]}` はラン開始時の並びの1・2番目にバフを装着する。通常のバフ効果を持つ遺物でも使える（[D01 のホロウ専用の資源](D01_Play_Mode_Specs.md#3-ホロウ専用の資源計画35-pr35-3)参照）。

---

## 3. バフ付与/解除
### 3.1 APPLY_BUFF
```json
{"timing":"HIT","type":"APPLY_BUFF","target":"target","buff_id":"Bu-32","lasting":1,"delay":0,"data":{"value":3}}
```

### 3.2 REMOVE_BUFF
```json
{"timing":"HIT","type":"REMOVE_BUFF","target":"target","buff_id":"Bu-32"}
```

### 3.3 APPLY_BUFF_PER_N
```json
{"timing":"HIT","type":"APPLY_BUFF_PER_N","target":"self","source":"target","source_param":"状態異常スタック合計:出血,破裂","buff_id":"Bu-30","value":1,"per_N":3,"max_count":7}
```

- `source.source_param` を `per_N` ごとに区切り、`value` スタックずつ `buff_id` を付与する。
- `max_count` 指定時は合計付与スタック数を上限で丸める。
- strict v2 では `buff_id` 必須（`APPLY_BUFF` と同様）。

### 3.4 禁止
- `buff_name` のみで付与/解除

---

## 4. data.value と説明文
1. `data.value` は `int` を使用。
2. `%系` は `value=20` を `+20%` と解釈。
3. 説明文テンプレート `{{value}}` は `data.value` で置換。

---

## 4.1 condition/source_param（状態異常スタック合算）
1. `condition.param` / `power_bonus.param` / `effect.source_param` で状態異常スタック合算を使う場合は、必ず状態名を列挙する。  
   例: `状態異常スタック合計:出血,破裂,亀裂,戦慄,荊棘`
2. `状態異常スタック合計` の省略記法（状態名なし）は strict では不正。
3. 区切りは `,` / `、` / `・` を許可。
4. 全種合算したい場合も「全ての状態名を明示列挙」する（`全種` 等の省略は不可）。

---

## 5. 自然言語JSON生成（実装済み）
入力場所はマスターデータの「スキル」→編集→「文章から効果を作る」。コスト・発動時効果・特記の文章を決まった文型で読み、特記処理を生成する。PR60-23 の読み取り規則と往復の比較は末尾の追補を参照。認識しない行は列・原文・理由を表示して特記処理を維持する。成功後はフォーム・JSONで内容を確かめ、保存・申請・承認を行う。早見表は同タブの折りたたみから開き、JSONタブでコピーできる。

旧ビルダーのページ・`/json_builder`・`/api/json_builder_reference`・`/api/json_nl_builder_audit` は廃止。読み取りは `static/js/master_data/skill_text.js` が担当する。

### 5.1 入力列
1. コスト
2. 発動時効果
3. 特記
4. タグ（任意）
5. `id`（任意）

### 5.2 運用ルール
1. `的中時` を使用する。
2. `中時` / `命中時` は禁止語彙（エラー）。
3. 文区切りは `。` と改行のみ。
4. 変換不能時は全停止。
5. JSONタブで表示中のスキル全体を整形JSONのままコピーする。

### 5.3 検査と履歴
文章の読み取り専用のHTTP監査ログは廃止した。下書きの保存・申請・承認の検査と公開履歴は管理APIの既存処理を使う。

### 5.4 発動時効果の対応文型（実装済み）
1. `対象の出血/破裂/...の合計値3につき1、蓄力を得る（最大で7）`  
   -> `APPLY_BUFF_PER_N` 1件に変換（条件段階展開はしない）。
2. `対象の出血・破裂・亀裂の合計が10以上なら基礎威力+3`  
   -> `power_bonus.operation=FIXED` + `condition.param=状態異常スタック合計:...`。
3. `対象の出血・亀裂の合計が6あるごとに基礎威力+1（最大で4）`
   -> `power_bonus.operation=PER_N_BONUS` + `max_bonus`。
4. `（的中時）対象の出血・破裂の合計12につき1、自分のFPを回復`  
   -> `APPLY_STATE_PER_N`（`source=target` + `source_param=状態異常スタック合計:...`）。

---

## 6. スキル制約（skill_constraints）

スキルの使用可否・実効コストを制御する制約ルール。`evaluate_skill_access`（`manager/battle/skill_access.py`）が評価する。

### 6.1 制約ルールの共通フォーマット

```json
{
  "id": "rule_fp_block",
  "mode": "block",
  "priority": 100,
  "match": { "cost_types": ["FP"] },
  "reason": "FP消費技封印"
}
```

```json
{
  "id": "rule_fp_plus1",
  "mode": "add_cost",
  "priority": 50,
  "match": { "cost_types": ["FP"] },
  "add_cost": [{ "type": "FP", "value": 1 }],
  "reason": "要求FP+1"
}
```

### 6.2 フィールド一覧

| フィールド | 型 | 説明 |
|---|---|---|
| `id` | string | ルール識別子（ログ/デバッグ用）。同一 id が複数ソース間で重複すると `JsonRuleV2Error` → `usable=False` |
| `mode` | string | `block`（使用禁止）または `add_cost`（コスト加算） |
| `priority` | int | 評価優先度（小さいほど先。通常 `block=100`, `add_cost=50`） |
| `match` | object | 対象スキルの絞り込み条件（空 `{}` で全スキルに命中） |
| `add_cost` | array | `mode=add_cost` 時に加算するコスト配列 |
| `reason` | string | 使用不可理由の表示文言 |

**`match` キー一覧**:

| キー | 型 | 説明 |
|---|---|---|
| `cost_types` | string[] | コスト種別一致（`"FP"` / `"MP"`） |
| `category` | string | 分類一致（`"魔法"` / `"物理"` / `"補助"` など） |
| `distance` | string | 距離一致（`"近接"` / `"遠隔"` / `"広域-個別"` / `"広域-合算"`） |
| `attribute` | string | 属性一致（`"火"` など） |
| `skill_id` | string | 特定スキルID一致 |
| `tags` | string[] | タグ一致 |
| `cost_min`, `cost_max` | int | 総コスト範囲条件 |

> **注意**: `match` のカテゴリ/距離はスキル本体の `分類`/`距離` キー（日本語キー）を優先参照し、英語キー `category`/`distance` にフォールバックする（B01 §13.5 参照）。

### 6.3 供給元ごとの保持位置

| 供給元 | 保持場所 |
|---|---|
| キャラ個別フラグ由来 | `actor.flags.skill_constraints[]` |
| バフ/デバフ由来 | `actor.special_buffs[].data.skill_constraints[]` |
| フィールド効果（直置き） | `battle_state.field_effects[].skill_constraints[]` |
| フィールドプロファイル経由 | `battle_state.stage_field_effect_profile.rules[]` |
| 戦闘外ルーム由来 | `room_state.field_effects[].skill_constraints[]` |

`field_effects` が非空なら `stage_field_effect_profile.rules` は無視される（排他）。

フィールド効果には `scope` で適用対象を絞れる: `"all"` / `"ally"` / `"enemy"` / `"except_source"`。

### 6.4 評価優先順位

1. `collect_skill_constraints` が flags → special_buffs → field_effects の順で制約を収集
2. `block` が1件でも命中 → 即 `usable=False`（`add_cost` 評価はスキップ、ただし `effective_cost` は計算される）
3. `add_cost` 命中分を累積し `effective_cost` を生成
4. `effective_cost` でリソース不足判定を実施

### 6.5 スキル特記処理JSONテンプレート（`特記処理` 列）

以下は `APPLY_BUFF` で `skill_constraints` を付与するパターン。`lasting` で有効ラウンド数を指定する。

**FP消費技封印（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_FP_BLOCK_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_fp_block","mode":"block","priority":100,"match":{"cost_types":["FP"]},"reason":"FP消費技封印"}]}}]}
```

**魔法分類封印（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_CATEGORY_MAGIC_BLOCK_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_category_magic_block","mode":"block","priority":100,"match":{"category":"魔法"},"reason":"魔法分類封印"}]}}]}
```

**物理分類封印（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_CATEGORY_PHYSICAL_BLOCK_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_category_physical_block","mode":"block","priority":100,"match":{"category":"物理"},"reason":"物理分類封印"}]}}]}
```

**補助分類封印（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_CATEGORY_SUPPORT_BLOCK_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_category_support_block","mode":"block","priority":100,"match":{"category":"補助"},"reason":"補助分類封印"}]}}]}
```

**近接封印（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_DISTANCE_MELEE_BLOCK_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_distance_melee_block","mode":"block","priority":100,"match":{"distance":"近接"},"reason":"近接封印"}]}}]}
```

**FPコスト+1（2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_FP_PLUS1_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_fp_plus1","mode":"add_cost","priority":50,"match":{"cost_types":["FP"]},"add_cost":[{"type":"FP","value":1}],"reason":"FP消費+1"}]}}]}
```

**複合（魔法封印 + FP+1、2R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_MAGIC_BLOCK_AND_FP_PLUS1_2R","lasting":2,"data":{"skill_constraints":[{"id":"cc_magic_block","mode":"block","priority":100,"match":{"category":"魔法"},"reason":"魔法分類封印"},{"id":"cc_fp_plus1_combo","mode":"add_cost","priority":50,"match":{"cost_types":["FP"]},"add_cost":[{"type":"FP","value":1}],"reason":"FP消費+1"}]}}]}
```

**全封印（フォールバック確認用、1R）**
```json
{"target_scope":"enemy","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_name":"CC_ALL_BLOCK_1R","lasting":1,"data":{"skill_constraints":[{"id":"cc_all_block","mode":"block","priority":100,"match":{},"reason":"全スキル封印"}]}}]}
```

全封印時は `SYS-STRUGGLE`（どうにかもがく）のみが使用可能になる（B01 §13.2 参照）。

---

## 7. テスト基準
- `tests/test_skill_catalog_smoke.py`（JSON lint）
- `tests/test_phase3_strict_rehearsal.py`
- `tests/test_units.py`（保存済みステージのスキル制約）

完了判定:
- `schema_missing == 0`
- `apply_buff_no_buff_id == 0`
- `remove_buff_no_buff_id == 0`

---

## 8. 参照優先順位
1. 本書
2. 実装コード（validator / runtime）

---

## 9. Phase 2B 追加仕様（2026-05-09 実装確定）

### 9.1 `condition.source=battle`

戦闘の状況を条件にするとき、`source` に `battle` を指定する。ラウンド数を参照する `param: "round"` は `power_bonus_rules` の `condition` にも使用できる。

```json
{
  "effects": [
    {
      "timing": "HIT",
      "type": "DAMAGE_BONUS",
      "target": "target",
      "value": 5,
      "condition": {
        "source": "battle",
        "param": "round",
        "operator": "GTE",
        "value": 3
      }
    }
  ]
}
```

バフの `RESOLVE_START` では、`param: "出撃全員の宣言属性"` を `CONTAINS` で調べられる。出撃中で行動可能な同陣営の非召喚キャラ全員に、指定属性の確定宣言が1件以上あると成立する。候補者が0人なら不成立。本人の宣言を調べる条件と、宣言の集計範囲は [§14](#14-文字列conditionと最大hpダメージ2026-07-20実装) を参照。

```json
{"source":"battle","param":"出撃全員の宣言属性","operator":"CONTAINS","value":"打撃"}
```

### 9.2 `effects[].repeat_count`

同一エフェクトを N 回繰り返す。省略時は `1`（従来と同等）。

```json
{
  "effects": [
    {
      "timing": "HIT",
      "type": "APPLY_STATE",
      "target": "target",
      "state_name": "出血",
      "value": 2,
      "repeat_count": 3
    }
  ]
}
```

- `condition` がある場合、1 回ごとに条件を再評価する。
- `target_select=RANDOM` がある場合、1 回ごとに対象を再抽選する。
- 省略 / `1` は出力不要（文章から作るでも従来どおり自動省略）。

### 9.3 `target.type=random_single`（インテントレベル）

> スキル `effects[]` の `target` フィールドではなく、バトルインテント設定（NPC/AI向け）。

```json
{
  "target": {
    "type": "random_single",
    "random_target_scope": "enemy"
  }
}
```

- `random_target_scope`: `enemy`（既定）/ `ally` / `any`
- Resolve 開始直前に生存・配置済みスロットからランダム選択し `single_slot` に確定する。
- 候補なし時は `none` にフォールバックする。

---

## Phase3 Strict 補正事項（旧17統合）

### Phase3で有効なルール
1. `APPLY_BUFF` は `buff_id` 必須。  
2. `REMOVE_BUFF` は `buff_id` 必須。  
3. `buff_name` 単独指定はエラー。  
4. 動的命名バフ（例: `Power_Atk5`）による効果決定は行わない。サーバー・画面とも、名前の決まりから効果や説明を作るコードは無い（2026-12-10 削除）。  
5. 効果強度は `buff_id + data.value` で扱う。

### 既存資料で読み替える箇所
- `buff_id/buff_name` と書かれている箇所は `buff_id` のみ有効。
- `REMOVE_BUFF needs buff_name` と書かれている箇所は `buff_id` 必須へ読み替え。
- 動的パターン表（`_Atk{N}` 等）は履歴情報としてのみ扱い、現行運用には使わない。

---

## 運用ガイド補足（旧15・旧03統合）

### よく使うeffect一覧（旧15より）
- `APPLY_STATE` の `state_name: "HP"` に負の `value` を指定するときは、`min_hp`（0以上の整数）で減少後に残す最低HPを指定できる。現在HPが下限以下ならHPは変わらない。
- `APPLY_BUFF`
- `APPLY_BUFF_PER_N`
- `REMOVE_BUFF`
- `DAMAGE_BONUS`
- `CUSTOM_EFFECT`
- `GRANT_SKILL`
- `SUMMON_CHARACTER`

魔力負荷の発熱を作る例では、閾値14のバフに威力補正と次の自傷を設定し、閾値20のバフにも同じ自傷を設定する。自傷は閾値ごとに1ずつ加わり、HPは最低1残る。

```json
{"timing":"PRE_MATCH","type":"APPLY_STATE","target":"self","state_name":"HP","value":-1,"min_hp":1}
```

### テンプレート（貼り付け用）

**スキル特記2行版**  
1行目: 管理ラベル  
2行目:
```json
{"schema":"skill_json_rule_v2","id":"SKILL_TEMPLATE","power_bonus":[],"cost":[],"effects":[]}
```

**カテゴリ封印例**
```json
{"schema":"skill_json_rule_v2","id":"SKILL_CC_MAGIC_BLOCK","effects":[{"timing":"PRE_MATCH","type":"APPLY_BUFF","target":"target","buff_id":"Bu-XX","lasting":2,"data":{"skill_constraints":[{"id":"cc_magic_block","mode":"block","priority":100,"match":{"category":"魔法"},"reason":"魔法封印"}]}}]}
```

### バフ定義（buff_catalog）補足（旧03より）
- 正本はDBの `catalog_entries`（`kind="buff"`）。空のときだけ `data/cache/buff_catalog_cache.json` の53件を履歴とともに取り込む。Sheetsからは更新しない。修正は制作者の下書き→申請→アプリ管理者の承認を通す。管理APIとロビーのマスターデータ画面で用語・バフを扱う（計画60 PR60-8）。
- 公開IDは `Bu-` + 2桁以上の数字。項目は必須の内部名 `name`、`display_name`・`description`・`flavor`（文字列、既定空）、`category`（分類、文字列、既定空。PR66-5の5種類）、`effect`（オブジェクト、既定 `{}`）、`default_duration`（整数、既定1）。`-1` は解除まで、1以上はラウンド数。内部名はバフ間で一意で、公開後は変更できない。表示名は変更できる。
- 管理用の `marks` は下の「マスターデータの印」を参照。
- 検査は問題の一覧（`level, field, message`）を返す。書きかけは保存でき、申請では形・用語参照先の欠落を止め、承認では仮IDも止める。廃止用語への参照は注意だけ。`effect.type="plugin"` のバフは、そのバフIDが `manager/buffs/handlers/` の `BUFF_IDS` に登録されている必要がある（戦闘はプラグインをバフIDで呼び、`effect.name` は使わない）。`effect.effects` は[バフの誘発効果](#バフの誘発効果計画35-pr35-12)の書式で検査する。新規の仮IDの下書きは申請まで注意、承認で止める。
- 配信・戦闘・アイテムはDBから読み込む共有辞書 `all_buff_data` を参照する。廃止後も辞書に残り `deprecated: true` が付き、既存の戦闘で使える。
- バフは `buff_id` で識別する。
- 判定ロジックは `buff_id` 基準。
- 表示は `display_name` 優先。
- `Bu-32`〜`Bu-47` は付与時の `data.value` で強さが決まるバフ。DB の `effect` は空で、効果は `manager/buffs/value_driven.py` の表（バフID→効果を作る関数）が作る。

バフの `effect` に `outgoing_damage_multiplier`（与ダメージ倍率）や `incoming_damage_multiplier`（被ダメージ倍率）と同じ階層で `condition` を指定できる。`source: "skill"` または `"actor_skill"` と `param: "属性"` または `"分類"` を使うと、ダメージを発生させたスキルを `EQUALS` で比較する。被ダメージ倍率でも参照先は攻撃側のスキル。

```json
{"incoming_damage_multiplier":0.8,"condition":{"source":"skill","param":"属性","operator":"EQUALS","value":"打撃"}}
```

### GM運用ルール（旧03より）
- GMバフ付与: `buff_id` 必須
- GMバフ解除: `buff_id` 必須
- `buff_name` ベース運用は行わない

### フィールド効果 match 記法例（旧03より）
```json
{"id":"field_fp_block","mode":"block","priority":100,"match":{"cost_types":["FP"]},"reason":"FP消費技封印"}
```

### 禁止記法（Phase3）
- `buff_name` だけでバフ付与/解除する記法
- 動的命名バフ（`Power_Atk5` 等）依存
- `schema` 未指定の特記JSON
- 旧「動的命名バフ」（例: `Power_Atk5`）は運用終了し、コードからも削除した。バフの効果は DB のカタログ（`HBu-` は遺物）で決まる。新規データ作成時は必ずセクション2のテンプレートを使用する。

---

## 10. 2026-06 追補: SYS-STRUGGLE / state_receive_bonus（Phase 1 / 2-A）

### 10.1 SYS-STRUGGLE（システムフォールバックスキル）

`SYS-STRUGGLE` はキャラの全スキルが封印された場合のフォールバック専用スキル。
通常のスキルカタログ（skills_cache.json）には含まれず、`manager/battle/system_skills.py` に定義される。

- スキル JSON には記載しない（GM・プレイヤーが明示的に取得するスキルではない）
- `list_usable_skill_ids(allow_fallback=True)` が候補ゼロ時のみ返す
- 封印効果（`skill_constraints`）の対象外

### 10.2 バフ定義の `state_receive_bonus`（受け手側状態異常補正）

buff_catalog の `effect` に `state_receive_bonus` リストを定義すると、
このバフを持つキャラが状態異常を受ける際に補正が加算される。

```json
{
  "id": "Bu-29",
  "name": "震盪",
  "effect": {
    "state_receive_bonus": [
      {
        "stat": "破裂",
        "operation": "FIXED",
        "value": 1,
        "consume": false
      }
    ]
  },
  "default_duration": 3
}
```

**フィールド仕様**:

| フィールド | 型 | 説明 |
|---|---|---|
| `stat` | string | 対象の状態異常名（例: `"破裂"`, `"出血"`） |
| `operation` | string | `"FIXED"`（加算値）のみ現行実装 |
| `value` | number | 補正量（正値のみ有効。負値付与には補正しない） |
| `consume` | bool | `true` にすると、発動後にバフを消費（1回限り） |

**注意**:
- `APPLY_STATE` / `APPLY_STATE_PER_N` の正値付与時のみ適用（負値削減には不適用）
- 付与側 `state_bonus` と受け手側 `state_receive_bonus` は合算される
- `Bu-29`（震盪）の再付与は `count` 加算・`lasting` 維持の専用挙動（B01 §5.4 参照）

### 10.3 バフ定義の `state_duration_bonus`（付与側の亀裂の期限補正）

付与者が持つバフの `effect` に `state_duration_bonus` の配列を書く。新しく付与する期限付き亀裂のラウンド数に、`stat: "亀裂"` の行の `value` を加算する。補正後の期限は最低1ラウンド。

```json
{"state_duration_bonus":[{"stat":"亀裂","value":2}]}
```

---

## 11. 2026-06 追補: Select/Resolve 効果タイミング

Select/Resolve は宣言フェーズ（Select）と解決フェーズ（Resolve）で進行する。新規スキル JSON の `effects[].timing` は、原則として下表の基準で選ぶ。

| timing | 実行時期 | 主な用途 |
|---|---|---|
| `RESOLVE_START` | Resolve 開始直後、コミット済みスロットごと | 解決全体の開始時処理 |
| `PRE_MATCH` | 使用時。コストを払った直後（一方攻撃でも動く） | 使用前の状態付与、使用可否・条件補助 |
| `BEFORE_POWER_ROLL` | 基礎と面数を確定する直前 | 威力の補正 |
| `END_MATCH` | マッチの攻撃がすべて終わった後（引き分けを含む） | 勝敗に依存しないマッチ終了時処理 |
| `WIN` | マッチに勝った時。勝者の攻撃より前 | 勝利時のみの自己強化・追加効果 |
| `LOSE` | マッチに負けた時。勝者の攻撃より前 | 敗北時のみの自己強化・追加効果 |
| `UNOPPOSED` | 一方攻撃で最初の打が当たった時に1回 | 一方攻撃専用効果 |
| `CURB_SUCCESS` | 牽制の技で、強硬ダイスを持つ技とのマッチに勝った時に1回。`WIN` の直後 | 牽制の見返り。手付けタグ「牽制スキル」の技だけに書ける |
| `HIT` | 打が当たるたび | 的中で付与される状態異常・追加効果 |
| `HIT_UNBROKEN` | マッチで割れなかったダイスの打が当たるたび | 強硬ダイスを割られずに当てた時の上乗せ。割れて戻った強硬の打では動かない |
| `AFTER_DAMAGE_APPLY` | HPが実際に減るたび | 実ダメージ量を参照する追撃・回復・ログ処理 |
| `RESOLVE_STEP_END` | 1段（マッチ・一方攻撃・広域の対象1人）の記録を送った後 | 1 処理単位の後処理 |
| `RESOLVE_END` | Resolve 全処理完了時 | 解決フェーズ終了時の処理 |
| `END_ROUND` | ラウンド終了時 | ラウンド終了処理 |

効果のタイミング名は `BATTLE_START` が「戦闘突入時」、`RESOLVE_START` が「戦闘開始時」（用語図鑑 W-27）。スキルの文章から効果を作る際は、行頭の「戦闘開始時」を `RESOLVE_START` として読む。

順序と1打の処理は[B03 §8.7](B03_SelectResolve_Spec.md#87-1段の順序と1打の処理)と[§9.1](B03_SelectResolve_Spec.md#91-解決タイミング)を正とする。書くときに迷いやすい点は次のとおり。

- `WIN` で付けた亀裂は、同じマッチの1打目から効く。`HIT` で付けた亀裂は次の打から効く。`END_MATCH` で付けたものは、同じ段の打には間に合わない。
- 荊棘の自傷と消滅は、攻撃の技の衝突と打のたびに起こる。`HIT` で付けた荊棘重絡は、その打の自傷の後の消滅から肩代わりできる。
- 引き分けでは双方の `END_MATCH` だけが動く。一方攻撃では `END_MATCH`・`WIN`・`LOSE` は動かない。
- `HIT` は打の数だけ動く。1回だけ付けたい効果には、打の指定か回数制限を付ける。
- `AFTER_DAMAGE_APPLY` の `base_damage` には、減ったHPの量を渡す。自分のHPが減った側の効果では0になる。
- `同時攻撃` / `相互命中` は timing として追加しない。両者へダメージを出したい場合は、強硬か `CUSTOM_DAMAGE` などの効果で表現する。
- 荊棘の自傷と亀裂のダメージはシステムの処理で、`timing` としては公開しない。

### 複数ダイスの書き方（計画74）

| 内容 | 書き方 |
|---|---|
| 技のダイス | ダイス威力 `+1d3+2d4`。左から①②③。`2d4` は4面を2個と数える。引くダイス（`-1d4`）は使えない。チャットパレットの技の部分と一致を検査する |
| 打の指定 | 効果に `"die": 3`。省くと各打。タイミングが `HIT`・`HIT_UNBROKEN` のときだけ使える |
| 回数制限 | 効果に `"limit": 1`。1回のスキル使用で実際に発動した回数を数える。タイミングが `HIT`・`HIT_UNBROKEN` のときだけ使える |
| バフの回数制限 | バフの効果にも同じ `"limit"`。的中時・的中確定時は持ち主の、被弾時は攻撃した側のスキル使用1回で数える。`die` は使えない |
| 強硬 | 特記処理に `"hard_dice": [3]`。攻撃の技だけ。手付けタグ「強硬スキル」は指定から自動で付け、手では付けられない |
| 威力補正の行き先 | `"apply_to"` に `base`（基礎威力。省略時）・`dice`（全ダイスの面数）・`match`（マッチ威力補正。衝突の比較だけに足す） |
| ダイス再使用 | `{"type": "REUSE_DIE", "timing": "HIT", "die": 2, "limit": 2}`。`die` と `limit` は必須 |
| スキル再使用 | `{"type": "USE_SKILL_AGAIN", "timing": "HIT", "max_reuses": 1}`。スタックを払わせるときは `stack_reuse_cost` を足す |

能力補正は書かない。物理補正・魔法補正・敏捷・生命力のどれを足すかは分類で決まり、①の面数に加わる（[B01 §6](B01_Skill_Logic_Core.md#6-威力計算レーンbasedicematch)）。

文章では次のように書く。効果から文章を作る側と、文章から効果を作る側の両方で使う。

| 内容 | 文章 |
|---|---|
| 打の指定 | `(②的中時):出血4を付与。` |
| 回数制限 | `(的中時):出血4を付与(1回まで)。` |
| ダイス再使用 | `(②的中時):このダイスを再使用(2回まで)。` |
| 強硬 | 特記に `(強硬スキル:②③)`。 |
| 破壊されずに的中時 | `(②破壊されずに的中時):破裂爆発。` 番号と回数制限は的中時と同じ |
| 牽制成功時 | `(牽制成功時):戦慄3を付与。` |
| マッチ威力 | `このスキルのマッチ威力+2` |

`HIT_UNBROKEN`・`CURB_SUCCESS` はスキルの効果だけで使い、バフの `timing` には書けない。

打の番号は①〜⑳。21個目からは文章にせず、手で書く箇所として知らせる。

---

## 12. 2026-07 追補: スキルカタログ lint / 相場レポート生成ツール

計画書31（2026-07-08 実装完了・削除済み）により、スキルJSON定義（`特記処理`＝JSON rule v2）のスキーマ検証と相場レポート生成を行う統合CLIを整備した。2026-07-20に、スキル追加のたびにF02の生成表を同期する運用を廃止し、相場レポートをオンデマンド確認へ変更した。

### 12.1 ツールの所在と使い方

CLI入口は `scripts/skill_catalog_tool.py`。サブコマンド2つ。キャッシュ読込・ERROR検証の共通処理は `manager/skill_catalog_validation.py` に集約し、マスター更新とCLIが同じ関数を使う。アプリ本体はCLIモジュールをimportせず、引数処理・標準出力の設定・任意WARN・相場レポートはCLI側へ置く。

```bash
python scripts/skill_catalog_tool.py lint                    # スキーマ検証（ERRORのみ）
python scripts/skill_catalog_tool.py lint --warn             # 相場逸脱WARNも任意確認
python scripts/skill_catalog_tool.py lint --json              # JSON形式で出力
python scripts/skill_catalog_tool.py build-market-rate         # 現在の相場レポートを標準出力
```

### 12.2 lint（ERROR / WARN の2段階、WARNは既定で非表示）

- **ERROR（exit 1、常時検査）**: `manager/json_rule_v2.py` の `extract_and_normalize_skill_rule_data(strict=True)` と `normalize_skill_constraints_rows`（`effect.data.skill_constraints` に埋め込まれる封印/コスト増ルール、本書 §6 参照）を全スキルに適用し、JSONパース不能・schema欠落・buff_id/skill_constraints参照切れを検出する。**これはデータ破損の検出であり、CIで常に実行される。管理APIでは申請・承認時に同じ厳密な読み取りを使う。**
- **WARN（exit codeに影響しない、`--warn` 指定時のみ計算・表示）**: `manuals/implemented/F02_Battle_Balance_Designer_Skill_Manual.md` の「スキルバランス調整基準（確定版）」からの相場逸脱を検出する。カテゴリは `power_stage`（期待威力が段階帯から乖離）・`cost`（使用コストが基準から乖離）・`state_value`（状態異常付与量が実勢レンジ外、HIT timingのみ判定対象）・`acquire_cost`（未承認の取得3以上）・`action_economy`（`USE_SKILL_AGAIN`/`SUMMON_CHARACTER`/`GRANT_SKILL`の未承認保有者）。
  - **運用方針**: データが壊れていなければ相場の多少の逸脱は運用上気にしない、という判断により、WARNはCIには組み込んでいない（`lint`のデフォルト実行では計算すらしない）。任意でスキルバランスを見直したい時だけ `python scripts/skill_catalog_tool.py lint --warn` を手動実行する。
- 相場基準値・承認済み例外は `scripts/skill_catalog_tool.py` 内の定数（`POWER_STAGE_BASELINE`・`COST_BASELINE`・`STATE_VALUE_RANGE`・`ACQUIRE_HIGH_APPROVED`・`ACTION_ECONOMY_APPROVED`・`WARN_ALLOWLIST`）で管理する（機械判定用の設定であり、F02の確定基準セクションが引き続き人手管理の正本）。F02の確定基準を更新した場合はこれらの定数も見直すこと。
- `power_bonus[]` や条件付き `DAMAGE_BONUS`/`MODIFY_ROLL` を持つスキルは、単純な「基礎威力+ダイス期待値」では実質威力を表せないため `power_stage` 判定の対象外とする。

### 12.3 オンデマンド相場レポート（build-market-rate）

- `data/cache/skills_cache.json` から、現行カタログの構成・期待威力・コスト・効果タイミング・状態異常付与量・特殊効果の使用実績をMarkdownで標準出力する。F02は変更しない。
- レポートは分析時点の参考情報であり、ファイルへの転記・同期・コミットは不要。スキル追加や公開のたびに実行する必要もない。
- 大量追加後、F02の確定基準を見直すとき、または個別スキルを既存相場と比較したいときに任意実行する。日常CIでは実行しない。

### 12.4 管理API・CIとの関係

検証処理の定義元は `manager/skill_catalog_validation.py`。相場の注意は `manager/skill_catalog_warnings.py` に置き、CLIと管理用検査で共用する。管理APIの申請・承認では厳密な読み取りと参照検査のERRORで公開を止め、相場逸脱はWARNINGとして下書きの `problems` に返す。

CI（`.github/workflows/skill-smoke.yml`）はファイルに対する `lint`（`--warn` なし）を必須検査とする。`--update` とSheetsからの取得は廃止した。相場レポートは任意実行に留める。

### 12.5 関連テスト

`tests/test_skill_catalog_tool_lint.py`・`tests/test_skill_catalog_tool_warn.py`・`tests/test_skill_catalog_tool_cli.py`・`tests/test_skill_catalog_tool_market_rate.py`・`tests/test_data_manager_lint_hook.py`。`test_skill_catalog_tool_cli.py` は「`lint` のデフォルト実行はWARNを計算しない／`--warn` 指定時のみ計算する／WARNの有無にかかわらずexit codeは0のまま」と「相場レポートは標準出力するだけ」という運用方針を回帰検証する。`tests/test_skill_catalog_tool_market_rate.py` はF02との同期ではなく、現在のキャッシュからレポートを正しく組み立てることを検証する。

---

## 13. キャラクタータグ（2026-07-20実装）

キャラクターの固定分類は、キャラクターJSON直下の`tag_ids`へ保存する。一時的に無効化されたタグは削除せず、`disabled_tag_ids`にも格納する。

```json
{
  "tag_ids": ["出身:シンシア", "種別:瓦礫"],
  "disabled_tag_ids": ["種別:瓦礫"]
}
```

- 両フィールドは`string[]`。欠損・配列以外は空配列として扱う。
- 前後空白と空文字を除去し、最初の出現順を保って完全一致の重複を除去する。
- `disabled_tag_ids`は`tag_ids`の部分集合へ正規化する。
- 有効タグ取得ヘルパーは`tag_ids - disabled_tag_ids`を返す。conditionとPvE行動チャートの`required_tag_ids`は有効タグだけを参照する。
- GMが作成するscenarioキャラクターの自由タグは1件25文字以内、改行不可、個数上限なし。
- プレイヤーキャラクターの送信JSONにある任意タグと無効化指定は信用しない。出身、ボーナス国、取得済み輝化スキルからサーバー側で再構築する。
- 出身とボーナス国はそれぞれ`出身:国名`を生成する。同じ国なら重複を1件へまとめる。
- 輝化スキルの付与タグはDBのトップレベル`granted_tag_ids`に文字列の配列で持ち、公開API・キャッシュも同じ形とする。旧Sheetsの区切り文字列の読み取りは廃止した。
- 独立したタグマスターは持たない。

正規化・派生処理の正本は`manager/character_tags.py`。持ちキャラ作成・更新、ルーム投入、ユニット、ルームプリセット、召喚で同じデータ契約を維持する。プレイヤーキャラクターの保存・投入時には、取得済み輝化スキルのコスト合計が通過点を超えていないこともサーバー側で検証する。

関連テストは`tests/test_character_tags.py`、`tests/test_owned_characters_api.py`、`tests/test_add_character_owned_character.py`、`tests/test_preset_deployment.py`。

---

## 14. 文字列conditionと最大HPダメージ（2026-07-20実装）

キャラクターを参照するconditionでは、`param`に`name`、`baseName`、`tag_ids`を指定できる。

- `EQUALS`: 両辺が数値として解釈できる場合は数値一致。それ以外のスカラー値は文字列の完全一致。
- `CONTAINS`: 参照値が文字列なら部分一致、配列なら要素の完全一致。
- `tag_ids`: `disabled_tag_ids`を除いた有効タグ配列を参照する。
- 未知param、対象不在、型に合わない演算はfalseとする。

```json
{
  "source": "target",
  "param": "tag_ids",
  "operator": "CONTAINS",
  "value": "種別:瓦礫"
}
```

HPを最大HPとの比で見るときは、`param`に`HP割合`（別名 `HP比率`・`hp_percent`・`hp_ratio`、行動チャートの条件と同じ）を指定する。値は今のHP÷最大HP×100（小数を切り捨てない）。最大HPが分からないキャラクターでは条件をfalseとする。`失ったHP`（`lost_hp`）は最大HP−今のHP。最大HPは `maxHp` などの欄、なければ `states`・`params` の「最大HP」から読む（2026-11-23）。

```json
{"power_bonus":[{"operation":"FIXED","value":1,"apply_to":"base","condition":{"source":"self","param":"HP割合","operator":"LTE","value":20}}]}
```

上の例は、自分のHPが最大HPの20%以下なら、使うスキルの基礎威力を+1する（特殊パッシブの効果にも書ける）。

バフの `RESOLVE_START` では、以下の条件で持ち主の確定宣言に指定属性が1件以上あるかを調べられる。集計は行動可能な枠の確定宣言を使い、即時スキルや対象専用枠の宣言は含めない。同陣営の全員を調べる条件は [§9.1](#91-conditionsourcebattle) を参照。

```json
{"source":"self","param":"宣言属性","operator":"CONTAINS","value":"打撃"}
```

`CUSTOM_EFFECT`の`DEAL_TARGET_MAX_HP_DAMAGE`は、対象の`maxHp`と同じ値のダメージを即時に与える。与ダメージ倍率、被ダメージ倍率、軽減を適用しない。対象不在、`maxHp`不明、0以下では不発となる。

```json
{
  "timing": "HIT",
  "type": "CUSTOM_EFFECT",
  "target": "target",
  "value": "DEAL_TARGET_MAX_HP_DAMAGE"
}
```

この効果は通常のconditionと組み合わせられる。HPが既に0の対象へ適用しても死亡時効果は再発しない。

---

## 15. 召喚戦闘オブジェクトとフィールド集計（2026-07-31実装）

### 15.1 召喚テンプレートの特記JSON

召喚テンプレートの`特記JSON`では、次のキーを正式に使用できる。

```json
{
  "tag_ids": ["瓦礫"],
  "disabled_tag_ids": [],
  "SPassive": ["Pa-07"],
  "special_buffs": [],
  "flags": {}
}
```

文字列配列は空文字を除いて順序を保ったまま重複を除く。`SPassive`は特記JSONを先、専用の「パッシブスキル」列を後として結合する。専用列が空でも特記JSON側を消さない。不正な型はテンプレートIDとキー名を警告し、安全な空値へ変換する。

### 15.2 非行動設定

特殊パッシブの効果本体へ次を指定すると、通常行動スロットを生成しない。

```json
{"action_slot_mode":"none"}
```

対象選択用の内部アンカーは別途生成されるため、HPを持つ攻撃対象としては残る。

### 15.3 死亡原因の参照

`on_death`では次を使用できる。

- condition: `source="death_context"`, `param="killer_team"`。スキルによる死亡原因キャラクターの陣営を`ally`または`enemy`で返す。
- target: `KILLER`。スキルでHPを0にしたキャラクター。
- target: `KILLER_TEAM`。`KILLER`と同陣営で、配置済み・生存中・未離脱の全キャラクター。

死亡原因またはスキルIDがない場合は対象なし・条件falseとなる。

### 15.4 `SCHEDULE_EFFECT`

外側の効果行を評価するタイミングで予約し、指定ラウンド後のラウンド開始時に内側の効果を実行する。予約のタイミングは `RESOLVE_START` に限らず、ラウンド進行中に外側の効果行が発動するタイミングを使える。`round_offset` と `repeat_count` は1以上で、省略時はどちらも1。以下は `RESOLVE_START` での召喚の例。

```json
{
  "timing": "RESOLVE_START",
  "type": "SCHEDULE_EFFECT",
  "target": "self",
  "round_offset": 1,
  "repeat_count": 2,
  "effect": {
    "type": "SUMMON_CHARACTER",
    "summon_template_id": "U-02"
  }
}
```

内側の `effect.type` は `SUMMON_CHARACTER` または `APPLY_BUFF`。予約は発生元・ラウンド・内側の効果などから作る一意キーで重複を防止する。召喚は発生元の生死にかかわらず実行する。バフは外側の行で予約した対象が同じ戦闘で出撃中かつ生存していれば付与され、速度決定前に有効になる。以下はバフの被弾時効果で、持ち主へ翌ラウンドのバフ付与を予約する例。

```json
{
  "timing": "ON_DAMAGE",
  "type": "SCHEDULE_EFFECT",
  "target": "self",
  "once_per_round": true,
  "round_offset": 1,
  "effect": {"type":"APPLY_BUFF","buff_id":"Bu-11","lasting":1}
}
```

### 15.5 フィールドキャラクターフィルター

`target="FILTERED_CHARACTERS"`または`APPLY_BUFF_FROM_CHARACTER_COUNT`では、次の`character_filter`を使う。

```json
{
  "team": "same_team",
  "required_tag_ids": ["瓦礫"],
  "excluded_tag_ids": [],
  "alive": true,
  "placed": true
}
```

`team`は`same_team`、`opposing_team`、`any`に対応する。タグは`disabled_tag_ids`を除いた有効タグで完全一致判定する。

`APPLY_BUFF_FROM_CHARACTER_COUNT`は一致数×`value_per_character`を、指定バフの`data.power_bonus`（既定`apply_to="base"`）へ設定する。

```json
{
  "timing": "RESOLVE_START",
  "type": "APPLY_BUFF_FROM_CHARACTER_COUNT",
  "target": "self",
  "buff_name": "瓦礫吸収",
  "lasting": 1,
  "delay": 0,
  "value_per_character": 1,
  "apply_to": "base",
  "character_filter": {
    "team": "same_team",
    "required_tag_ids": ["瓦礫"],
    "alive": true,
    "placed": true
  }
}
```

---

## 16. シナリオNo.2用JSON完成例と読み方（2026-07-31）

この節は、シナリオNo.2『瓦礫で鋳るは魔の鋼』で追加したデータを、当時の項目名と効果JSONの完成形で示す。現在はSheetsへ貼り付けず、管理APIでDBの下書きに対応する項目を入れ、承認して公開する。
JSONを読むときは、原則として次の順番で確認する。

1. JSON全体が何の定義かを、対象の種類と`schema`で確認する。
2. スキルJSONでは、誰を選べるかを`target_scope`で確認する。
3. `effects`を先頭から読み、各効果の発動時期を`timing`で確認する。
4. 各効果の処理を`type`、処理対象を`target`で確認する。
5. `condition`や`character_filter`があれば、処理対象をさらに絞り込む。
6. `value`、`lasting`、`delay`、`repeat_count`などの数値を最後に確認する。

### 16.1 同じ「タグ」に見えるキーの区別

| 記法 | 意味 |
|---|---|
| `tags` | スキル自体の分類・挙動を表す文字列配列 |
| `tag_ids` | キャラクターが持つ固定分類。例: `瓦礫` |
| `disabled_tag_ids` | 一時的に無効化されているキャラクタータグ |
| `required_tag_ids` | フィルター対象に要求するキャラクタータグ |
| `excluded_tag_ids` | フィルター対象から除外するキャラクタータグ |

`tag_ids`を条件から読むときは、`disabled_tag_ids`に含まれる値を除いた有効タグだけを使う。

### 16.2 `Pa-07 魔力の籠った鉄塊`

入力先は特殊パッシブシートの「効果JSON」セル。

```json
{"action_slot_mode":"none","on_death":[{"timing":"IMMEDIATE","type":"APPLY_BUFF","target":"KILLER_TEAM","buff_id":"Bu-51","lasting":2,"delay":1,"condition":{"source":"death_context","param":"killer_team","operator":"EQUALS","value":"ally"}},{"timing":"IMMEDIATE","type":"APPLY_BUFF","target":"KILLER","buff_id":"Bu-52","lasting":3,"delay":1,"condition":{"source":"death_context","param":"killer_team","operator":"EQUALS","value":"enemy"}}]}
```

上から順に、次のように読む。

- `action_slot_mode:"none"`: このパッシブを持つキャラクターは通常行動スロットを生成しない。攻撃対象としては残る。
- `on_death`: HPが0になったときに評価する効果の配列。
- 1件目の`condition`: スキルによる破壊者が味方陣営ならtrue。
- 1件目の`target:"KILLER_TEAM"`: 破壊者と同陣営の配置済み・生存中・未離脱キャラクター全員。
- 1件目の`APPLY_BUFF`: `Bu-51`を2ラウンド、1ラウンド遅延で付与する。
- 2件目の`condition`: スキルによる破壊者が敵陣営ならtrue。
- 2件目の`target:"KILLER"`: 破壊したキャラクター本人。
- 2件目の`APPLY_BUFF`: `Bu-52`を3ラウンド、1ラウンド遅延で付与する。

`delay:1`により、どちらのバフも付与された次のラウンドから有効になる。死亡原因にスキルIDがない場合、この分岐は発動しない。

### 16.3 `U-02 鉄交じりの瓦礫`

召喚テンプレートシートでは、専用列と特記JSONを分けて入力する。

| 入力列 | 値 |
|---|---|
| パッシブスキル | `Pa-07` |
| 特記JSON | `{"tag_ids":["瓦礫"]}` |

特記JSONだけへまとめる場合は、次の形式も使用できる。

```json
{"tag_ids":["瓦礫"],"SPassive":["Pa-07"]}
```

専用の「パッシブスキル」列と`SPassive`の両方に同じIDがあっても、ロード時に完全一致の重複を除去する。

### 16.4 `Bu-51 鉄の恩恵`と`Bu-52 鉄の剛力`

`Bu-51`の効果JSON:

```json
{"power_bonus":[{"operation":"FIXED","value":2,"apply_to":"base"}]}
```

標準持続時間は`2`。

`Bu-52`の効果JSON:

```json
{"power_bonus":[{"operation":"FIXED","value":1,"apply_to":"base"}]}
```

標準持続時間は`3`。

`operation:"FIXED"`は固定値加算、`apply_to:"base"`は基礎威力への適用を表す。`Pa-07`から付与する場合は、パッシブ側の`lasting`がその付与の継続時間となり、バフ側の標準持続時間は直接付与時の既定値として残る。

バフの `power_bonus` に `operation:"ATTRIBUTE_USAGE"` を指定すると、斬撃・打撃・貫通の通常行動の解決後に、キャラごとの威力補正が変わる。`apply_to`（省略時は基礎威力）、整数の `value`（開始値）、`min_bonus`、`max_bonus` を指定する。属性を戦闘中に初めて使えば＋1、直前のラウンドで使っていれば使うたびに−1する。範囲を超えた値は上下限で止まる。先頭の有効な行が適用される。見込みと解決は更新前の値を使う。

### 16.5 `E-33 鉄根刺突`

入力先はスキルシートの「特記JSON」または「特記処理」セル。

```json
{"schema":"skill_json_rule_v2","id":"SKILL_E33","target_scope":"opposing_team","power_bonus":[],"cost":[],"effects":[{"timing":"RESOLVE_START","type":"APPLY_BUFF_FROM_CHARACTER_COUNT","target":"self","buff_name":"瓦礫吸収","lasting":1,"delay":0,"value_per_character":1,"apply_to":"base","character_filter":{"team":"same_team","required_tag_ids":["瓦礫"],"alive":true,"placed":true}},{"timing":"RESOLVE_START","type":"CUSTOM_EFFECT","target":"FILTERED_CHARACTERS","value":"DEAL_TARGET_MAX_HP_DAMAGE","character_filter":{"team":"same_team","required_tag_ids":["瓦礫"],"alive":true,"placed":true}},{"timing":"HIT","type":"APPLY_STATE","target":"target","state_name":"破裂","value":10},{"timing":"HIT","type":"APPLY_STATE","target":"target","state_name":"亀裂","value":3,"rounds":3}]}
```

`effects`は次の4件。

1. `RESOLVE_START`で、使用者と同陣営にいる生存・配置済みの`瓦礫`を数え、1体につき基礎威力を+1する一時バフを使用者へ付与する。
2. 同じ条件に一致する全キャラクターへ最大HPと同値のダメージを与え、瓦礫を一括破壊する。
3. スキルが対象へ的中したとき、《破裂》10を付与する。
4. スキルが対象へ的中したとき、《亀裂》3を3ラウンド付与する。

ここでの`buff_name`は、バフ図鑑をID参照して付与する通常の`APPLY_BUFF`とは異なる。`APPLY_BUFF_FROM_CHARACTER_COUNT`が、その場で可変値の一時バフを作るための表示名である。

### 16.6 `E-34 暴れ回る`

```json
{"schema":"skill_json_rule_v2","id":"SKILL_E34","target_scope":"opposing_team","power_bonus":[],"cost":[],"effects":[{"timing":"RESOLVE_START","type":"SCHEDULE_EFFECT","target":"self","round_offset":1,"repeat_count":2,"effect":{"type":"SUMMON_CHARACTER","summon_template_id":"U-02"}}]}
```

- `SCHEDULE_EFFECT`: 内側の`effect`を将来ラウンドへ予約する。
- `round_offset:1`: 使用した次のラウンド開始時に実行する。
- `repeat_count:2`: 内側の召喚効果を2回実行する。
- `summon_template_id:"U-02"`: `鉄交じりの瓦礫`を召喚する。

同じ予約の再処理では召喚数を増やさない。使用者が次ラウンドまでに戦闘不能になっても、成立済みの予約は実行する。

### 16.7 `E-35 瓦礫を狙う`

```json
{"schema":"skill_json_rule_v2","id":"SKILL_E35","target_scope":"any","power_bonus":[],"cost":[],"effects":[{"timing":"HIT","type":"DAMAGE_BONUS","target":"target","value":20,"condition":{"source":"target","param":"tag_ids","operator":"CONTAINS","value":"瓦礫"}}]}
```

- `target_scope:"any"`: 味方・敵のどちらも対象に選べる。
- `timing:"HIT"`: 対象への的中時に評価する。
- `type:"DAMAGE_BONUS"`: 通常ダメージとは別の追加ダメージを与える。倍率は掛からない。
- `condition.source:"target"`: 条件の参照元は攻撃対象。
- `param:"tag_ids"`と`operator:"CONTAINS"`: 対象の有効タグ配列に指定値が含まれるかを判定する。
- `value:"瓦礫"`: 要求するタグ。
- effect直下の`value:20`: 条件成立時の追加ダメージ。

対象が`瓦礫`タグを持たない場合、通常部分だけを解決し、追加20ダメージは発生しない。

### 16.8 入力後の確認

本番のマスターデータ7種類の公開後は `--pull` を実行する。

```bash
python app.py --pull
python scripts/skill_catalog_tool.py lint
```

その後、キャッシュで次を確認する。

- `data/cache/passives_cache.json`: `Pa-07.effect`
- `data/cache/summon_templates_cache.json`: `U-02.tag_ids`と`U-02.SPassive`
- `data/cache/buff_catalog_cache.json`: `Bu-51`と`Bu-52`
- `data/cache/skills_cache.json`: `E-33`、`E-34`、`E-35`

## 17. 効果スキーマ配信 API（計画60 PR60-1）

`GET /api/effect_schemas` は認証なしで `{"effect_types": EFFECT_SCHEMAS, "custom_effects": CUSTOM_EFFECT_SCHEMAS, "common_fields": COMMON_EFFECT_FIELDS, "target_labels": TARGET_LABELS}` を返す。DB・ルーム状態は変更しない。
各効果タイプは `label`・`description`・`internal`・`fields`・`summary`・`example` を持つ。`fields` は共通キーを除く effect のキーを記載し、入れ子は `data.count` のように表す。型は `int`・`number`・`string`・`bool`・`json`・`state_ref`・`buff_ref`・`skill_ref`・`summon_ref`・`glossary_ref`。
`required` は現行の入力契約を表す。代替キーが使える場合は説明へ併記する。このAPIは保存前検査を追加しない。
`internal=True` は `FORCE_UNOPPOSED`・`APPLY_FISSURE_BUFFED` のみ。ほかは `False`。名前別のカスタム効果は `label`・`description`・`fields` を持つ。
`render_effect_summary(effect)` は説明テンプレートへ値を埋め、対象を日本語化し、不足値を `?` とする。未知の効果タイプも `?` を返す。入れ子キーを読み、値を再びテンプレートとして解釈しない。
スキル専用画面は効果スキーマをAPIから読み込む。文章の読み取りは §5、保存・申請・承認の検査は管理APIで行う。

## スキルのDB正本・管理API（計画60 PR60-10）

通常スキル138件の正本は `catalog_entries` のkind=skill。空のときだけskills_cache.jsonから初回取り込みする。SYS-のシステムスキルはDBに保存せず、辞書を更新するたびにコード定義から追加する。管理APIの権限・保存・申請・承認は用語・バフと共通。専用画面はマスターデータの「スキル」から開く（PR60-11、E02 Part 15）。

保存項目は必須のデフォルト名称、チャットパレット、分類（物理・魔法・補助・防御・回避）、距離（近接・遠隔・広域-個別・広域-合算・空）、属性（打撃・斬撃・貫通・空）、取得コスト・基礎威力・ダイス威力・コスト・特記・発動時効果（文字列）、特記処理（オブジェクト、既定{}）。スキルIDと配信用の `tags` は保存しない。配信では特記処理をJSON文字列（空の{}は空文字列）に戻す。deprecatedは廃止時だけ付ける。

`to_memory` は配信の `tags` を、分類・発動時効果から自動で付く札、特記処理の手付け `tags`、効果から導いた自動タグの順に並べ、先に現れたものを残して重複を除く。効果からの自動タグは特記処理に書き戻さない。自動タグは用語とバフの名前から導くので、起動・`--pull`・シミュレーターはどれも `manager/catalog/kinds.py` の `LOAD_ORDER`（用語→バフ→スキル→ほか）の順に読み込む。`source:"skill"` の `tags` を `CONTAINS` で調べるバフの威力補正なども、この配信と共通のタグを読む。

戦闘と条件式はタグ名を完全一致で読む。手付けタグには次の名前をそのまま書く。タグの前後の空白や大文字・小文字の違いも区別する。定義は `data/skill_tag_names.json`、読み手の詳細は [B01 のスキルタグの節](B01_Skill_Logic_Core.md#戦闘で読むスキルタグ計画70-段階4) を参照。

| 手付けタグ | 意味 |
|---|---|
| 広域 | 複数の敵を対象にする。広域の指定が無ければ個別型 |
| マッチ不可 | 相手と対決せず、それぞれの順番に一方攻撃を行う。待機の防御・回避も反応しない |
| 非ダメージ | ダメージを発生させない |
| 強硬スキル | 割れても攻撃のときに戻る強硬ダイスを持つ。`hard_dice` の指定から自動で付く |
| 牽制スキル | 衝突で割った強硬ダイスを戻らなくする。強硬ダイスのない攻撃の技に勝ったときは、与ダメージを50%減らす |
| 自滅 | 使用後に使用者が戦闘不能になる |
| 自己対象 | 使用者自身を対象にする |
| 同陣営指定 | 同じ陣営のスロットを対象にする |
| 宝石の加護 | 1キャラクターにつき1戦闘に1回まで |
| ラウンド終了 | 「その後、ラウンド終了」と効果文で相互変換する |

「攻撃」「守備」「防御」「回避」は分類から、「即時発動」は補助スキルの発動時効果の `[即時発動]` から付く。

自動タグの名前は用語図鑑の表示名に「付与」「参照」「消費」をつなぐ（`亀裂付与`・`亀裂参照`・`凝魔消費`）。用語に登録した消費・変換効果は、効果名をそのまま使う（`亀裂崩壊`・`血漿転化`）。状態・バフの参照名は用語の表示名または同義語と照合する。用語だけを改名する場合は、特記処理やバフが使う参照名を同義語に残し、タグ名で条件を指定するデータを更新する。判定表は [B01 §3](B01_Skill_Logic_Core.md#3-effect-type-実装一覧) を参照。

`GET /api/catalog/skill` は各行の `payload` と別に `effect_tags` を返す。公開・下書き・承認待ちではそれぞれの特記処理から導く。制作者とアプリ管理者には、公開用語「スキルタグ」から自動タグ名を除いた手付け候補を `manual_tag_options` で返す。`POST /api/catalog/skill/inspect` は編集中の内容から導いた `effect_tags` を `problems` とともに返す。管理画面の一覧は手付けタグと `effect_tags` で絞り込める。

特記処理の手付け `tags` に自動タグの名前があれば、検査はエラーを返し、下書きの保存・申請・承認を止める。スキル・バフ・アイテム・特殊パッシブ・輝化スキル、およびホロウのバフの条件では、`param: "tags"` の `value` と `match.tags` を検査する。分類から付くタグ、戦闘が読む手付けタグ（`data/skill_tag_names.json`）、用語の「スキルタグ」、公開スキルや検査中のスキル自身の手付けタグ、公開用語から作れる自動タグ名のいずれにも当たらない名前は警告にし、その警告だけでは保存や申請を止めない。

新規下書きではid_prefix（Ps・Pb・Pp・Ms・Mb・Mp・D・B・C・E）が必須。next_id?prefix=Psでそのカテゴリの次の番号を求める。承認の正式IDは選んだ接頭辞と一致させる。既存スキルの下書きは公開IDから接頭辞を決める。

形と特記処理の厳密な読み取り、バフIDの参照切れは申請を止め、未公開の仮IDは承認を止める。X-のバフ下書きは申請まで参照でき、バフ承認時にスキル下書き内の仮IDも置き換える。廃止バフ・未知のbuff_name・相場逸脱・定型と異なるチャットパレットは注意だけ。定型は基礎威力＋ダイス威力＋【ID 名称】。能力補正の項は書かず、書いてあれば申請を止める。効果の共通項目timing・targetの候補はjson_rule_v2の定義を正とし、conditionはsource・param・operator・valueで表す。効果スキーマAPIにも共通項目を返す。

参照箇所は他スキル・アイテム・特殊パッシブ・輝化スキル・召喚テンプレートの値（JSON文字列内も含む）から求める。スキル・用語・バフの公開・廃止・復元後は、共有のスキル辞書を作り直し、`catalog_updated` で画面側の `allSkillData` を読み直す。読み終わるまで古い辞書を保ち、古い通信応答で新しい辞書を上書きしない。

新規スキルのチャットパレット等に含まれる自身の仮IDは、承認時に選ばれた正式IDへ置き換えてから公開検査を行う（PR60-11）。他の未公開の仮IDは引き続き承認を止める。

## 残る4種類のDB管理（計画60 PR60-14）

アイテム（item/I-・3件）、特殊パッシブ（passive/Pa-・8件）、輝化スキル（radiance/S-・9件）、召喚テンプレート（summon/U-・3件）もcatalog_entriesを正本とする。各種類が空の場合だけ種類別キャッシュから履歴付きで取り込む。公開APIの辞書の形はキャッシュと同じで、前3種はid、召喚はbaseNameを配信時に付ける。管理用payloadにはIDを含めない。

項目は `manager/catalog/kinds.py` の `KINDS` の定義に従う。名前は必須。itemはdescription/flavor/consumable/usable/round_limit/effect、passiveはcost/description/flavor/effect、radianceは同項目にduration/granted_tag_idsを持つ。summonは現行キャッシュの19項目を型付きで持つ。効果のオブジェクトの内容と戦闘処理は変更しない。

召喚テンプレートの項目は次のとおり。

| 項目 | 型 |
|---|---|
| `baseName` | 配信時の正式ID（管理payloadには含めない） |
| `name` | 文字列、必須 |
| `hp`・`maxHp`・`mp`・`maxMp` | 整数 |
| `initial_skill_ids`・`hidden_skills`・`SPassive`・`radiance_skills` | 文字列の配列 |
| `inventory` | オブジェクト |
| `summon_duration_mode` | 文字列 |
| `summon_duration` | 整数 |
| `allow_duplicate_same_team` | 真偽値 |
| `params`・`special_buffs` | 配列 |
| `tag_ids`・`disabled_tag_ids` | 文字列の配列 |
| `flags` | オブジェクト |

召喚のinitial_skill_ids・hidden_skillsはskill、SPassiveはpassive、radiance_skillsはradianceを参照する。公開版・下書きのどちらにも存在しないIDはエラー、廃止版の参照は注意。承認時は未解決のX-を禁止する。本文の用語リンク検査は全種類共通。使われている所は公開辞書を走査して求め、ファイルやローダーの古いキャッシュへ戻らない。公開・廃止・復元後は次の読み出しから新しい公開辞書を使う。

### マスターデータの印（計画66 PR66-2・4）

| 種類 | 項目 | 型・既定値 |
|---|---|---|
| バフ（`buff`） | `marks` | 文字列の配列、既定 `[]` |
| 特殊パッシブ（`passive`） | `marks` | 文字列の配列、既定 `[]` |
| アイテム（`item`） | `marks` | 文字列の配列、既定 `[]` |
| スキル（`skill`） | `marks` | 文字列の配列、既定 `[]` |

印は `enemy`（敵専用）・`known`（図鑑に最初から載せる）。スキルにも同じ印の配列を持たせる。敵専用はIDの頭Eで判定し、スキルの管理画面ではenemyの入力欄を出さない。未知の値・重複は検査エラーになり、申請を止める。既存の公開版で印が省略されているときは空として扱う。公開辞書は印が付いている項目に `marks` を載せ、`--pull` でも引き継ぐ。

一般スキル（`E-` 以外）と `enemy` の付いていないバフ・特殊パッシブ・アイテムが、敵専用の公開データや `E-` のスキルを参照すると注意を出す。参照は「参照している物」と同じ規則で照合する。印による検査の注意は `enemy` に限る。

### 管理画面の条件付き表示（計画60 PR60-17）

`EFFECT_SCHEMAS` の各fieldに任意の `visible_when` を持たせる。形は効果内のパスと一致する値の辞書（例：`{"state_name":"亀裂"}`）。すべて一致するときだけ欄を表示する。`APPLY_STATE.rounds`・`source` に適用し、`/api/effect_schemas` でそのまま配信する。表示用の印だけで、実行・検査・保存の意味は変えない。隠れた値も削除しない。

### 効果スキーマの系統（計画60 PR60-19）

EFFECT_SCHEMASの各タイプはgroupを持つ。配信と管理画面だけの情報で、戦闘の実行・保存・読み取り規則は変えない。系統と表示順は「状態異常」「バフ」「スタック」「威力・ロール」「ダメージ・回復」「行動・進行」「特殊」。管理画面の効果タイプはこの系統でまとめる。

### コスト欄と補正を適用しない特記（計画60 PR60-20）

スキルの文章の欄は `コスト`・`発動時効果`・`特記`。取得に使う経験値は `取得コスト`、戦闘の支払い設定は `特記処理.cost` のまま。E-14の「出血を5得る」は使用の代償としてコスト欄に残す。旧キーは起動時に公開・下書き・履歴のスキルだけで移し、両方のキーを持つ行があれば移行を取り消して起動を中止する。通常の読み手は新キーだけを読む。

分類が物理なら「このスキルには物理補正を適用しない。」、魔法なら「このスキルには魔法補正を適用しない。」を特記の独立した文に書く。用語リンクを外して比較し、末尾の「。」は省略できる。分類に合う文があれば①の面数に能力補正を足さず、文章の読み取りでは効果に変換せず読み飛ばす。新しい保存項目は作らない。

### 効果タイプ追加の依頼文

マスターデータ管理画面の「効果のリクエスト」で「依頼文としてコピー」を押すと、欲しい効果、文の例、近い効果タイプ、元の下書きの効果 JSON を Markdown で取得できる。下書きが消えていれば公開中の版を参照する。新しい効果タイプの実装では `manager/battle/effect_handlers/` の `HANDLERS` と `SCHEMAS` をそろえ、`tests/test_effect_schemas.py` でキーの一致を確かめる。

### スキルの文章を読み取る規則（PR60-23）

発動時効果では、行頭のタイミングを次の指定まで引き継ぐ。「〜なら、」は条件として読み、続く効果の対象と分ける。「より高い／大きい」は GT、「より低い／小さい」は LT とする。空欄は効果を作らない。スキルの行頭の「即時発動」は PRE_MATCH、「戦闘開始時」は RESOLVE_START として読む。再使用の回数、亀裂崩壊の消費量に応じた効果、付与の上限は、直前の該当する効果にまとめる。蓄力・凝魔を消費して FP・MP・HP を得る文は消費と獲得を一つの効果にする。

「ラウンド後に」は付与の遅れ、「ラウンド後まで」は今のラウンドを含む持続。出血遷延は count で数える。出血氾濫の対象は既定で相手とし、「自分に」と書けば自分になる。「その後、ラウンド終了」は効果文変換で同名の手付けタグとして保持する。戦闘中のラウンド終了時効果は `END_ROUND` を使う。

往復の比較では、キーの順序・空の配列やオブジェクト・画面から渡す target_scope を除く。対象の省略と target、delay の省略と 0、lasting の省略と -1、重複した stat や data.buff_id、data.count と直下の count、表示専用の flavor と data.display_name をそろえる。タグの並びと、異なるタイミング同士の効果の並びは比較から除く。同じタイミング内の効果の順序は保つ。再使用の既定回数は1。威力補正は operation に統一し、省略時は FIXED、apply_to の既定は base、threshold の既定は1とする。単純な GTE 条件の固定加算と同じ source・param・threshold の FIXED_IF_EXISTS は同じ意味として比較する。

### 効果から文章を作る規則（PR60-24）

文章生成は読み取りと同じ文型を使う。発動時効果は最初に出た順のタイミングごとにまとめ、条件を本文の前に置く。用語図鑑の名前は用語リンクにし、補正を付けない特記の定型文は引き継ぐ。

同じタイミングで資源数を条件にした基礎威力加算と、その資源を同じ数だけ消費する効果は、順に実行される一組を一文にできる。加算値が消費数で割り切れる組は、スタックごとの加算と区別できるように文末に「(固定)」を付ける。再使用の上限は1回の使用ごとの回数を示す「この効果による再使用はN回まで」と書く。生成した文章は往復の比較と同じ意味の規則で検証する。

## バフの分類と一括付け（計画66 PR66-5）

バフの`category`は文字列、既定は空文字。値は能力の増減・状態異常の強化・特殊スタック・出身の恩恵・物語、または未分類の空文字。公開済みDBへの自動付与は行わない。初回取り込み用JSONキャッシュだけに、計画66論点18の53件の分類を記す。

`POST /api/catalog/<kind>/bulk`は公開版IDと`base_revision`の一覧、変更内容（category、marks_add、marks_remove）を受ける。分類はバフ・用語だけ、印はmarks対応種類だけが対象。1件ごとに既存の保存・申請・承認の検査を通し、ほかの中身を保持する。1件単位でトランザクションを確定し、失敗分はその項目の変更を取り消す。承認履歴は通常の公開と同じく1件ずつ残す。`catalog_updated` は1件でも公開したとき、一括の終わりに種類ごと1回だけ送る（全員の画面が読み直すため）。

要求の形は `{"entries":[{"entry_id":"Bu-00","base_revision":1}],"changes":{"category":"能力の増減","marks_add":["enemy"],"marks_remove":["known"]}}`。返事は `changed`・`skipped` の件数と `results` の項目別結果。結果には `entry_id` と `status`（`published`・`pending`・`skipped`）、飛ばした理由は `reason` を入れる。分類を変えない場合は `category` を送らず、未分類にする場合は空文字を送る（バフだけ）。

## 伏せた特殊パッシブ

ユニットおよび召喚テンプレートの `hidden_passives` は `{passive_id, reveal_when}` の配列。ID は特殊パッシブを参照し、同じ ID の重複と通常のパッシブ欄との重複は指定できない。`reveal_when` は任意のオブジェクトで、`hp_percent_lte`（0〜100 の整数）と `round_gte`（1 以上の整数）を指定できる。両方指定した場合は両方の成立を要する。条件を省くとスキルか行動チャートで公開できる。

## バフの誘発効果（計画35 PR35-12）

バフの `effect.effects` にスキルの効果と同じ形の行を配列で記述する。各行の `timing` は `PRE_MATCH`・`HIT`・`WIN`・`LOSE`・`UNOPPOSED`・`END_MATCH`・`START_ROUND`・`END_ROUND`・`BATTLE_START`・`ON_KILL`・`RESOLVE_START`・`ON_DAMAGE`・`HIT_CONFIRMED` のいずれか。

| バフのタイミング | 発動する場面 | `target` の既定値 |
|---|---|---|
| `RESOLVE_START` | 宣言確定後、最初の行動より前。確定宣言の属性を条件にできる | `self`（持ち主） |
| `ON_DAMAGE` | 他のキャラのスキルで持ち主が正のダメージを受けたとき | `self`（被弾した持ち主）。`target: "target"` で攻撃したキャラを選べる。条件では `source: "trigger_target"` で参照できる |
| `HIT_CONFIRMED` | 持ち主の攻撃の技の打が当たるたび、本体ダメージと被弾時の処理が済んだ後（対象が生存しているときだけ） | `target`（的中した相手）。条件では `source: "hit_target_before"` でその行動の使用時より前の相手の状態を参照できる |

```json
{
  "effects": [{
    "timing": "HIT",
    "type": "APPLY_STATE",
    "target": "target",
    "state_name": "出血",
    "value": 1,
    "condition": {"source": "skill", "param": "属性", "operator": "EQUALS", "value": "斬撃"}
  }]
}
```

分類条件は同じ位置に `param: "分類"` と `value: "物理"` などを書く。マスターとホロウのバフは同じ検査を使う。対象ごとの絞り込みには `character_filter.condition` を使える。撃破を条件にする場合の `trigger_target` は、効果の適用先に関係なくその撃破の対象を指す。

使用の前から亀裂がある相手に的中させたとき、打ごとに固定3ダメージを与える例（淵遺物「中身の漏れ出す酒瓶」）。

```json
{"effects":[{"timing":"HIT_CONFIRMED","type":"APPLY_STATE","target":"target","state_name":"HP","value":-3,
  "condition":{"source":"hit_target_before","param":"亀裂","operator":"GTE","value":1}}]}
```

マッチに負けたときに受ける各打の通常ダメージを減らすバフは、`effect` に `match_loss_damage_reduction` を書く。条件の `skill` は敗者自身のスキル。

```json
{"match_loss_damage_reduction":{"value":5,"condition":{"source":"skill","param":"属性","operator":"EQUALS","value":"打撃"}}}
```

`APPLY_BUFF_FROM_CHARACTER_COUNT` に `apply_to: "stack"` を指定すると、条件に合う人数に `value_per_character` を掛けた個数のスタック型バフを付与する。

誘発効果の `if_any_character` にキャラクターフィルターを指定すると、一致するキャラがいる場合に発動する。`trigger_target` はスキルの誘発でも元の相手を指す。

| バフの効果行の項目 | `true` を指定したとき |
|---|---|
| `once_per_party` | 同じタイミングのパーティ一括処理内で、同一陣営・バフ・行につき成功した発動を1回に制限する。全体対象の行は、その発動で該当する全員に適用する |
| `once_per_round` | 持ち主・バフ・行につき、同じラウンド内で成功した発動を1回に制限する。単独で指定すると、複数の対象候補のうち最初に発動した1人まで |

どちらも真偽値で、省略時は制限なし。被弾時に翌ラウンドのバフを予約する例は [§15.4](#154-schedule_effect) を参照。

ラウンド終了時に、出撃中で現在HPが最も低い味方1人を、同じ陣営で1回だけ回復する例。

```json
{"effects":[{"timing":"END_ROUND","type":"APPLY_STATE","target":"PARTY_HP_LOWEST","state_name":"HP","value":5,"once_per_party":true}]}
```
