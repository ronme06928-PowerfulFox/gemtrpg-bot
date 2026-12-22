# 複数ダイスに関する現行システムへの影響調査

[検討メモに戻る](multi_dice_match.md)　｜　第1回〜第3回引き継ぎに対する静的調査

対象は現行ソース、仕様書、既存テストの記述、手元のSQLiteの一時的な写し。以下の変更候補は未実装。アプリ起動、保存や再接続の実機確認、テスト実行、本番DB照会は行っていない。パスはリポジトリのルートからの相対指定。

## 第3回の追加調査　能力補正・特殊タグ・再使用・広域

ソースと[B03 §8〜10](../../implemented/B03_SelectResolve_Spec.md)との照合に限る。能力補正を最終打に加える前提の記述が下の節にあれば、この表を優先する。

| 論点 | 現行 | 新案で変わること |
|---|---|---|
| 能力補正 | 一度のロールで威力に合算し、倍率・軽減・回避判定にも含まれる | 比較では加算し、攻撃時は連撃後の独立した追加ダメージ。回避の判定では双方とも含めない。威力の内訳から能力補正を分けて運ぶ必要がある |
| 強硬 | スキル単位。敗北時に基礎威力の `hard_attack` を1回差し込み、勝者は回避を使える | ダイス単位。面数0で復帰し、累積出目・能力補正・各打の効果を伴う。`_resolve_hard_attack_followup` の単発前提を置き換える |
| 牽制 | マッチ勝利で強硬攻撃を抑止。強硬でない相手には半減 | 衝突で消えた時点（同値を含む）で復帰を阻止し、マッチ勝利は不要。半減は与ダメージ増減の−50%として加算する |
| スキル再使用 | 仮想スロットを差し込む。`consume_cost`・`reuse_cost` で追加の支払いを設定できる | コスト再消費なしに統一するため、両設定の廃止と使用中のスキルの確認が必要。連鎖の上限は維持 |
| ダイス再使用・回数制限 | 該当する共通処理は未確認 | 打ごとの再使用上限と、効果ごとの「スキルごとにN回」の記録を新設する |
| 亀裂 | 本体ダメージに合算し、倍率の対象にもなる。マッチ終了時などに付いた分も同じダメージに入る | 各打の的中ごとの独立した追加ダメージ。倍率と固定軽減を受けない。バリアと効果の処理順も合わせて分ける |
| 荊棘 | マッチや一方攻撃の結果処理で1回 | 衝突と各打のたび。`_apply_thorns_after_match_result` と `duel_solver.py` の呼び出し単位が変わる |
| 広域合算 | 参加者の威力を合計し、差分を配る専用処理 | 広域個別と同じ経路で衝突1回。集団合算の専用処理は不要になる |
| 淵遺物 | 大楯・剣は広域合算の敗北も対象 | 広域合算もマッチなので維持。酒瓶は各打（参照する亀裂もマッチ前の値から各打の的中時点の値へ）、マイセルはスキルごとに1回となるため、[計画35](../../planned/35_Hollow_Content_Design.md)の設計表も採用時に直す |

## 第2回の追加調査　守備・的中・計算順

下の§1〜6は第1回の調査記録。当時の未決項目のうち、通常同値、回避成功の条件、0点の的中、倍率の順序は[第2回の暫定仕様](multi_dice_match.md)で更新した。第2回はソースと[B03 §8〜9](../../implemented/B03_SelectResolve_Spec.md)の照合に限り、登録データは再調査していない。

| 論点 | 現行の根拠と挙動 | 新案で変わること |
|---|---|---|
| 通常の同値と防御 | `manager/battle/match_rules.py:MatchRules.resolve` は攻撃と守備の同値を守備勝ちとし、`_power_damage` は防御敗北時に威力差を取る | 攻撃対防御の同値は双方末尾消滅。防御は最終衝突の消滅前の値からMを除いたバリアを一度得る。差分とバリアの二重軽減を避け、同値時のFP・反撃の石・敗北記録を再評価する |
| 待機と再回避 | `manager/battle/evade_slot_selector.py:select_evade_insert_slot` は再回避状態と技IDを参照し、対象指定済み、回避枠、解決済み枠を探索。`cancelled_without_use` は除外する。強硬追撃用の選択は別関数 | 不成立確定後の未使用守備と、既に成功した回避の残存列は別に管理が必要。単なる未使用枠を自動で取り出さない。試作承認時に再回避を優先すると決定。宣言予測の `room_odds.py` にも影響 |
| 回避の勝敗 | `match_rules.py` は一組の威力で回避を判定。`duel_solver.py:execute_duel_match` は対決の結果に応じて終了・勝敗処理を行う | 各打のP対回避に変更。通常開始・終了を通さず、判定ごとの衝突勝敗と敵技ごとのマッチ勝敗を分ける。途中の回避成功をマッチ勝利に数えない。試作では通常と同じ報酬・敗北記録を敵技単位で扱う |
| 倍率・固定値 | `manager/battle/damage_multiplier.py:compute_damage_multipliers` は同じ側でも各倍率を乗算。`match_rules.py:scale_damage` や一方攻撃に倍率の `or 1.0` がある | 同じ側の増減を加算し、側ごとに下限0。倍率0を等倍に戻さない。Aは倍率前、Rは倍率後に各打で適用し最後だけ切り捨て。既存の倍率値と新しい増減率の単位を区別 |
| 的中・追加 | `resolve_match_runtime.py:_resolve_one_sided_by_existing_logic` はHITをHP反映前に処理。亀裂・一部の効果分を本体と合算して倍率を適用し、HPを直接更新する経路がある | 通常分を吸収・HP反映してから的中時効果。独立追加は通常倍率とRを通さず別に吸収。0点でも的中するが実HP減少とは別。現行の `process_skill_hit` の正値条件だけで的中を決められない |
| バリアの寿命 | `manager/` のPythonで今回のバリアに相当する共通処理は確認できなかった。`common_manager.py:process_full_round_end` と `runtime_actions.py:process_simple_round_end` は別の入口 | 通常・固定・追加・状態異常ごとのHP反映と吸収、終了時効果の後の消滅、途中保存と復帰、画面の残量・破壊表示を照合する。全HP更新経路の網羅確認は未実施 |
| 既存シミュレーター | `manager/sim/battle_runner.py` は `battle_core` と `common_manager` を読み、`_patched_headless_runtime` で本体を動かす。演習場も現行の単発判定を共有する | [試作計画](simulator_plan.md)は本体から独立。現行値を新仕様の正解にせず、手計算と小規模な確率例で照合する |

## 1. 0面を残したまま扱えるか

| 経路と根拠 | 現行で確認したこと | 影響と確認条件 |
|---|---|---|
| 管理画面 `static/js/master_data/skill.js` の `diceControl`・`diceValue` | 個数・面数とも入力下限1。振らない指定は `+0`。物理・魔法の補正項を省略する判定もある | 作成時の0面許可は未決。固定項0、1d0、残存0個を区別する。能力補正を省略する既存技と新方針の関係を確認 |
| マスター `models.py` の `CatalogEntry.payload`、`manager/catalog/skills.py` の `inspect_skill`・`to_memory` | JSONの基礎威力・ダイス威力・チャットパレット・特記処理を扱う。定型の式と照合する。実戦の `power_preview.py` はパレットのダイス部を優先する | 解決中の残数と原本を分離。手入力の1d0の申請・再編集・配信全経路は未確認。古い固定値、負のダイス、D-02など補正項を含む式を文字列のダイス総数だけで数えない |
| `manager/dice_roller.py` の `resolve_placeholders`・`roll_dice` | 補正値0は `Nd0`。数字の面数0は乱数なしで個数分の0を生成し、`dice_terms` の `num/faces/rolls/sum` を保持する。負の補正を0に丸める保証は置換部にない | 個数はロールの正値数や合計から復元しない。負値は式にする前の下限処理が必要。`manager/sim/battle_runner.py` の `_rolls_for_mode` も0の配列を返すが、連撃の残存判定はない |
| `manager/battle/power_preview.py` の `calculate_skill_preview`、`dice_command.py` の `apply_dice_power_bonus_to_command` | 基礎の加算式に一律の下限0がない。面数補正は最初のダイス項だけを置換し下限1。範囲計算は最小＝個数、最大＝個数×面数 | 例として式 `2d0` の項は最小2・最大0になる。技と補正を識別し、0面は両端0、面数が異なる残存列も予測と実戦で一致させる。出身固有の下限は別裁定 |
| `manager/catalog/power.py` の `_range`、`manager/drill/distribution.py` の `dice_distribution` | 0面項を飛ばし数値寄与を0にする。管理画面の相場警告 `manager/skill_catalog_warnings.py` の `_dice_avg` は面数から単一の平均を求める | 合計の分布だけでは0固定の位置・手数を保持できない。管理画面、宣言、試算、相場警告に同じ入力を与えて比較する |

**調査上の結論**　現行は一回分の合計で判定し、正の出目の数から残存数を算出する処理は調査対象内に見当たらない。個別の0を保持できるのはロール段階。後段に「残存して0固定」と「消滅」を表す共通の情報がない。

## 2. 補正・戦慄・勝敗

- **ステータス**　`manager/status.py:get_status_value` は通常の補正でキャラの `params[].label/value` を優先し、なければ `states[].name/value` を参照して `manager/buffs/stats.py:get_buff_stat_mod` を加える。物理補正・魔法補正の参照と、`power_preview.py` の表示用の `initial_data` との差分を分ける。共通・個別の面数補正の二重加算に注意。高い方を選ぶ `manager/battle/system_skills.py` の特殊技も確認対象。
- **最終威力**　`manager/battle/buff_power.py:calculate_buff_power_bonus_parts` は `base/dice/final` を分け、プレビューの固定値に最終威力を含める。`manager/battle/effect_handlers/power_effects.py:handle_modify_final_power`、同階層の `stack_resources.py`、一時値 `_final_power_bonus`、出身補正も対象。`manager/buffs/value_driven.py` はBu-32〜35を付与値からfinalに、Bu-36〜39を物理・魔法の増減に組み立てる。DBの文字検索だけでは足りない。管理画面 `static/js/master_data/skill_inputs.js` も3種類を列挙している。能力補正の面数とマッチ固定値のどちらが元の意図に合うか、付与時の値・端数、出身固有の処理を個別に評価する。
- **戦慄**　`calculate_skill_preview` は最初のダイス項の面数を一律に減らす。標準上限3、下限1、結果は単一の `senritsu_dice_reduction`。`manager/battle/duel_solver.py:execute_duel_match` はロール前に消費し、`resolve_match_runtime.py` の一方攻撃・強硬・スロット計算は `_consume_fear_dice_reduction` を呼ぶ。新案は各位置の減少量を記録し、消えた位置も含めて終了時に一度消費。解決中の解除・再付与、新規分の保護、現行の `senritsu_max` 指定を要裁定。[ルール本第6章](../../../typst_manual/全体マニュアル/06_状態異常と特殊効果.typ)の2d6の例も採用時に更新対象。
- **決着**　`execute_duel_match` は双方を一度ロールし、`manager/battle/match_rules.py:decide_match` と `MatchRules.resolve` は一組の合計から勝者・打撃・素ダメージを返す。途中の比較に決着処理を流すとFP、勝敗効果、`manager/battle/match_losses.py:record_match_loss`、強硬追撃が重複し得る。敗北記録はラウンド別の `match_losses` に敗者と技を残し、`reduce_match_loss_damage` も敗者の技を使う。比較回数と確定敗北数を分ける。
- **別経路**　`resolve_match_runtime.py` の `_resolve_one_sided_by_existing_logic`、`_resolve_hard_attack_followup`、`resolve_auto_single_phase.py` の再回避、`resolve_auto_mass_phase.py:run_mass_phase` の個別と合算を別々に確認する。合算は `_roll_power_for_slot` の値を使い差分を配る。広域の対象別残数・補正回数、守備同値、防御差分、牽制半減、マッチ不可、再使用、召喚の扱いは通常攻撃の式からは決まらない。

## 3. 的中と被弾

`manager/json_rule_v2.py:_normalize_effect_rows` と `manager/game_logic.py:process_skill_effects` はタイミングを扱う。後者はスキルの行に加え、対象のタイミングのバフとHIT固有処理も実行する。`manager/` と `static/js/` で `hit_index` の既存処理は確認できなかった。単純にHIT全体を打数分繰り返すと、指定なし効果、バフ、組み込み処理まで繰り返す危険がある。

- 元の第N打、決着時に残った最後の打、実行できた打を区別する。番号なしを初撃だけにする旧案は未決。管理画面の効果編集・文章生成・再読込と、ダイス数を減らした場合の範囲検査も対象。
- `manager/battle/timed_buffs.py:confirm_hit` は生存対象の `HIT_CONFIRMED` に行動前の `hit_target_before` を渡す。`process_skill_hit` はダメージ0以下を除外する。現行でも的中と正の被害は同義ではない。`AFTER_DAMAGE_APPLY` の参照値を各打か合計か決める。
- 受け入れ例は①②で破裂を付け③で起爆、③が0面でも残存、③が消滅して起爆なし、初撃撃破で後続中止、全0、軽減後0。各例でHP・亀裂・被弾・反撃・撃破・効果ログの回数を照合する。現行の順序は[B01](../../implemented/B01_Skill_Logic_Core.md)と[B03 §8](../../implemented/B03_SelectResolve_Spec.md)を参照。

## 4. 登録データと淵遺物

手元のDBはファイルコピーのみ行い、写しを読み取り専用で確認後に削除した。調査時点の `catalog_entries` はスキル138件・バフ53件。廃止されていない行のJSONを文字列検索した結果は下表のとおり。説明文も含むため変更件数の確定値ではない。

| 検索対象 | 該当 |
|---|---|
| スキルの「物理補正」または「魔法補正」／値 `"HIT"` | 126件／88件 |
| スキルの「最終威力」／値 `"final"` | B-01、B-02、E-33、Mb-13、Pb-14／後ろ3件 |
| バフの「最終威力」／値 `"final"` | Bu-19、Bu-24、Bu-28、Bu-51、Bu-52／後ろ2件 |
| 「戦慄」 | E-10、E-11、Mp-06、Mp-07、Mp-10、Bu-03 |

**登録と機能の区別**　写しの `catalog_entries` と `catalog_drafts` では `kind=relic` と `hollow_buff` がいずれも0件。両遺物の手元での登録は確認できず、本番の登録・ID・実際の設定値は未確認。7種のJSONキャッシュにも遺物の正本はない。`manager/hollow/runtime.py:prepare_rewards` が公開行を読み、`manager/hollow/relic_buffs.py:sync_expedition_buffs` が対象とバフを結び付ける。[計画35の設計表](../../planned/35_Hollow_Content_Design.md)とテストで以下の仕組みを確認した。

| 遺物 | 想定と根拠 | 再検討点 |
|---|---|---|
| 浮島の欠片 | フィールドの味方。属性使用で補正＋1から0〜4の間を増減。`manager/buffs/handlers/attribute_usage.py:inspect_usage_rules` が `ATTRIBUTE_USAGE` に `apply_to=final` を要求。`power_bonus`・`record`、`tests/test_attribute_usage_power.py` | 最終威力廃止で検証規則と参照先も影響。能力面数への換算量を決める。通常スロットの使用履歴は比較や各打で増やさず、途中参加・召喚も確認 |
| へし折られた剣 | 編成4番目、亀裂付与技のダイス威力＋2。他の非召喚メンバーの敗北で次ラウンド停止。`match_losses.py:other_ally_losses_this_round`、`tests/test_hollow_t1_effects.py`、`tests/test_skill_effect_tags.py` | 全面＋2は三連全打なら出目の累積だけで平均＋6（正の面数、戦慄なし）。量と停止条件を再評価。比較負けで誤停止させず、広域合算の確定敗北も確認 |

## 5. 宣言予測・同期・演出

| 現行の経路 | 差分と検証点 |
|---|---|
| `manager/drill/match.py:calculate_match` は合計威力の分布から勝敗を計算。純粋な勝敗確率と、勝ち＋引き分けの半分を表す `win_rate` は別。`manager/drill/room_odds.py:calculate_room_odds` は実際にマッチする候補について `advantage/win_rate/has_excluded_effects` のみ返す | `events/battle/match_odds_routes.py` → `static/js/battle/components/MatchOdds.js`・`DeclarePanel.js` に各打到達率は現状届かない。純勝率・有利表示・残存率・途中撃破込みの実行率のどれを表示するか区別する。累積火力は同じ合計でも出目の順に依存。全0・同値と候補多数時の応答時間も検証 |
| `build_power_result_snapshot` は `dice_terms` を種類別に集計。`resolve_auto_single_phase.py` から `resolve_trace_runtime.py:_append_trace` に `rolls` と結果を渡し、`battle_resolve_trace_appended` で配信。段の終了処理も呼ぶ | 1比較を1段として追加すると終了効果が重複し得る。1対決の中に各比較、両者の位置別面数・出目・消滅位置、決着、補正先、各打のHP差分・発動効果を順に残す案。0値の真偽で存在判定しない |
| `select_resolve_state.py:build_select_resolve_state_payload` は `resolve.trace` を複製。`room_manager.py:save_specific_room_state` は遅延保存。ログには `_build_trace_popup_payload` や `resolve_legacy_log_adapter.py:to_legacy_duel_log_input` による整形がある | 追記と再接続時の全体配信、保存後の復元、チャット詳細を別々に照合する。JSONで0を保持できても新しい位置情報が全経路で残るかは未確認 |
| `static/js/battle/components/ResolveFlowPanel.js`、`resolve_stage.js`、`resolve_stage_timing.js`、`resolve_flow_fx.js` は段の威力・ダメージ・結果を表示。宝石の数値表示は `value ?? '—'` で0を表示できる | 現状の合計表示では0固定と消滅を識別できない。位置を固定し「0固定」「消滅」を文字でも区別。入場1回で比較→末尾消滅→決着→各打を再生できるか、3対3最大5比較・途中撃破・再接続で確認。計画72・73の試作は本番の根拠に含めない |

## 6. 次に参照する既存検査

- 威力と消費は `tests/test_power_modifier_framework.py`、`test_d26_fear_consumption.py`、`test_hard_followup_fear.py`、`test_catalog_power.py`。
- 勝敗と効果は `tests/test_hit_confirmed_and_losses.py`、`test_clash_winner_fp_gain.py`、`test_fissure.py`。
- 予測と表示は `tests/test_drill_match.py`、`test_battle_match_odds.py`、`test_battle_match_odds_frontend.py`、`test_resolve_stage_frontend.py`。

これらは現行の回帰確認先。新案を検証済みという意味ではない。PvEの行動選択（`manager/battle/pve_intent_planner.py`）、コスト・敵HP・行動数・戦闘時間の調整は12種の比較後に扱う。
