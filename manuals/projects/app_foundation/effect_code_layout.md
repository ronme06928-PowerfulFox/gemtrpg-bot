# 効果のコードの整理計画（REPO-EFFECT-LAYOUT）

作成日: 2026-12-10
課題: [REPO-EFFECT-LAYOUT](backlog.md)（[REPO-LAYOUT](backlog.md) のうち、スキル・バフ・遺物の効果のコードを扱う部分）

## 目的

スキル・バフ・パッシブ・遺物・アイテムの効果について、「この効果の動きはどこに書いてあるか」を1〜2か所を見れば分かる構成にする。

- バフの効果の定義を、DB のカタログとバフ別の処理の2か所に絞る。
- 効果のコードの置き場所を `manager/battle/`（効果の種類ごとの処理）と `manager/buffs/`（バフ）にまとめる。
- 使われていない定義と空のフォルダを消す。
- 整理した形を今後も保つため、置き場所の決まりを AGENTS.md に書き、検査のテストで守らせる。

後方互換は持たない（[AGENTS.md](../../../AGENTS.md)）。消したコードは Git の履歴に残る。フォルダの移動で実行速度が上がるとは扱わない（[README](README.md) の原則2）。

## 現状（2026-12-10 調査）

### 効果の流れ

効果は JSON の規則（`timing`・`target`・`type`）として DB に入っている。コードは次の順に処理する。

| 役割 | 場所 | 評価 |
|---|---|---|
| 規則の書式（タイミング・対象の一覧） | `manager/json_rule_v2.py` | 整っている |
| 処理の入口 | `manager/game_logic.py` の `process_skill_effects` | 整っている |
| 効果の種類ごとの処理 | `manager/battle/effect_handlers/`（5ファイル・約1800行。計画29で分割） | 整っている |
| 名前で呼ぶ特殊効果（`CUSTOM_EFFECT`） | `plugins/__init__.py` の `EFFECT_REGISTRY` と `plugins/*.py`。呼び出しは `game_logic.execute_custom_effect` | 置き場所が別 |
| バフ別の特殊な処理 | `plugins/buffs/`（`BUFF_IDS` で自動登録。11件） | 置き場所が別 |
| アイテム | `plugins/items/` と `manager/items/` | 2か所に分かれている |
| 遺物 | `manager/hollow/relic_buffs.py`（`HBu-` のバフとして付ける） | 整っている。遺物専用の効果処理はない |
| 輝化スキル | `manager/radiance/applier.py` | 整っている |

### 散らかっている点

1. **バフの効果の定義が3か所にある。** 本番のバフ53件のうち38件は、DB の `effect` が空である。
   - DB のカタログ（正本）：`effect` に中身があるのは15件。
   - `plugins/buffs/`：11件（Bu-00〜09・11・12）。
   - `manager/buff_catalog.py`：
     - `STATIC_BUFFS`（背水の陣・凝魔・蓄力）
     - `DYNAMIC_PATTERNS`（`名前_Atk5` などの命名規則）
     - `VALUE_DRIVEN_BUFF_IDS`（Bu-32〜47 を `if` を16個連ねて作る）
   - 出身国のバフ（Bu-10・13〜28）は `manager/utils.py` の `ORIGIN_BONUS_BUFFS` が名札として付ける。動きは `utils.py` の出身国の関数（`compute_origin_skill_modifiers` ほか）に書いてある。
2. **使われていない定義が残っている。**
   - `DYNAMIC_PATTERNS`：[C01](../../implemented/C01_JSON_Definition_Master.md) の Phase3 で「動的命名バフは運用終了」と決めた。手元のキャッシュの7種類にも、この命名のバフ名は無い。
   - `STATIC_BUFFS`：背水の陣は DB に無い。凝魔・蓄力の `stack_resource`・`resource_type` を読むコードは無い。凝魔・蓄力は `utils.py` の `STACK_RESOURCE_*` で扱っている。
   - `manager/buffs/`：`__pycache__` だけが残る空のフォルダ（Git 管理外）。
3. **効果の周辺のファイルが `manager/` の一番上に平たく並んでいる。** `buff_catalog.py`・`buff_apply.py`・`bleed_logic.py`・`field_effects.py`・`skill_effects.py` は、同じ役割の `manager/battle/` のファイルと置き場所の基準が揃っていない。`skill_effects.py` は `duel_solver.py` だけ、`field_effects.py` は `battle/speed.py` と `game_logic.py` だけが使う。
4. **`manager/utils.py`（1108行）に役割の違う処理が同居している。** ステータスの読み書き、凝魔・蓄力（スタック資源）、バフ・パッシブのステータス補正、出身国の効果、Flask のデコレーター `session_required`、コマンドの置き換えが入っている。38ファイルから import されている。
5. **循環 import の回避策が散らばっている。** `sys.modules.get('manager.utils')` で遅延して読む関数が7ファイルにある（`game_logic.py` に11か所）。4 を解くと減らせる見込み。

## 目指す形

```text
manager/
├── battle/
│   ├── effect_handlers/     # 効果の種類ごとの処理（CUSTOM_EFFECT も含める）
│   │   └── custom/          # 名前で呼ぶ特殊効果（旧 plugins/*.py）
│   ├── origin_effects.py    # 出身国の効果（旧 utils.py の出身国の部分）
│   ├── skill_effects.py     # 旧 manager/skill_effects.py
│   └── field_effects.py     # 旧 manager/field_effects.py
├── buffs/
│   ├── catalog.py           # 効果の解決（旧 buff_catalog.py。DB と値で決まるバフ表だけ）
│   ├── value_driven.py      # Bu-32〜47 の表
│   ├── apply.py             # 付与（旧 buff_apply.py）
│   ├── stack_resources.py   # 凝魔・蓄力（旧 utils.py の部分）
│   ├── bleed.py             # 出血（旧 bleed_logic.py）
│   └── handlers/            # バフ別の特殊な処理（旧 plugins/buffs/）
└── items/                   # アイテム（旧 plugins/items/ を含める）
```

`plugins/` は無くす。バフの効果の定義を探すときは、DB と `manager/buffs/`（バフ別の処理は `handlers/`、値で決まるバフは `value_driven.py`）の2か所だけを見ればよい状態を目指す。

## 段階

各段階は単独で検証・出荷できる。段階1・2は挙動を変える整理、段階3〜5は置き場所を変えるだけで挙動は変えない。パスの変更と挙動の変更を同じ段階に混ぜない（[README](README.md) の原則6）。

### 段階1：使われていない定義を消す

- `manager/buff_catalog.py` の `DYNAMIC_PATTERNS` と `STATIC_BUFFS` を消す。`get_buff_effect` を「`HBu-` は遺物、ほかは DB」の2通りにする。
- `manager/catalog/skills.py` の未登録バフの警告から `STATIC_BUFFS`・`DYNAMIC_PATTERNS` の除外を外す。
- 画面側も消す：`static/js/buff_data.js` の `DYNAMIC_PATTERNS` と、`static/js/modals.js` のバフ名の `_` 以降を削る処理（E02 の「動的バフ名処理」）。DB のバフ名に `_` を含むものは無い。
- 旧命名を `buff_id` に置き換える移行スクリプト `scripts/migrate_skill_json_rule_v2.py` とそのテストを消す（Phase3 で移行済み。後方互換は持たない）。
- テストの直し：旧命名のバフ名で効果を確かめているテスト（`test_power_modifier_framework.py`・`test_dynamic_stat_mods.py`・`test_fissure_round_management.py`・`legacy/test_bleed_repro.py`）を、`Bu-32` などの `buff_id` と `data.value` に書き換える。`test_json_rule_v2_phase1.py` の `Power_Atk5` は、`buff_name` だけの指定を拒む例なので残す。
- 画面側の `BUFF_DATA.STATIC_DATA`（混乱・行動不能など、DB にあるバフの説明文を上書きする固定の文）は表示の文が変わるので、この段階では扱わない（段階2で判断する）。
- 空のフォルダ `manager/buffs/` を消す（段階3で同じ名前のパッケージを作る）。
- 着手前に、手元のキャッシュ（`data/cache/` の7種類）に旧命名のバフ名と背水の陣が無いことを確かめた（2026-12-10、0件）。
- 資料：[C01](../../implemented/C01_JSON_Definition_Master.md) の「運用終了」の記述を「コードからも削除済み」にそろえ、[E02](../../implemented/E02_UI_Component_Specs.md) の「動的バフ名処理」を消す。

### 段階2：値で決まるバフ（Bu-32〜47）を表にする

- `_build_effect_from_value_driven_buff_id` の16個の `if` を、`buff_id → 効果を作る関数` の表1つにする。挙動・ログは変えない。
- 置き場所は段階3の `manager/buffs/value_driven.py` を先に作ってそこへ置く。
- 置き場所はコードの表とする（2026-12-10 ユーザーが案Aを選択）。DB の `effect` は空のままにする。
- `VALUE_DRIVEN_BUFF_IDS`・値の読み取り・効果の組み立てを `value_driven.py` に移し、`buff_catalog.py` と遺物（`hollow/relic_buffs.py`）はそこから読む。対象のバフID の集合は表のキーから作り、二重に持たない。

### 段階3：バフのコードを `manager/buffs/` にまとめる

- 移動するもの：
  - `buff_catalog.py` → `manager/buffs/catalog.py`
  - `buff_apply.py` → `manager/buffs/apply.py`
  - `bleed_logic.py` → `manager/buffs/bleed.py`
  - `plugins/buffs/` → `manager/buffs/handlers/`
- 呼び出し側の import を直接書き換える。転送用の re-export は残さない。`BuffRegistry.auto_discover` は自分のパッケージ名（`__package__`）から読み込み先を作り、パスを直書きしない。
- `app.py`・`manager/sim/hollow_runner.py` の `buff_registry.auto_discover()` のパスを直す。

### 段階4：特殊効果・アイテムを `manager/` に入れ、`plugins/` を無くす

- `plugins/*.py`（破裂爆発・亀裂崩壊・出血氾濫・戦慄殺到・荊棘飛散・単純効果・最大HPダメージ）と `CUSTOM_EFFECT_SCHEMAS` を `manager/battle/effect_handlers/custom/` へ移す。
- `game_logic.execute_custom_effect` と `CUSTOM_EFFECT` の分岐を `effect_handlers` のハンドラにする。sim から実体への付け替えはハンドラの中で行う。付与の記録（`record_grants`）は移す前と同じく `CUSTOM_EFFECT` では取らない（演出の記録を変えない）。蓄力誘爆の破裂爆発は `custom` の `run_custom_effect` を呼ぶ。
- `plugins/items/` を `manager/items/handlers/` へ移す（バフの `handlers/` と同じ形）。
- `manager/skill_effects.py`・`manager/field_effects.py` を `manager/battle/` へ移す。

### 段階5：`manager/utils.py` を役割ごとに分けて消す

2026-12-10 ユーザーが「全部分ける」を選択。`utils.py` は残さない。分ける先は、依存の向きが上から下への一方通行になる順に並べる（下のものは上を import しない）。

| 移す先 | 中身 |
|---|---|
| `manager/labels.py` | 名前の言い換え（`STATUS_NAME_ALIASES`・`BUFF_NAME_ALIASES`・`SPEED_STAT_NAME`、`normalize_status_name`・`normalize_buff_name`・`normalize_character_labels`）。何も import しない |
| `manager/buffs/stack_resources.py` | 凝魔・蓄力の定数と関数、バフ行の個数の読み取り、スタックによるステータス補正 |
| `manager/passives/effects.py` | パッシブのステータス補正（`get_passive_stat_mod`）と常時バフへの展開（`apply_passive_effect_buffs`） |
| `manager/buffs/stats.py` | バフの解除・名前での有無・フラグ消し・バフによるステータス補正（`get_buff_stat_mod`・`_details`） |
| `manager/status.py` | ステータスの読み書き（`get_status_value`・`set_status_value`）と `_safe_int` |
| `manager/battle/origin_effects.py` | 出身国・色彩の定数と関数、同じ速さの判定。`origin_power.py`（ヴァルウェイルの最終威力の補正）は呼び出し元が別なので分けたまま |
| `manager/battle/skill_rules.py` | `is_attack_skill`・`is_evade_skill`（スキルの分類の読み取りと同じ場所） |
| `manager/auth.py` | `session_required` |
| `manager/dice_roller.py` | `resolve_placeholders` |

- `apply_buff` の re-export と `apply_dice_power_bonus_to_command` の中継は消し、呼び出し側が `manager.buffs.apply`・`manager.battle.dice_command` を直接読む。
- `sys.modules.get('manager.utils')` の遅延読み込み8か所と、`getattr(_utils_mod, ..., 既定の関数)` の借り方を、移した先の普通の import に置き換える。取り違えたときの代わりの処理（`game_logic._stable_get_status_value` の補い方など）は挙動を変えないため残す。
- 遅延読み込みは途中の状態では無言で代わりの処理に落ちるので、分割と遅延読み込みの置き換えは1つのコミットで行う。

### 段階6：今後の決まりを書き、検査で守らせる

整理した形が、その後の実装（Codex を含む）で崩れないようにする。資料に書くだけでは守られにくいので、機械で確かめられるものはテストにする。段階4の後に行い、段階5を行った場合は utils の項目を足す。

**決まり（AGENTS.md に1節足し、置き場所の表は B01 に置く）**

| 作りたいもの | 置き場所 |
|---|---|
| 新しい効果の種類（`type`） | `manager/battle/effect_handlers/` のグループのモジュールに書き、`HANDLERS` と `SCHEMAS` に登録する |
| 名前で呼ぶ特殊効果（`CUSTOM_EFFECT`） | `manager/battle/effect_handlers/custom/` |
| バフの効果 | まず DB の `effect` に書く。DB の書式で書けないときだけコードに書く |
| DB で書けないバフの動き | `manager/buffs/handlers/`（`BUFF_IDS` で登録） |
| 付けるときの値で強さが決まるバフ | `manager/buffs/value_driven.py` の表 |
| 遺物 | `HBu-` のバフとして DB に作る。遺物専用の効果処理は作らない |
| アイテム | `manager/items/` |

- `manager/` の一番上に効果・バフのファイルを作らない。
- `plugins/` のような最上位のフォルダを作り直さない。
- 新しく `sys.modules.get('manager.utils')` の遅延読み込みを足さない。循環するなら置き場所を見直す。
- 使われなくなった定義・転送用の re-export は、その変更の中で消す。

**検査（`tests/test_effect_layout_guard.py`）**

- `plugins/` が無いこと。`manager/` の一番上に名前に `buff`・`effect`・`bleed` を含むファイルが無いこと。
- DB のキャッシュの全バフが、次のどれかに当たること。どこにも当たらないバフは、効果の出所が分からないので失敗にする。
  - DB の `effect` に中身がある
  - `handlers/` に登録されている
  - `value_driven.py` の表にある
  - 出身国の名札・表示用として一覧に挙げてある
- `handlers/` と `value_driven.py` の両方に同じバフID がないこと（定義の二重を防ぐ）。
- 遅延読み込み `sys.modules.get('manager.utils')` の数が、今の数を上限にして増えないこと（段階5で減らしたら上限も下げる）。段階5の後は `manager/utils.py` が無いことと、遅延読み込みが0であることを確かめる。

## 判断事項

1. **Bu-32〜47 の効果をどこに置くか。** → 2026-12-10 ユーザーが案Aを選択。
   - 案A（推奨）：コードの表 `manager/buffs/value_driven.py` に置く。データの移行が要らず、管理画面の見え方も今と同じ。
   - 案B：DB の `effect` に「値は `data.value`」と書ける書式を足し、コードの表を無くす。DB が唯一の正本になる。ただし書式の追加・管理画面・本番データの書き換えが要る。
2. **段階5を行うか。**（未決定） 段階4までの結果を見てから決める。

## 資料の直し

段階ごとに、パスを書いている資料を同時に直す。

- [B01](../../implemented/B01_Skill_Logic_Core.md)：「process_skill_effects の実装構成」「apply_buff の実装構成」の節。`CUSTOM_EFFECT` を `game_logic` に残すという記述を含む。
- [B02](../../implemented/B02_Skill_Logic_Extensions.md)：`manager/utils.py` を挙げている箇所。
- [C01](../../implemented/C01_JSON_Definition_Master.md)：動的命名バフ（段階1）。
- [C02](../../implemented/C02_Retaliation_Passive_Sheet_Examples.md)：`utils.py::apply_passive_effect_buffs`（段階5）。
- [F02](../../implemented/F02_Battle_Balance_Designer_Skill_Manual.md)：`manager/utils.py` のパス（段階5）。
- [module_size_policy.md](../../module_size_policy.md)：分割の記録（段階5）。

## 検証

- 段階ごとに `pytest -q`（タイムアウト300秒以上）を全件で通す。段階3〜5は、既存のテストを import の書き換え以外で直さずに通ることを、挙動を変えていない証拠にする。
- `tests/test_python_module_size_guard.py`（1ファイル1500行以内）を通す。
- `python scripts/check_text_encoding.py`・`python scripts/check_mojibake_markers.py` を通す。
- 段階3・4は、写しの DB（`python app.py --db _local/agent_db/gemtrpg.db`）でアプリを起動する。ルームで次の3点が今と同じに動くことを確かめる。
  - バフ別の処理を持つバフ（挑発・混乱など）
  - `CUSTOM_EFFECT`（破裂爆発）
  - アイテムの使用
- `grep` で旧パス（`plugins.`・`manager.buff_catalog`・`manager.buff_apply`・`manager.bleed_logic`）が残っていないことを確かめる。

## 段階1の結果（2026-12-10）

- サーバー：`buff_catalog.py` の `STATIC_BUFFS`・`DYNAMIC_PATTERNS` を消し、`get_buff_effect` を「`HBu-` は遺物、ほかは DB」の2通りにした。`catalog/skills.py` の未登録バフの警告は、旧命名のバフ名にも出るようになった。
- 画面：`buff_data.js` の `DYNAMIC_PATTERNS` と、`modals.js` のバフ名の `_` 以降を削る処理を消した。`npm run build` 済み。
- 移行スクリプト `scripts/migrate_skill_json_rule_v2.py` とそのテスト、空のフォルダ `manager/buffs/` を消した。
- テスト：`tests/test_buff_effect_source.py` を足し、旧命名を使う4本を `buff_id` と `data.value` の形に書き換えた。全件 2561 passed / 45 skipped。文字コード・文字化けの検査も成功。
- 資料：C01・E02・棚卸しの記述を直した。

## 段階2の結果（2026-12-10）

- `manager/buffs/value_driven.py` を作り、Bu-32〜47 を「バフID → 効果を作る関数」の表1つにした。対象のID の集合と値の読み取りも同じファイルに置き、`buff_catalog.py` と `hollow/relic_buffs.py` はそこから読む。
- 移す前の関数と、Bu-28〜49・値 −150〜150 の出力と値の読み取りがすべて一致することを確かめた。`tests/test_value_driven_buffs_table.py` を足した。全件 2580 passed / 45 skipped。
- 資料：C01 の「`Bu-32`〜`Bu-47` はサーバ実装で固定解釈」を表の置き場所の説明に直し、残っていた「静的定義と動的命名バフの処理は変更しない」を消した。

## 段階3の結果（2026-12-10）

- `git mv` で移した：`buff_catalog.py` → `manager/buffs/catalog.py`、`buff_apply.py` → `manager/buffs/apply.py`、`bleed_logic.py` → `manager/buffs/bleed.py`、`plugins/buffs/` → `manager/buffs/handlers/`。
- import を 54 ファイルで書き換えた。re-export は残していない。`plugins/burst.py`・`fissure.py` の相対 import も直した。`BuffRegistry.auto_discover` は `__package__` から読み込み先を作る。
- 全件 2580 passed / 45 skipped。テストは import の書き換え以外で直していない。写しの DB でアプリを起動し、バフの処理14件の自動登録・バフ一覧の配信・エラーなしを確かめた。ルームでのバフの操作は試していない。
- 資料：B01・C01・計画00・13・45・46・棚卸しのパスを直した。`manuals/planned/35_Hollow_Content_Design.md` はユーザーの未コミットの編集中なので触れていない（`plugins/buffs/` の記述が残る）。

## 段階4の結果（2026-12-10）

- `plugins/*.py` を `manager/battle/effect_handlers/custom/` へ、`plugins/items/` を `manager/items/handlers/` へ、`skill_effects.py`・`field_effects.py` を `manager/battle/` へ `git mv` で移し、`plugins/` を無くした。
- `CUSTOM_EFFECT` を `custom.handle_custom_effect` のハンドラにし、`game_logic` の `_effect_registry`・`execute_custom_effect`・専用の分岐を消した。付与の記録は移す前と同じく取らない。蓄力誘爆は `custom.run_custom_effect` を呼ぶ。
- `tests/test_custom_effect_handler.py` を足した。既存のテストは import の書き換えと、差し替え先を `custom.run_custom_effect` にした1件だけを直した。全件 2583 passed / 45 skipped。写しの DB でアプリが起動し、エラーが無いことを確かめた。
- 資料：B01・B02・D01・README・計画46・棚卸しのパスを直した。

## 段階6の結果（2026-12-10）

- AGENTS.md に「効果のコードの置き場所」の節を足し、置き場所の表は B01 の「効果のコードの置き場所」に置いた。
- `tests/test_effect_layout_guard.py` を足した（5件）。DB の `effect` が空でコードが動きを持つバフ（出身国の名札・色彩・凝魔・蓄力・表示用2件・荊棘重絡）は、置き場所を書いた一覧で扱う。遅延読み込みの上限は今の8か所。
- 遅延読み込みの上限は段階5で0にした（下の結果を参照）。

## 段階5の結果（2026-12-10）

- `manager/utils.py`（1108行）を `manager/labels.py`・`manager/status.py`・`manager/buffs/stats.py`・`manager/buffs/stack_resources.py`・`manager/passives/effects.py`・`manager/battle/origin_effects.py` に分け、`is_attack_skill`・`is_evade_skill` を `skill_rules.py`、`session_required` を `auth.py`、`resolve_placeholders` を `dice_roller.py` へ移して、`utils.py` を消した。re-export は残していない。
- `sys.modules.get('manager.utils')` の遅延読み込み8か所と `getattr(_utils_mod, ...)` の借り方を普通の import にした。`game_logic` の中継だけの関数（`apply_buff` など8つ）を消した。`get_status_value`・`set_status_value` の補い方は挙動を変えないため残した。`buffs/apply.py` の関数内 import も先頭へ移した。
- 検査は `manager/utils.py` が無いことと、`manager/` に `sys.modules.get(` が無いことを確かめる形に変えた。
- テストは import 先の書き換え（出身国・スキル分類の3件を含む）だけを直した。全件 2589 passed / 45 skipped。写しの DB でアプリが起動し、バフの処理14件の登録とエラーなしを確かめた。ルームでの戦闘は試していない。

## 進め方

段階1 → 2 → 3 → 4 → 6 → 5 の順で行い、すべて終えた。実装と commit / push は、ユーザーの指示があるときに行う。
