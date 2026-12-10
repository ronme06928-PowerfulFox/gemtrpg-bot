<!-- 旧: 08_Skill_Logic_Reference.md + 13_Fissure_Round_Management_Spec.md を統合 (2026-05-09) -->

# スキルロジック実装リファレンス Part 1: 効果処理コア

**最終更新日**: 2026-11-06（計画60 PR60-1：効果スキーマの追加手順）
**系統**: B — 戦闘・スキル仕様
**統合元**: 08_Skill_Logic_Reference / 13_Fissure_Round_Management_Spec

---

## 本書の構成

- Part 1（本書）: 効果処理コア — effect 処理基本・条件判定・亀裂仕様
- Part 2: → B02_Skill_Logic_Extensions.md（GRANT_SKILL/召喚/自滅/Fallback/スタックVariant）
- 戦闘進行: → B03_SelectResolve_Spec.md

---

# スキルロジック実装リファレンス（実装準拠）

**最終更新日**: 2026-05-09  
**対象実装**: `manager/game_logic.py` / `manager/battle/` / `events/battle/common_routes.py`

---

## 0. 本書の位置づけ

- 本書は「現在のコードで実際にどう動くか」をまとめた実装準拠リファレンスです。
- 旧来の手動テスト用バグ調査メモは本書へ統合し、恒常仕様のみを残しています。
- Select/Resolve の戦闘進行そのものは `manuals/implemented/B03_SelectResolve_Spec.md` を正とします。

---

## 1. 効果処理の基本モデル

`process_skill_effects(...)` は、`effects[]` を上から順に走査し、以下で処理します。

1. `timing` 完全一致の効果のみ対象化  
2. 対象選定（`self`, `target`, `ALL_ENEMIES`, `ALL_ALLIES`, `ALL`, `NEXT_ALLY`, `PARTY_HP_LOWEST`, `target_select=RANDOM`）
3. 条件判定（`check_condition`）  
4. 変更予約（`changes_to_apply`）を蓄積  
5. 呼び出し側で状態へ反映

重要:

- 同一 `effects[]` 内では、先に評価された効果結果が後続の条件判定へ反映されます（逐次シミュレーション）。
- そのため「効果1で状態付与 -> 効果2でその状態を条件判定」は同一タイミング内で成立します。
- `PARTY_HP_LOWEST` は出撃中の同陣営の生存者から現在HPが最も低い1人を選びます。召喚と控えは候補から外します。同じHPなら、ホロウの味方はラン開始時の編成順、それ以外はキャラ一覧の順で先の1人を選びます。

---

## 2. 条件判定（condition）

### 2.1 対応ソース

- `source: self | target | target_skill | skill(actor_skill)`

### 2.2 対応演算子

- 数値比較: `GTE`, `LTE`, `GT`, `LT`, `EQUALS`
- 配列/タグ: `CONTAINS`

### 2.3 `敏捷` と `速度値` の違い

- `敏捷`: 通常ステータス（`params` / バフ込み）。旧称は `速度`
- `速度値`: ラウンドごとの initiative 実値（ロール結果）
- 速度範囲：最小値は「2＋敏捷÷6」、最大値は「5＋（敏捷＋3）÷6」。割り算の端数は切り捨てる。

| 敏捷（最小値） | 最小値 | 敏捷（最大値） | 最大値 |
|---|---:|---|---:|
| 0〜5 | 2 | 0〜2 | 5 |
| 6〜11 | 3 | 3〜8 | 6 |
| 12〜17 | 4 | 9〜14 | 7 |
| 18〜23 | 5 | 15〜20 | 8 |
| 24〜29 | 6 | 21〜26 | 9 |
| 30〜35 | 7 | 27〜32 | 10 |

パラメータの「速度最小値」「速度最大値」は、指定した側の値を個別に上書きする。最小値は1以上とし、上書き後に逆転した場合は最大値を最小値まで引き上げる。

「速度スタイル」はキャラごとに1つ持つパラメータ。値は「標準」「堅実」「奔放」。省略・空欄・それ以外の値は標準として扱う。上書きと逆転補正を適用した後、次の表に従って範囲を変える。

| スタイル | 範囲の変化 | 敏捷13の例 |
|---|---|---|
| 標準 | そのまま | 4〜7 |
| 堅実 | 最小値＋1、最大値−1。元の範囲が3通り以下ならそのまま | 5〜6 |
| 奔放 | 最小値−1、最大値＋1。最小値の下限は1 | 3〜8 |

上下限を同じだけ動かすため、通常は平均が変わらない。奔放の適用前に最小値が1の場合は、下限を1に保つため平均が0.5上がる。

ラウンド開始時に、各行動スロットについてスタイル適用後の範囲内の整数を等確率で1つ選ぶ。出目に加速・減速とステージ効果「SPEED_ROLL_MOD」を反映し、結果の下限を1とする。通常のラウンド開始と Select/Resolve で同じ処理を使い、確定した速度値が同じ組だけ追加でスロットごとに1d6を振って処理順を決める。

スロットには「speed_stat」（敏捷）、「speed_min」「speed_max」（出目の範囲）、「speed_roll」（出目）、「speed_modifier」（加速・減速とステージ効果の合計）、「initiative」（確定値）を持たせる。ログは「4〜7(6)+1 = 7」の形で表示し、補正が0なら省略する。ログの範囲にはスタイルを反映し、スタイル名はキャラ詳細で確認できる。

`速度` と `速度値` が紛らわしかったため、パラメータ側を `敏捷` に改名した。
保存済みデータの `速度` は `manager/labels.py` の `STATUS_NAME_ALIASES` が
読み込み時に `敏捷` へ正規化するため、旧データもそのまま動く。

`param: 速度値` の評価順:

1. `context.timeline` の `speed`
2. `context.battle_state.slots[*].initiative`
3. キャラの `totalSpeed`
4. 見つからなければ `0`

### 2.4 状態異常スタック合算パラメータ

- `condition.param` には次を指定できる。
  - `状態異常スタック合計:<状態名1>,<状態名2>,...`
- `状態異常スタック合計` の省略形（状態名の列挙なし）は無効。
- 全種合算したい場合も、必ず全状態名を列挙する。
  - 例: `状態異常スタック合計:出血,破裂,亀裂,戦慄,荊棘`
- 列挙形式は、指定した状態名のみを合算する（区切りは `,` / `、` / `・`）。
- 合算対象は正値（`value > 0`）のみ。

### 2.5 `APPLY_BUFF_PER_N` の source 解決

- `source=self` は使用者を参照する。
- `source=target` かつ `target=self` の場合は、同タイミングの自己バフ増減後状態ではなく「元の対象（命中先）」を参照する。
- これにより「対象の状態異常合計を基準に、自分へ蓄力/凝魔を得る」が安定して成立する。

---

## 3. Effect Type 実装一覧

| Type | 概要 | 主な追加仕様 |
| :--- | :--- | :--- |
| `APPLY_STATE` | 状態異常・数値付与 | 亀裂（正値付与）は継続ラウンド付きバケット管理 / 受け手側 `state_receive_bonus` を合算 |
| `APPLY_STATE_PER_N` | 参照値Nごとの状態付与 | `source/source_param/per_N/value/max_value` |
| `APPLY_BUFF_PER_N` | 参照値Nごとのバフスタック付与 | `source/source_param/per_N/value/max_count` |
| `MULTIPLY_STATE` | 状態値を乗算 | `int(x * multiplier + 0.5)` で丸め |
| `APPLY_BUFF` | バフ付与 | `buff_id` から名称解決可 / スタック系は `data.count` |
| `REMOVE_BUFF` | バフ解除 | 名前一致削除 |
| `DAMAGE_BONUS` | 追加ダメージ | `total_bonus_damage` へ加算 |
| `MODIFY_ROLL` | ロール補正 | ロール値補正として加算 |
| `MODIFY_BASE_POWER` | 基礎威力補正 | baseレーン加算 |
| `MODIFY_FINAL_POWER` | 最終威力補正 | finalレーン加算 |
| `FORCE_UNOPPOSED` | 一方攻撃化要求 | Select/Resolve側で解釈 |
| `USE_SKILL_AGAIN` | 同スキル再使用要求 | Resolve層で仮想スロット差し込み |
| `CUSTOM_EFFECT` | プラグイン効果 | `manager/battle/effect_handlers/custom/*` 実装へ委譲 |

`USE_SKILL_AGAIN` の実データ:

- `max_reuses`（既定1）
- `consume_cost`（既定false）
- `reuse_cost`（任意。差し込み時に支払い判定）

### 戦闘で読むスキルタグ（計画70 段階4）

戦闘の分岐、使用条件の `match.tags`、効果条件の `CONTAINS` は、タグ配列の要素を名前の完全一致で読む。前後の空白や大文字・小文字をそろえず、別名やスキル名からも補わない。たとえば「回避付与」は「回避」として扱わない。

| 手付けタグ | 読み手と意味 |
|---|---|
| 広域 | 対象指定と盤面表示。広域の指定が無い場合は個別型。合算型は距離または対象形式で指定する |
| マッチ不可 | 対決。通常の勝敗比較を行わず、それぞれの攻撃を処理する |
| 非ダメージ | 効果処理。ダメージを発生させない |
| 強硬スキル | マッチ敗北時、相手の処理後に基礎威力で強硬攻撃を行う。牽制や回避成功で不発になる |
| 牽制スキル | 強硬スキルに勝つと相手の強硬攻撃を止める。通常スキルに勝つと与えるダメージが半分になる（端数切り捨て） |
| 自滅 | 使用後に使用者が戦闘不能になり、自滅を演出に記録する |
| 自己対象 | 対象指定。対象選択を省き、使用者自身を対象にする |
| 同陣営指定 | 対象指定。同じ陣営のスロットを対象にする |
| 宝石の加護 | 使用制限。キャラクターごとに1回の戦闘で1回まで |
| ラウンド終了 | 管理画面の効果文変換。「その後、ラウンド終了」を保持する |

明示した `target_scope` が対象タグより優先する。役割は分類と「攻撃」「防御」「回避」「守備」、即時発動は「即時発動」で判定する。これらは配信時に自動で付く。内部の `free_cost` はコスト支払いと対決を省いて効果だけを処理するフラグで、管理画面の手付け候補には含めない。タグ名の定義は `data/skill_tag_names.json` にあり、Python と JavaScript で共用する。

### 効果から導くスキルタグ（計画70 段階1）

`manager/catalog/skill_effect_tags.py` の判定表は、特記処理に書かれた効果からタグを導く。発動条件がある効果と、敵・味方・自分に対する効果を含む。状態の名前は用語図鑑の「状態異常」「バフ」「デバフ」、名前付き効果は `effect_glossary_map.py` が結び付ける用語の「効果」を読む。HP・MP・FP・速度値や、付与するバフの中で起きる処理は対象外。

| 入力 | 出すタグ |
| :--- | :--- |
| `APPLY_STATE` | `state_name` の付与（正値）または消費（負値）。0はタグなし |
| `APPLY_STATE_PER_N` | `state_name` の付与と、`source_param` の参照 |
| `APPLY_BUFF`、`APPLY_BUFF_PER_N` | `buff_name` または `buff_id` から引いたバフ名の付与。用語に登録された対象だけ |
| `CONSUME_BUFF_COUNT_FOR_GAIN`、`CONSUME_BUFF_COUNT_FOR_POWER` | `buff_name` の消費。`gains` の状態・バフ処理からも導く |
| `CUSTOM_EFFECT` | `CUSTOM_EFFECT_TERMS` に対応する出血氾濫・破裂爆発・亀裂崩壊・戦慄殺到・荊棘飛散。`FISSURE_COLLAPSE` は誘発先の効果名も付ける（省略時は破裂爆発） |
| `CONVERT_STACK_RESOURCE_VARIANT` | `effect_term` が返す血漿転化・爆破誘導 |
| `MULTIPLY_STATE` | 倍率が1より大きい場合に `state_name` の付与 |
| `USE_SKILL_AGAIN` | `stack_reuse_cost.buff_name` の消費 |
| 威力補正の `param`、効果・威力補正の `condition.param` | 対象となる状態・バフの参照。`_count` や `buff_count:` を除いて照合する |
| コストの `type` | 支払う状態の消費 |

次の効果タイプには、そのタイプ固有のタグを付けない。効果に付いた条件は上の共通規則で読む。

| 効果タイプ | 理由 |
| :--- | :--- |
| `APPLY_FISSURE_BUFFED` | 期限付き亀裂の内部処理。スキルの付与は `APPLY_STATE` などで表す |
| `APPLY_BUFF_FROM_CHARACTER_COUNT` | キャラクター数を基にその場で生成する補正バフ。個別の付与規則の対象外 |
| `REMOVE_BUFF` | 指定したバフを解除する処理。`stack_reuse_cost` などの資源消費とは別に扱う |
| `DAMAGE_BONUS`、`MODIFY_ROLL`、`MODIFY_BASE_POWER`、`MODIFY_FINAL_POWER`、`FORCE_UNOPPOSED`、`DRAIN_HP` | ダメージ・威力・攻撃方式・HPの処理 |
| `GRANT_SKILL`、`REVEAL_PASSIVE`、`SUMMON_CHARACTER`、`SCHEDULE_EFFECT` | スキル付与・公開・召喚・予約の処理。予約した効果は導出時に展開しない |
| `CUSTOM_EFFECT` の `APPLY_SKILL_DAMAGE_AGAIN`、`END_ROUND_IMMEDIATELY`、`DEAL_TARGET_MAX_HP_DAMAGE` | 再ダメージ・ラウンド進行・HPに基づくダメージの処理 |

導出は特記処理だけを読み、バフの中身はたどらない。付与量を上げるバフを付けるだけのスキル（Pp-03 の Bu-41 など）には付与のタグを付けない。判定が意図と合わないスキルには個別の例外を設けず、判定表を直して写しとの差分で確かめる。

`python scripts/skill_effect_tags_report.py` でキャッシュ全件の自動タグとタグ別件数を確認できる。導出の差分は `tests/fixtures/skill_effect_tags.json` と照合する。

---

## 4. CUSTOM_EFFECT 実装名

主に以下が運用対象です。

- `破裂爆発`
- `亀裂崩壊_DAMAGE`
- `出血氾濫`（即時出血処理。ラウンド終了時と同一ロジック）
- `戦慄殺到`
- `荊棘飛散` — 対象の荊棘・荊棘重絡を全消費し、`ceil(荊棘 × 荊棘重絡 ÷ 分配人数)` を対象と同陣営（発動側から見た相手陣営）全員に分配（荊棘重絡 = 0 では荊棘×1として `ceil(荊棘 ÷ 分配人数)`）
- `DRAIN_HP`

後方互換:

- `APPLY_SKILL_DAMAGE_AGAIN` は旧式。Select/Resolve では再使用要求へ読み替えます。

---

## 5. 状態異常・バフの制約

### 5.1 亀裂の付与とダメージ参照

- 正値の亀裂付与に、同一ラウンド内の対象ごとの回数制限はありません。
- `HIT` / `AFTER_DAMAGE_APPLY` で新たに付与された亀裂は、その付与を発生させた同じダメージには乗らず、次にスキルでダメージを受ける時から有効です。
- Select/Resolve では `END_MATCH` / `WIN` / `LOSE` がスキルダメージ判定より前に発火するため、これらの timing で付与された亀裂は同じマッチのスキルダメージに反映されます。
- 負値付与（減少）は従来どおり制限しません。
- 旧仕様の `flags.fissure_received_this_round` が保存済みルームに残っていても、現在の付与判定では参照しません。

### 5.2 Speed系バフ

- `Bu-11`（加速）/`Bu-12`（減速）は RoundStart initiative 計算にのみ反映。
- 付与後1ラウンド待機してから1ラウンド有効。開始時のロール直後には消去せず、終了時に期間を減らす（D24裁定）。

### 5.3 出血処理共通ロジック（`round_end` / `出血氾濫`）

- 出血ダメージ処理は `resolve_bleed_tick(...)` に共通化され、ラウンド終了時と `CUSTOM_EFFECT: 出血氾濫` の両方で同じ規則を使う。
- 1回の処理規則:
  - ダメージは「現在の出血値」ぶん発生
  - `Bu-08`（出血遷延）が有効なら `count` を1消費し、その回の出血値は減衰しない
  - `Bu-08` が無効なら、処理後の出血値は `floor(出血/2)` へ減衰
- `Bu-08` は round 経過で減らず、出血ダメージ処理イベント発生時のみ減少する。
- 互換動作として `count` 未設定の旧 `Bu-08` データは 1 回分として扱う。

### 5.4 震盪（受け手側 `state_receive_bonus`）

- `震盪` はバフ定義の `effect.state_receive_bonus` で定義する。
- 補正は `APPLY_STATE` / `APPLY_STATE_PER_N` の正値付与時のみ適用される。
- `stat="破裂"` とした場合、破裂付与値へ加算される（負値付与には適用しない）。
- 付与側 `state_bonus` と受け手側 `state_receive_bonus` は合算される。
- `consume=true` のルールは受け手（target）側バフを消費する。
- `Bu-29` の再付与は専用挙動:
  - `count` は加算スタックされる（`count` 省略時は +1）。
  - `lasting` は更新されず、最初に付与された値を維持する。

### 5.5 荊棘・荊棘重絡

#### 荊棘の消滅タイミング

荊棘はスキル使用後に消滅する。消滅時の挙動はスキルの分類で決まる。

| 分類 | ダメージ | 荊棘 |
|---|---|---|
| `物理` / `魔法` | 荊棘値ぶんの HP 自傷（`DamageSource.THORNS`） | 0 に |
| `補助` / `防御` / `回避` | なし | 0 に |

判定に使う定数（`manager/constants.py`）:

```python
THORNS_DAMAGE_CATS = {"物理", "魔法"}
THORNS_SAFE_CATS   = {"防御", "回避"}
```

処理は1対1の解決（`duel_solver.py`）、一方攻撃（`resolve_match_runtime.py`）、広域個別と広域合算（`resolve_auto_mass_phase.py`）すべてで共通の `THORNS_DAMAGE_CATS` を使う。補助は自傷対象外（D23、作業B4）。
ラウンド終了時の自動減衰は**ない**（スキル使用時消滅に一本化）。

Select/Resolve では、荊棘処理はマッチ結果確定後の `END_MATCH` / `WIN` / `LOSE` の後、スキルダメージ判定用の状態参照より前に行う。したがって、`END_MATCH` / `WIN` / `LOSE` で付与された荊棘重絡は同じマッチの荊棘消滅を肩代わりできるが、`HIT` で付与された荊棘重絡はそのマッチの荊棘消滅には間に合わない。

#### 荊棘重絡（Bu-50）の肩代わり

荊棘が消滅しようとするとき、先に荊棘重絡のスタックを確認する。

1. 荊棘重絡 > 0 → 荊棘重絡を 1 消費し、荊棘はそのまま残る
2. 荊棘重絡 = 0 → 荊棘が消滅する

**攻撃スキルの荊棘による自傷は荊棘重絡の有無に関わらず発生する。防御・回避でも重絡1を消費して荊棘を保持する**（消滅の肩代わりのみ）。

#### 荊棘重絡の付与

荊棘重絡は `states[]` に汎用スタック状態として格納される。  
スキルからは `APPLY_BUFF` タイプで Bu-50 を使って付与する。

`apply_buff()` 内の Bu-50 ハンドラが `states["荊棘重絡"]` へ直接加算するため、  
消費コード（`get_status_value` / `_update_char_stat`）と整合する。

スプレッドシートの `特記処理` への記述例:

```json
{
  "timing": "HIT",
  "type": "APPLY_BUFF",
  "target": "target",
  "buff_id": "Bu-50",
  "lasting": -1,
  "delay": 0,
  "count": 3
}
```

#### 荊棘飛散（CUSTOM_EFFECT）

対象の荊棘・荊棘重絡を全消費し、対象と同陣営（発動側から見た相手陣営）の生存・配置済みキャラ全員に等分ダメージを与える。

```
分配人数 = 対象と同陣営の生存・配置済みキャラクター数
荊棘重絡 > 0: ダメージ = ceil(荊棘 × 荊棘重絡 ÷ 分配人数)
荊棘重絡 = 0（2026-10-21 D29確定、荊棘×1）: ダメージ = ceil(荊棘 ÷ 分配人数)
```

陣営判定は `char.type / team / side / faction` を参照する（`ally` / `enemy` 系）。  
ダメージは `CUSTOM_DAMAGE` 変更タプルとして各キャラに発行される。

---

一方攻撃でもプレビューで実際に下げたダイス面数ぶんの戦慄を消費する。広域個別の一方攻撃と、広域合算の各参加スロットも同じ（D26、作業B1）。

## 6. 威力計算レーン（base/dice/final）

`calculate_skill_preview(...)` は以下を分離して計算します。

- baseレーン: `基礎威力` + `power_bonus(apply_to=base)` + `MODIFY_BASE_POWER`
- diceレーン: `ダイス威力` + `power_bonus(apply_to=dice)`
- finalレーン: `power_bonus(apply_to=final)` + `MODIFY_FINAL_POWER`

結果は `power_breakdown` と `build_power_result_snapshot(...)` で追跡可能です。

出身ボーナスのうち威力に関わるものも、この関数で各レーンへ加えます。宣言パネルの予測とSelect/Resolveの解決は、この関数で出身ボーナスを加えた結果を使います。1対1の計算は予測済みの威力式を受け取り、ロール後にヴァルヴァイレの下限を適用します。計算結果のダイス内訳・最終威力・ログは解決処理へ渡し、解決パネルに反映します。

- ワダツミ（綿津見、出身ID 9）：使用するスキルの属性が「斬撃」なら、baseレーンに+1（卓上ルール本「誉れ高き刃」。2026-10-17、属性「水」で最終威力+1としていた誤りを訂正）。
- ギァン・バルフ（出身ID 8）「反撃の石」：防御でマッチに勝つと、相手の威力を上回った分だけ反撃ダメージを与える。ギァン・バルフがマッチのどちら側（速い側・遅い側）として処理されても同じく反撃する。非攻撃スキルのHP差分を戻す処理でも、この反撃分は保持する（D36、2026-10-21裁定）。
- エムリダの同速判定とフローディアスの相手陣営出身判定は、HPが正・未逃走かつ盤面に配置済みのキャラクターだけを数える。配置は`is_character_deployed`と同じ基準（D37、2026-10-21裁定）。
- アル・カルメイル（Bu-25）の恩恵名は「砂海を流離う行人」。実行時の出身バフと作成ツールの参照データもこの名に統一する（D34、2026-10-21裁定）。
- ヴァルヴァイレ（出身ID 13）：マッチの相手、または自分へ一方攻撃するキャラクターのスキルの最終威力を-1する。この補正で1未満にはしない。補正前が1以下の威力は変えず、引き上げもしない。予測式で-1し、ロール後は補正前が1以下だった分だけを戻す。広域個別と広域合算でも同じ下限を適用する。他のデバフや出身以外の下限は変更しない（D35、2026-10-21裁定）。

---

## 7. Select/Resolve でのタイミング実行

### 7.1 フェーズタイミング

- `RESOLVE_START`: 戦闘開始時（用語図鑑 W-27。選択フェーズを終えて解決フェーズを始めるとき）、コミット済みスロットごと
- `RESOLVE_STEP_END`: `clash/one_sided/mass_*` の各trace確定直後
- `RESOLVE_END`: 解決フェーズ終了時（Resolve完了直前）、コミット済みスロットごと

補足:
- `戦闘突入時`（`BATTLE_START` / `battle_start_effect`）は、通常ルームの戦闘突入の確定時に生存中の全キャラクターに処理する。戦闘中の途中参加と召喚では登場時に処理する。HP・MP・FPを戻すリセットでも処理する。
- `戦闘離脱時` は用語としては「戦闘フェーズからいなくなる時（離脱/死亡を含む）」を指すが、専用の共通timingはまだ標準化していない。
- 死亡時だけを扱いたい場合は `on_death` を使用する。

### 7.2 one-sided 内部順

1. `PRE_MATCH`（攻撃側のみ）
2. `BEFORE_POWER_ROLL`（攻撃側）
3. 威力ロール
4. `END_MATCH`（攻防）
5. `WIN`（攻撃側）
6. `LOSE`（防御側）
7. 荊棘処理（攻撃側）
8. スキルダメージ判定用の状態参照（亀裂など）
9. `UNOPPOSED`
10. `HIT`
11. ダメージ反映
12. `AFTER_DAMAGE_APPLY`（攻防）

`END_MATCH` / `WIN` / `LOSE` で付与された亀裂は 8 の参照に間に合う。`HIT` で付与された亀裂は、このマッチのスキルダメージには乗らない。`HIT` の `CUSTOM_DAMAGE` など効果自体は従来どおり発火するが、状態参照の基準時点は 8 とする。

---

## 8. 再使用チェーン（USE_SKILL_AGAIN）

- Resolve中に `single_queue` へ仮想スロットを動的挿入します。
- スロットIDは `origin_slot__EX1`, `origin_slot__EX2`, ...。
- UI向けラベルは元trace step基準で `n-EX`, `n-EX2`。
- `reuse_cost` 不足時は当該再使用だけ生成せずスキップ。
- 実装上の連鎖ハード上限は20。

---

## 9. 実装整合チェック（主要テスト）

- Select/Resolve回り: `tests/test_select_resolve_smoke.py`
- 速度値/initiative回り: `tests/test_speed_value_select_resolve.py`
- 威力補正フレームワーク: `tests/test_power_modifier_framework.py`
- 権限制御: `tests/test_intent_authorization_routes.py`
- 亀裂制限: `tests/test_fissure.py`

仕様変更時は上記テストの期待値とマニュアル記述を同時更新してください。

---

## 10. 2026-02 統合追補（実装確定）

### 10.1 relation条件
- `check_condition` は `source: relation` を受け付ける。
- 利用可能 `param`:
  - `same_team`
  - `target_is_ally`
  - `target_is_enemy`
- 戻り値は 0/1 数値として比較される。

### 10.2 非ダメージスキル
- `deals_damage: false` 指定時:
  - HP減算をスキップ
  - `on_damage` 連鎖をスキップ
  - `HIT/LOSE` 等の効果評価自体は継続

### 10.3 ダメージ倍率の統合
- 新規API: `compute_damage_multipliers(attacker, defender, context)`
  - `incoming`（被ダメ）
  - `outgoing`（与ダメ）
  - `final = incoming * outgoing`
- 動的バフは `_DaIn/_DaCut` に加えて `_DaOut/_DaOutDown` を扱う。
- 既存 `calculate_damage_multiplier(defender)` は互換関数として `incoming` のみ返す。
- 最終倍率は、1対1のマッチ・一方攻撃・強硬攻撃・広域個別・広域合算のどの解決でも、亀裂と効果の加算を足したダメージに掛ける（広域合算の扱いは B03 §10.2、2026-12-04 ユーザー裁定）。

### 10.4 強硬/牽制（Select/Resolve）
- D39（2026-10-22ユーザー裁定）：強硬スキルでマッチに敗北したら、勝者が強硬スキルでも `hard_attack`（強硬攻撃）を1回差し込む。引き分けでは発動しない。勝者が牽制・回避なら不発。
- ダメージは敗者の強硬スキルの基礎威力。勝者は使える回避で防げ、回避威力が基礎威力以上ならダメージなし。
- 強硬攻撃は基礎威力ベースで解決され、回避差し込み優先順を持つ。
- 牽制勝利時は強硬攻撃の抑止対象となる（不発）。
- 牽制勝利時の半減は duel/wide 両ソルバの最終ダメージへ適用される。
- UI表示ラベルは `ResolveFlowPanel` で `hard_attack -> 強硬攻撃` を使用する。

### 10.5 再付与フラグ管理
- `newly_applied` 系フラグはラウンド進行で統一クリアされる。
- 目的は「付与直後のみ無効化する on_damage 系」処理の持ち越し防止。

### 10.6 `target_scope=same_team`（互換: `ally`）の固定化
- `target_scope` の指定が無いスキルでは、手付けタグ「自己対象」「同陣営指定」から対象を決める。どちらも無ければ敵を対象にする。
- `target_scope=opposing_team`（互換: `enemy`）は、`敵対象`, `相手陣営対象`, `相手陣営指定`, `enemy_target`, `target_enemy` を互換入力として受理する。
- `target_scope=same_team`（互換: `ally`）スキルは Select の redirect に参加しない（発生・被適用ともに無効）。
- 同一陣営どうしで片方以上が `target_scope=same_team`（互換: `ally`）スキルの場合、`clash` を作らず `one_sided` として扱う。
- 同一陣営ペアには再回避差し込み（evade insert）を行わない。

### 10.7 clash の勝敗種別ルール
- `attack vs attack` 勝敗確定時は勝者へ `FP+1`（`source=match_win_fp`）を付与する。
- `defense vs defense` 勝敗確定時も同様に `FP+1` を付与する。
- `attack vs defense` は `defense` 側が勝利した場合に限り、勝者へ `FP+1` を付与する。
- `attack vs evade` は `evade` 側が勝利した場合に限り、勝者へ `FP+1` を付与する。
- `defense vs evade` は `fizzle`（不発）として処理し、スキルは未使用扱い・FPも付与しない。
- `evade vs evade` も `fizzle`（不発）として処理し、スキルは未使用扱い・FPも付与しない。
- 上記不発ではコストを消費せず、`RESOLVE_START` / 使用時 / `PRE_MATCH` / `RESOLVE_END` も発動しないが、行動回数だけは消費する。

---

## 11. 2026-04 追補: 凝魔・蓄力の処理仕様

### 11.1 付与
- `APPLY_BUFF` で `buff_name = 凝魔 / 蓄力` を付与した場合、同名スタックへ加算する。
- `lasting` 未指定時は `-1`（無期限）を既定値として扱う。

### 11.2 消費effect
- `CONSUME_BUFF_COUNT_FOR_GAIN`:
  - `consume_required` を満たす時だけ消費と `gains` を適用。
  - 不足時は不発（消費なし・獲得なし）。
- `CONSUME_BUFF_COUNT_FOR_POWER`:
  - 実消費量 `min(current_count, consume_max)` を算出。
  - 実消費量が `min_consume` 未満なら不発。
  - `value_per_stack` と `apply_to(base/final)` で威力補正を生成。

### 11.3 condition参照
- `check_condition` は `param` に `<バフ名>_count` / `buff_count:<バフ名>` を受理する。
- `check_condition` は `param` に `状態異常スタック合計:<状態名...>` を受理する（省略形は禁止）。

### 11.4 `APPLY_BUFF_PER_N`（凝魔/蓄力のNごと付与）
- `apply_count = floor(source_value / per_N) * value` で付与スタック数を算出する。
- `max_count` があれば `apply_count` に上限をかける。
- 実付与時は通常 `APPLY_BUFF` と同じスタック加算経路へ流し込み、ログは「付与」と「スタック増分」を分離して出力する。

---

## 12. 2026-05 追補: バトル条件 / 繰り返しエフェクト / ランダム単体ターゲット

### 12.1 `condition.source=battle`（ラウンド数条件）

`check_condition` の `source` に `battle` を指定すると、バトルの進行状態（現在ラウンド数）を参照できる。

**対応 `param`**:

| param | 意味 |
|---|---|
| `round` | 現在のラウンド数（整数）|

**解決順序**:
1. `context["round"]`
2. `context["current_round"]`
3. `context["battle_state"]["round"]`
4. 取得不能時は `0` を返す（条件 `false` になりやすい設計）

**JSON 例**:
```json
{
  "condition": {
    "source": "battle",
    "param": "round",
    "operator": "GTE",
    "value": 3
  }
}
```
→ 3ラウンド以降のみ発動。`EQUALS` で「ちょうど N ラウンド目のみ」も可。

**ポイント**:
- `source=battle` はキャラクター状態（self/target）と独立しているため、`source_obj` は空オブジェクト `{}` として渡される。
- condition の `source=battle` は `power_bonus_rules` の `condition` にも使用可能。

---

### 12.2 `effects[].repeat_count`（エフェクト繰り返し）

`effects[]` の各エントリに `repeat_count` を付与すると、そのエフェクトを **N 回分展開**してから処理する。  
実装上は `process_skill_effects()` の冒頭で `_expand_repeated_effects()` がリストを展開し、以降は通常のエフェクトループが処理する。

**フィールド仕様**:

| フィールド | 型 | 既定値 | 説明 |
|---|---|---|---|
| `repeat_count` | 正の整数 | `1` | このエフェクトを何回繰り返すか |

**動作ルール**:
- 1回ごとに通常の `condition` 判定を行う（条件を満たさなければ1回でもスキップ）
- 1回ごとに通常の `target` 解決を行う（`target_select=RANDOM` は毎回再抽選）
- 省略 / `1` の場合は従来と同等の動作

**JSON 例（出血+2 を 3 回）**:
```json
{
  "timing": "HIT",
  "type": "APPLY_STATE",
  "target": "target",
  "state_name": "出血",
  "value": 2,
  "repeat_count": 3
}
```
→ 対象に出血+2 が 3 回適用される（合計 +6 相当）。

**JSON 例（ランダム対象に毎回別の対象で 3 回）**:
```json
{
  "timing": "HIT",
  "type": "APPLY_STATE",
  "target_select": "RANDOM",
  "target_filter": "ENEMY",
  "target_count": 1,
  "state_name": "出血",
  "value": 1,
  "repeat_count": 3
}
```
→ 毎回 ENEMY からランダムに 1 体を選んで出血+1 を 3 回与える（対象は毎回変わりうる）。

---

### 12.3 `target.type=random_single`（ランダム単体ターゲット）

> **注意**: これはスキルのエフェクト内 `target` ではなく、**バトルインテント**（誰を狙うか宣言）レベルの設定です。  
> 主に NPC / PvE 自動バトルで「毎ラウンドランダムな敵を狙わせる」用途に使います。

**インテント形式**:
```json
{
  "target": {
    "type": "random_single",
    "random_target_scope": "enemy"
  }
}
```

**`random_target_scope` の値**:

| 値 | 対象 |
|---|---|
| `enemy`（既定） | 攻撃側と反対チームの生存・配置済みスロット |
| `ally` | 攻撃側と同チームの生存・配置済みスロット（自スロット除く） |
| `any` | チーム問わず生存・配置済みスロット（自スロット除く） |

**動作タイミング**:
- `resolve_random_intents(state, battle_state, intents)` が `_build_resolve_queues()` 直前に呼ばれ、`random_single` を `single_slot` に書き換える。
- 候補が存在しない場合（全滅など）は自動で `type: none`（対象なし）にフォールバック。

**実装ファイル**:
- `events/battle/common_routes.py` — `_default_target()` / `_validate_and_normalize_target()`
- `manager/battle/resolve_queue_helpers.py` — `resolve_random_intents()`
- `manager/battle/resolve_auto_runtime.py` / `resolve_auto_mass_phase.py` — 呼び出し箇所

---

## 13. 2026-06 追補: スキル使用可否基盤（Phase 1）

### 13.1 evaluate_skill_access / list_usable_skill_ids

スキルの使用可否は `manager/battle/skill_access.py` が一元管理する。

| 関数 | 概要 |
|---|---|
| `evaluate_skill_access(actor, skill_id, ...)` | 単スキルの可否・有効コスト・ブロック理由を返す |
| `list_regular_usable_skill_ids(actor, ...)` | 使用可能スキル ID リストを返す（フォールバックなし） |
| `list_usable_skill_ids(actor, allow_fallback=True, ...)` | 候補ゼロ時は `["SYS-STRUGGLE"]` を返す |
| `get_effective_skill_cost(actor, skill_id, ...)` | `skill_constraints` 適用後の最終コストを返す |
| `collect_skill_constraints(actor, battle_state)` | actor バフ・フィールド効果から制約を集約する |

**戻り値の形式（`evaluate_skill_access`）**:
```python
{
    "usable": bool,
    "blocked_reasons": ["封印中（魔法）"],  # 空リストなら通過
    "effective_cost": [{"type": "FP", "value": 4}],
    "matched_rule_ids": ["cc_magic_block"]
}
```

`宝石の加護` タグのスキルは、actor の `used_gem_protect_this_battle` が立っているとき、または `battle_state` の同じ actor の別スロット（`slot_id` 以外）が宝石の加護スキルを確定済みのとき `usable=False` になる（1回の戦闘で1回まで。詳細は B03 §5）。印は使用時（コスト処理時）に `mark_gem_protect_used()` で立てる。

### 13.2 SYS-STRUGGLE フォールバック

- ID: `SYS-STRUGGLE`、名前: `どうにかもがく`
- 定義: `manager/battle/system_skills.py`
- 用途: キャラの全スキルが封印された場合に限り、`list_usable_skill_ids(allow_fallback=True)` が返す
- `evaluate_skill_access` では常に `usable=True`（フォールバックを封印しない）

### 13.3 commit 時の再検証

`battle_intent_commit` イベントハンドラ（`events/battle/common_routes.py`）で
`evaluate_skill_access()` を呼び、`usable=False` なら即エラー返却。
計算済み `effective_cost` を `intent['effective_cost']` に保存し、解決時に `_apply_cost()` が優先使用する。

### 13.4 フロント連携（usable_skill_ids）

`battle_state_updated` ペイロードに `usable_skill_ids: { slot_id: [skill_id, ...] }` を同梱。
BattleStore が `usableSkillIds` として保持し、DeclarePanel のスキルピッカー・ドロップダウンが
リスト外スキルを `is-sealed`（封印表示）でマークする。サーバー側の判定が正本であり、
フロント表示はあくまで UX 補助。

**実装ファイル**:
- `manager/battle/skill_access.py` — コア判定ロジック全体
- `manager/battle/system_skills.py` — SYS-STRUGGLE 定義
- `manager/battle/select_resolve_state.py` — `_build_usable_skill_ids()` でペイロード生成
- `events/battle/common_routes.py` — commit 時再検証
- `static/js/battle/core/BattleStore.js` — `usableSkillIds` ストア管理
- `static/js/battle/components/DeclarePanel.js` — `is-sealed` 表示

### 13.5 実装上の注意点（2026-06-28 検証済み）

**skills_cache.json のキー形式**

本番の `data/cache/skills_cache.json` は Google Sheets 由来の日本語キーを使用する。
`build_skill_reference` は英語キーを優先し、見つからない場合に日本語キーへフォールバックする:

| 参照目的 | 英語キー | 日本語キー（フォールバック） |
|---|---|---|
| カテゴリ判定 | `category` | `分類` |
| 距離判定 | `distance` | `距離` |
| 属性判定 | `attribute` | `属性` |

英語キーのみで実装すると、実スキルデータに対してカテゴリ/距離封印が機能しない。

**`_apply_cost` の消費優先順位**（`manager/battle/resolve_effect_runtime.py`）

1. `skill.get("effective_cost")` が存在する → そのまま消費（commit 時の評価値を正とみなす）
2. なければ `get_effective_skill_cost(actor, skill_id)` を呼ぶ（battle_state なし・actor 制約のみ反映）
3. それも空なら `_extract_skill_cost_entries(skill)` でスキル本来のコストを抽出

**field-effect add_cost の消費保証**

`_apply_cost` の fallback パス（2番目以降）は `battle_state` を渡さないため、
field_effects 由来の add_cost はコスト評価時には反映されない。

対応策: `resolve_auto_single_phase.py` が intent の `effective_cost`（commit 時に格納済み）を
outcome の skill dict に埋め込み、`_apply_cost` が優先パス（1番目）で消費できるようにする。

```python
_skill_for_outcome = dict(skill_data) if isinstance(skill_data, dict) else {}
_intent_effective_cost = intent_a.get('effective_cost') if isinstance(intent_a, dict) else None
if isinstance(_intent_effective_cost, list) and _intent_effective_cost:
    _skill_for_outcome['effective_cost'] = _intent_effective_cost
```

mass フェーズ（`resolve_auto_mass_phase.py`）は `apply_cost: False` 固定のため変更不要。

---

## 亀裂ラウンド管理仕様（統合）

**文書種別**: 実装仕様（implemented）  
**ステータス**: 実装済み  
**対象コード**: `manager/game_logic.py`, `manager/battle/condition_eval.py`, `manager/battle/buff_power.py`, `manager/battle/skill_effect_helpers.py`, `manager/buffs/stack_resources.py`, `manager/battle/common_manager.py`, `manager/battle/core.py`, `plugins/fissure.py`

---

## 1. 仕様要点（亀裂）

本仕様では、亀裂付与の管理を次のルールで統一する。

1. `APPLY_STATE` で `state_name: "亀裂"` かつ `value > 0` の場合:
   - `rounds > 0` が指定されていれば、新方式（時限亀裂バフ管理）で付与
   - `rounds` 未指定なら、旧方式（永続の状態異常加算）で付与
2. `APPLY_STATE_PER_N` で `state_name: "亀裂"` かつ `value > 0` の場合:
   - `rounds > 0` 指定時のみ新方式で付与
   - `rounds` 未指定時は旧方式のまま
3. `APPLY_FISSURE_BUFFED` も引き続き利用可能（新方式に合流）

---

## 2. 新方式のデータ管理（亀裂）

### 2.1 亀裂バフの表現

新方式では `special_buffs` に `buff_id: "Bu-Fissure"` を作成して管理する。  
バフ名は `亀裂_R{rounds}`（例: `亀裂_R4`）を使用する。

代表例:

```json
{
  "name": "亀裂_R4",
  "buff_id": "Bu-Fissure",
  "lasting": 4,
  "count": 3,
  "data": {
    "fissure_count": 3,
    "original_rounds": 4
  }
}
```

### 2.2 スタック規則（亀裂）

1. 同一 `original_rounds` の既存バフがある場合:
   - `count` のみ加算
   - `lasting` は更新しない（延長しない）
2. `original_rounds` が異なる場合:
   - 別バケットとして新規作成

---

## 3. 亀裂付与量上昇バフ（突き崩す等）の確定挙動

`_Crack` / `_CrackOnce` の `state_bonus(stat="亀裂")` は、新方式でも適用される。  
付与量は次で確定する。

`final_amount = base_amount + bonus_amount`

この `final_amount` は、**使用したスキルが指定した `rounds` の亀裂バケットへそのまま加算**する。  
増量分だけ別ラウンドのバケットを作ることはしない。

`_CrackOnce` は、実際に亀裂付与が成立した時のみ消費する。

---

## 4. 終了処理と崩壊処理（亀裂）

### 4.1 ラウンド終了時

`Bu-Fissure` の `lasting` が 0 になったら、対応する `count` 分だけ `亀裂` ステータスを減算してからバフを削除する。

### 4.2 亀裂崩壊時

`亀裂崩壊_DAMAGE` / `FISSURE_COLLAPSE` で亀裂を消費する際は、`亀裂` ステータス減算とあわせて `Bu-Fissure` バケットも整合して削除する。

---

## 5. スキルJSON書き換えガイド（亀裂）

### 5.1 推奨方針

実装済み方針に合わせ、既存 `APPLY_STATE` 形式に `rounds` を追加する移行を推奨する。

- `rounds` あり: 時限亀裂
- `rounds` なし: 永続亀裂（旧仕様互換）

### 5.2 変換ルール

1. `APPLY_STATE` + `state_name: "亀裂"` + `value > 0`:
   - 時限化したい場合は `rounds` を追加
2. `APPLY_STATE_PER_N` + `state_name: "亀裂"` + `value > 0`:
   - 時限化したい場合は `rounds` を追加
3. `value <= 0` の亀裂減算・消費:
   - 既存定義を維持（書き換え不要）
4. 亀裂崩壊系 `CUSTOM_EFFECT`:
   - JSON変更不要（実装側で `Bu-Fissure` 整合クリア）
5. 増量バフを付与するスキル（例: `突き崩す_CrackOnce1`）:
   - 原則変更不要
   - 亀裂を実際に付与するスキル側に `rounds` を設定すること

### 5.3 書き換え例

#### 例A: `APPLY_STATE` を時限化（推奨）

変更前:

```json
{
  "timing": "HIT",
  "type": "APPLY_STATE",
  "target": "target",
  "state_name": "亀裂",
  "value": 1
}
```

変更後:

```json
{
  "timing": "HIT",
  "type": "APPLY_STATE",
  "target": "target",
  "state_name": "亀裂",
  "value": 1,
  "rounds": 3
}
```

#### 例B: `APPLY_STATE_PER_N` を時限化

変更前:

```json
{
  "timing": "HIT",
  "type": "APPLY_STATE_PER_N",
  "source": "self",
  "source_param": "戦慄",
  "per_N": 2,
  "target": "target",
  "state_name": "亀裂",
  "value": 1,
  "max_value": 2
}
```

変更後:

```json
{
  "timing": "HIT",
  "type": "APPLY_STATE_PER_N",
  "source": "self",
  "source_param": "戦慄",
  "per_N": 2,
  "target": "target",
  "state_name": "亀裂",
  "value": 1,
  "max_value": 2,
  "rounds": 3
}
```

#### 例C: 明示的に `APPLY_FISSURE_BUFFED` を使う場合（互換）

```json
{
  "timing": "HIT",
  "type": "APPLY_FISSURE_BUFFED",
  "target": "target",
  "rounds": 3,
  "value": 1
}
```

---

## 6. 実装確認チェック（亀裂）

1. `rounds` 付き `APPLY_STATE` で亀裂が `Bu-Fissure` 管理に入ること
2. `rounds` なし `APPLY_STATE` が旧挙動（永続）を維持すること
3. `_Crack` / `_CrackOnce` 増量分がスキル指定 `rounds` バケットに合算されること
4. ラウンド満了で `count` 分だけ `亀裂` が減算されること
5. 崩壊時に `Bu-Fissure` バケットが整合して消去されること

---

## 2026-07 追補: process_skill_effects の実装構成（effect_handlers 分割）

計画書29（2026-07-07 実装完了・削除済み）により、`manager/game_logic.py` の
`process_skill_effects`（旧・単一関数約1120行）を効果タイプ別ハンドラへ分割した。
**公開API・効果の挙動・ログ文字列・changes_to_apply の形式は分割前と同一**
（全既存テスト無修正で通過。薄い分岐は `tests/test_thin_effect_branches.py` で特性化済み）。

### 構成

```text
manager/battle/effect_handlers/
├── __init__.py        # EFFECT_HANDLERS: dict[effect_type, handler] の統合
├── session.py         # EffectSession（1回の process_skill_effects の共有状態）
├── state_effects.py   # APPLY_STATE / APPLY_STATE_PER_N / MULTIPLY_STATE / APPLY_FISSURE_BUFFED
├── buff_effects.py    # APPLY_BUFF / APPLY_BUFF_PER_N / REMOVE_BUFF
├── stack_resources.py # CONVERT_STACK_RESOURCE_VARIANT / CONSUME_BUFF_COUNT_FOR_GAIN / _FOR_POWER
├── action_effects.py  # GRANT_SKILL / USE_SKILL_AGAIN / SUMMON_CHARACTER
├── custom/            # CUSTOM_EFFECT：EFFECT_REGISTRY・CUSTOM_EFFECT_SCHEMAS と名前別の実装（破裂爆発・亀裂崩壊・出血氾濫ほか）
└── power_effects.py   # DAMAGE_BONUS / MODIFY_ROLL / FORCE_UNOPPOSED / MODIFY_BASE_POWER / MODIFY_FINAL_POWER / DRAIN_HP
```

### 処理の流れ

1. `game_logic.process_skill_effects` が `EffectSession` を生成
   （`total_bonus_damage` / `log_snippets` / `changes_to_apply` / `simulated_chars` /
   状態取得・設定関数の注入を保持）。
2. 前処理（出身ボーナス・ステージ効果・蓄力誘爆・`repeat_count` 展開）と
   対象解決（`target_select=RANDOM` / self / target / ALL_* / NEXT_ALLY）、`condition` 判定は
   従来どおり `game_logic` 側で行う。
3. 効果タイプごとに `EFFECT_HANDLERS[effect_type](effect, target_obj, sim_target, session)` を呼ぶ。
4. `CUSTOM_EFFECT` も同じ形のハンドラ（`effect_handlers/custom/__init__.py` の `handle_custom_effect`）で、
   `EFFECT_REGISTRY` の名前別の実装を写し（sim）に対して実行し、変更を実体へ付け替えて積む
   （2026-12-10 REPO-EFFECT-LAYOUT 段階4。それまでは `game_logic` 側の分岐）。
   付与の記録（`record_grants`）は、移す前と同じく `CUSTOM_EFFECT` では取らない。

### 規約

- ハンドラ署名は `handle_xxx(effect, target_obj, sim_target, session) -> None`。
  結果は `session` に積む（戻り値は使わない）。
- ハンドラモジュールは `game_logic` をトップレベル import しない（循環回避）。
  ラッパ関数が必要な場合は関数内で遅延 import する。
- 新しい効果タイプを追加する場合は、該当グループのモジュールへ関数を追加し、
  そのモジュールの `HANDLERS` 辞書に登録する（`__init__.py` が自動統合する）。
- 分岐挙動の変更点は1件のみ: `APPLY_BUFF` の `'buff_data' in locals()` 参照
  （ループ前イテレーションからの変数リーク経由で別バフのカタログ情報を引き得た潜在バグ）を、
  「その effect 自身の `buff_id` 解決結果のみ使用」に固定した（`buff_effects.py` 参照）。

---

## 2026-07 追補: apply_buff の実装構成（manager/buff_apply.py 分割）

計画書33（2026-07-08 実装完了・削除済み）により、`manager/utils.py` の `apply_buff`
（buff_id別の特殊分岐を持つ単一関数、約370行）を `manager/buff_apply.py` へ分割した。2026-12-10 に `manager/buffs/apply.py` へ移した（REPO-EFFECT-LAYOUT 段階3）。
**公開API・分岐挙動・ログは分割前と同一**（全既存テスト無修正で通過）。

### 構成

- `manager/buffs/apply.py`: `apply_buff` 本体、および `apply_buff` 内でのみ使用される
  ヘルパー3つ（`_resolve_fissure_original_rounds` / `_resolve_fissure_add_amount` /
  `_resolve_stack_count`）を保持する。
- 呼び出し側は `manager.buffs.apply` から直接 import する（2026-12-10 に `manager/utils.py` を分けて消した。REPO-EFFECT-LAYOUT 段階5）。
- 名前の言い換え・ステータスの読み書き・凝魔と蓄力は `manager/labels.py`・`manager/status.py`・`manager/buffs/stack_resources.py` から読む。

### 規約・スコープ外事項

- 出身国ボーナス関連（`compute_origin_skill_modifiers` / `build_origin_hit_changes` 等）は `manager/battle/origin_effects.py` にある。
- 新しいバフ付与の特殊分岐（buff_id別）を追加する場合は `manager/buffs/apply.py` に直接追加する。

---

## 2026-07 追補: 文字列condition・最大HPダメージ・死亡原因

### conditionの型別評価

- `name`はランタイム表示名、`baseName`は連番付与前の基礎名を返す。
- `tag_ids`は`disabled_tag_ids`を除いた有効タグだけを返す。
- `EQUALS`は両辺が数値なら数値一致、それ以外のスカラー値なら文字列完全一致。
- `CONTAINS`は文字列では部分一致、list / tuple / setでは要素の完全一致。
- 数値比較演算子へ非数値を渡した場合はfalse。

### `DEAL_TARGET_MAX_HP_DAMAGE`

`manager/battle/effect_handlers/custom/max_hp_damage.py`に登録された汎用`CUSTOM_EFFECT`。対象の`maxHp`と同値の`CUSTOM_DAMAGE`を生成し、Resolve層で通常ダメージの倍率・軽減・主ダメージ合算を経由せず即時適用する。対象不在、`maxHp`不明、0以下では変更を生成しない。

### 死亡原因コンテキスト

HP更新時に任意の`damage_context`を渡せる。保持項目は`actor`、`skill_data`または`skill_id`、`damage_type`。通常マッチ、一方攻撃、広域攻撃、CUSTOM_DAMAGE、強硬攻撃・効果による追加ダメージ、HPコストから死亡処理へ引き継ぐ。

死亡時効果では死亡キャラクターを`actor`、死亡原因キャラクターを`target`、死亡原因スキルを`target_skill`としてconditionと対象選択に利用できる。発生元不明時は`target`がないため、発生元依存条件は成立しない。

死亡処理は`old_hp > 0`かつ`new_hp <= 0`の遷移でだけ発火する。HP0への追加ダメージでは再発せず、蘇生後に再度正数から0へ遷移した場合は再発する。

### 待機中のダメージ倍率（D27・作業B2）

delay>0のバフは与ダメージ・被ダメージの倍率にもログにも含めない。混乱の1.5倍も同じ。delayが0または未指定の有効バフは従来どおり評価する。

### 強硬攻撃時の戦慄（2026-10-21 C4）

強硬攻撃で防御側の威力を振り直す場合も、プレビューで実際に下げたダイス面数だけ戦慄を消費する。広域合算の威力ロールでは、プレビュー生成だけをフォールバック対象とし、ロール・消費の例外で二度目のダイスを振らない。

## 効果タイプの追加手順（計画60 PR60-1）

新しい効果タイプは、担当モジュールのハンドラと `HANDLERS`、その横の `SCHEMAS`、`tests/test_effect_schemas.py` のテストを揃えて追加する。
`manager/battle/effect_handlers/__init__.py` が `EFFECT_SCHEMAS` へ集約する。`CUSTOM_EFFECT` の実行は `effect_handlers/custom/` のハンドラが行い、名前別の説明は同じパッケージの `CUSTOM_EFFECT_SCHEMAS` に置く。
スキーマは現行コードの入力キー・既定値を記述するメタデータで、戦闘処理や保存前検査には介入しない。
全スキーマの例は strict 正規化と説明文生成を通し、ハンドラとスキーマのキー一致もテストする。


## 効果のコードの置き場所（REPO-EFFECT-LAYOUT）

スキル・バフ・遺物・アイテムの効果のコードは次の場所に置く。2026-12-10 に整理し、`tests/test_effect_layout_guard.py` が形を守る。

| 作りたいもの | 置き場所 |
|---|---|
| 新しい効果の種類（`type`） | `manager/battle/effect_handlers/` のグループのモジュール。`HANDLERS` と `SCHEMAS` に登録する（上の「効果タイプの追加手順」） |
| 名前で呼ぶ特殊効果（`CUSTOM_EFFECT`） | `manager/battle/effect_handlers/custom/`。`EFFECT_REGISTRY` と `CUSTOM_EFFECT_SCHEMAS` に登録する |
| バフの効果 | まず DB の `effect` に書く。DB の書式で書けないときだけコードに書く |
| DB で書けないバフの動き | `manager/buffs/handlers/`（`BUFF_IDS` で自動登録） |
| 付与時の値で強さが決まるバフ | `manager/buffs/value_driven.py` の表 |
| バフの付与・効果の解決・出血 | `manager/buffs/apply.py`・`catalog.py`・`bleed.py` |
| 遺物 | `HBu-` のバフとして DB に作る。遺物専用の効果処理は作らない |
| アイテム | `manager/items/`（効果の種類別の処理は `manager/items/handlers/`） |
| ステータスの読み書き | `manager/status.py`。名前の言い換えは `manager/labels.py` |
| バフによるステータス補正・解除 | `manager/buffs/stats.py` |
| 凝魔・蓄力 | `manager/buffs/stack_resources.py` |
| パッシブのステータス補正・常時バフへの展開 | `manager/passives/effects.py` |
| 出身国・色彩 | `manager/battle/origin_effects.py` |

- `manager/` の一番上に効果・バフのファイルを作らない。`plugins/` のような最上位のフォルダを作り直さない。
- DB の `effect` が空のバフは、バフ別の処理・値の表のどちらかに載せるか、コードが動きを持つバフとして検査の一覧に置き場所を書く（出身国の名札・色彩は `manager/battle/origin_effects.py`、凝魔・蓄力は `manager/buffs/stack_resources.py`）。
- 何でも入れの `utils.py` を作らない。共通の処理も役割の名前が付いたモジュールに置く。`sys.modules.get(...)` で循環を避ける遅延読み込みを足さない。循環するなら置き場所を見直す。
- 使われなくなった定義・転送用の re-export は、その変更の中で消す。

## マッチの純粋な判定と演習場の勝率（計画63 PR63-1）

`manager/battle/match_rules.py` はスキル2つと威力2つから分岐・勝敗・素のダメージを返す。`duel_solver` はこの判定で従来のHP更新・ログ・効果処理へ分岐し、順序も同値の扱いも変えない。防御の差分、牽制の半減の規則も共有する。マッチ不可の相互一方攻撃は威力の勝ち負けを定義せず引き分けに数え、両者のダメージを記録する。

`manager/drill/` はcalculate_skill_previewの式を符号付きダイスと整数に分解し、整数の組合せ数を畳み込んで正確な分布を作る。乱数は使わない。畏怖の衣のロール後補正、亀裂、現在の倍率、倍率後の牽制半減を戦闘と同じ順序で適用する。入力・マスターデータ・ルームを変更せず、効果やコストの支払いは実行しない。対象スキル/状態に除外した発動や追加処理があれば、理由付きの印を付ける。

勝率は勝ち＋引き分け÷2。80%以上＝非常に有利、60%以上80%未満＝有利、40%より大きく60%未満＝拮抗、20%より大きく40%以下＝不利、20%以下＝非常に不利。分布の内部は整数で数え、5段階の境界も有理数で比較し、JSONの確率だけ浮動小数で返す。入力の2人を出身の他者/同速度判定の文脈に含め、ルームの他者を必要とする部分には除外の印を付ける。負の面を含む式は現行roll_diceの算式の解釈まで合わせる。

詳細な洗い出し（2026-11-18、`duel_solver.execute_duel_match`・`resolve_match_runtime`・`runtime_actions`・`power_preview`・`damage_multiplier` を照合）は次のとおり。入力は今のキャラのスナップショットで、状態を進めず最初の1回のマッチだけを計算する。

| 処理・正本 | 扱い | 理由 |
|---|---|---|
| 条件付きpower_bonus、補正、現在のバフの基礎/最終威力・ダイス面補正、出身の補正（power_preview） | 含む | calculate_skill_previewが確定する式を使う。戦慄の面の減少も含む。負の面の式は現行roll_diceがdを除いて算式にする挙動も保つ |
| 畏怖の衣（origin_power） | 含む | ロール後の下限補正を同じ関数で適用する。全体を一律に0や1へ切り上げない |
| 防御差分、守備の回避、同値、マッチ不可の相互一方攻撃、一方攻撃、牽制の半減（duel_solver） | 含む | 勝敗・素のダメージの純粋関数を戦闘と共有する。強硬自体も通常の比較に入り、追撃だけを除く |
| 亀裂、現在の受/与ダメージ倍率（damage_multiplier） | 含む | 分岐に応じ、現在の値を加えて倍率を掛け整数化し、その後に牽制を半減する。相互一方攻撃の途中のHP等の変化に応じた倍率の再判定は除外として印を付ける |
| PRE_MATCH/BEFORE_MATCH/IMMEDIATE、WIN/LOSE/HIT/UNOPPOSED/END_MATCHなどのeffects | 除く・印を付ける | 状態・威力・補正・ダイス面の変更、追加ダメージ、回復、再使用、召喚、スキル付与、予約効果は実行しない。タイミングと効果タイプを理由に残す |
| 強硬の追撃 _resolve_hard_attack_followup | 除く・印を付ける | 負けた後、別の基礎威力と回避の再ロールで再解決される。最初の勝敗を上書きしない |
| 的中時のバフのon_hit_damage_calculation、被ダメージ時のon_damage_state/on_damage_reaction | 除く・印を付ける | 発動・消費・反応の順序で変わる。通常の威力/倍率補正までを取り込む |
| 出身8の「反撃の石」、荊棘の自傷、出血などの消費・反応、特殊パッシブ/輝化の発動 | 除く・印を付ける | 防御勝利後の追加攻撃やHP・状態の変化は素のダメージではない。常時の補正・倍率は含む。フローディアス・エムリダの他者/同速度判定は入力の2人で計算し、他のキャラを含まない印を付ける。グラン・リテラル・ブランの的中後の色彩付与も除く |
| スキルのコストの支払い、プレビューに渡らない相手スキル条件、行動順・ラウンド・他のキャラ/タイムラインを参照する条件 | 除く・該当時は印を付ける | 1対1の入力だけではルームの進行を再現しない |
| 対象の無作為選択、速度ロール・ラティウムのラウンド開始の乱数、敵AIの選択 | 除く | 1対1・宣言済みスキルの外の処理。過去の速度ロール等を理由に常に印は付けない |

印は `has_excluded_effects`・「見込みに含まない効果あり」・`excluded_effects`（理由の一覧）で返す。確率は通常の勝敗だけ。被ダメージは全結果の分布と、使う側が勝った場合/相手が勝った場合の条件付き分布を分けて返す。勝っても素のダメージが0なら0の結果を残す。

抽出の前後の duel_solver は、カテゴリ・守備・マッチ不可・牽制・強硬・free_cost、負の威力、一方攻撃の有無の3,200組で HP・状態・バフ・ログが一致した。2026-11-18 の手元の測定では、ダイスが最多の組の一つ（E-14同士、255組）が約1.4ms、負荷用の16d16同士（58,081組）が143ms。受け付ける組は65,536組まで。

## バフのタイミングつき効果（計画35 PR35-12）

- スキル条件の `skill`／`actor_skill` は使用者の、`target_skill` は相手のスキルを参照する。`param` に `属性`／`attribute`、`分類`／`category` を指定し、`EQUALS` で比較できる。値が無ければ不成立。
- バフの `effect.effects` はスキルと同形の配列。持ち主の使用で `PRE_MATCH`・`HIT`・`WIN`・`LOSE`・`UNOPPOSED`・`END_MATCH` のスキル効果を評価した後、同じ対象・スキル文脈でバフの効果を評価する。
- `START_ROUND`・`END_ROUND`・`BATTLE_START` は生存・配置中の持ち主に1回ずつ評価する。対象の省略は持ち主。遅延中のバフは動かない。従来の戦闘突入・被弾・死亡の効果も使用できる。
- `RESOLVE_START`（戦闘開始時）は宣言確定後、スキルの戦闘開始時の効果を処理してから最初の行動に進むまでに、生存・配置中の持ち主ごとに評価する。対象を省略すると持ち主。確定宣言から本人や出撃中の味方全員の属性を判定できる。
- `ON_DAMAGE`（被弾時）は、他のキャラのスキルで持ち主に正のダメージが入るたびに評価する。対象を省略すると被弾した持ち主。直接の相手は攻撃したキャラ。
- `once_per_party` を使うと、そのタイミングのパーティ一括処理で、同じ陣営の同じバフの同じ行は、誰かが発動に成功したら1回で打ち切る。全体対象の効果はその1回で該当者全員に届く。
- `once_per_round` を使うと、持ち主・バフ・効果行ごとに、1ラウンドにつき成功した発動は1回までになる。この制限だけを付けた行は、複数の対象候補がいても最初に発動した1人に適用する。
- `HIT_CONFIRMED`（的中確定時）は、持ち主の防御・回避の役割ではないスキルが相手に的中し、本体ダメージと被弾時の処理が済んだ後、生存している対象ごとに1回評価する。スキルの効果は持たず、バフの行だけを動かす。直接の対象は的中した相手。条件では `source: "hit_target_before"` で、その行動の使用時より前の相手の状態を読める。呼ぶ場所と記録は [B03 §8.6](B03_SelectResolve_Spec.md#86-的中確定とマッチの敗北の記録計画35-pr35-26)。
- 条件 `{"source": "battle", "param": "other_ally_losses_this_round"}` は、このラウンドにマッチで負けた、持ち主と同じ陣営の本人と召喚を除くキャラの人数。
- バフの effect の `match_loss_damage_reduction: {"value": 5, "condition": {...}}` は、持ち主がマッチに負けたときの本体ダメージを、倍率・牽制の半減の後に `value` 減らす（0未満にしない）。条件の `skill` は敗者自身のスキル。
- `ON_KILL` は持ち主から敵へのダメージで HP が正から0以下になったとき、死亡時の処理に続けて動く。直接の対象は倒れたキャラ。ほかの対象を選んだ効果でも、倒れたキャラを `source: "trigger_target"` で条件に使える。新しい連鎖は32回まで。ログ・解決表示では発動したバフ名を使う。効果の文が無いログは「[バフ名] マッチ勝利時」のように日本語のタイミング名を添える（英字のタイミング名は出さない）。

JSON の書き方は [C01 のバフの誘発効果](C01_JSON_Definition_Master.md#バフの誘発効果計画35-pr35-12) を参照。
