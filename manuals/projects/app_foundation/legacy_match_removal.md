# 旧来のマッチ方式の撤去計画（REPO-LEGACY-MATCH）

作成日: 2026-12-04
課題: [REPO-LEGACY-MATCH](backlog.md)（旧 `UI-LEGACY-MATCH` を画面・サーバー・テスト・資料へ広げた）

## 目的

戦闘は「宣言（select）→解決（resolve）」方式だけで動く。旧来の手番制のマッチ（手番キャラが攻撃先を選び、1対1マッチの窓・広域マッチの窓で宣言して実行する方式）の画面・受け口・計算・テスト・資料を消し、今の方式で通る経路だけを残す。

退避先は作らない。消したコードは Git の履歴に残る。後方互換は持たない（[AGENTS.md](../../../AGENTS.md)）。

## 今の方式で旧来の経路に入らない根拠（2026-12-04 調査）

- ラウンド開始は必ず宣言に入る。手番キャラ `turn_char_id` を非 null にするのは、旧来の `request_next_turn` から呼ぶ `proceed_next_turn`（`runtime_actions.py`）と、1対1の解決中の一時設定（`resolve_match_runtime.py`、終わると戻す）だけ。旧来のマッチを実行しないと旧来のマッチの窓を開けない作りで、ふだんのプレイでは入らない。
- 盤面のクリックからの旧来のマッチは、フェーズが `select`・`resolve_mass`・`resolve_single` の間は止まる（`visual_map.js` の「legacy turn-match flow blocked」）。ホロウはサーバー側でも止める。
- 例外：行動枠が1つも無いラウンドでは、サーバーが旧来の広域宣言の窓 `open_wide_declaration_modal` を送る（`common_manager.py` の `_process_round_start_impl` 末尾）。盤面の広域ボタンの描画（`visual_map.js` の `createMapToken`）はフェーズを見ていない。どちらも撤去で消える。

## 残すもの（今の方式が使う）

| 部品 | 使い手 |
|---|---|
| `duel_solver.execute_duel_match` | 1対1のぶつかり合いの計算。`resolve_match_runtime.py` が `__select_resolve_delegate__` を立てて呼ぶ |
| `duel_solver._consume_duel_skill_cost` | `resolve_match_runtime.py`・`resolve_auto_mass_phase.py` |
| `duel_solver.handle_skill_declaration` と `request_skill_declaration`・`skill_declaration_result` | 宣言パネルの予測（`DeclarePanel.js`、接頭辞 `declare_panel_`・`declare_compare_`）と即時発動（`action_dock.js`、接頭辞 `immediate_`）。受け側 `visual_socket.js` の `immediate_`・`gem_` の分岐も残す |
| `window.canControlCharacter`（`visual_globals.js` に移設） | `DeclarePanel.js` が呼ぶ |
| `match_rules.py`（`is_unmatchable_skill`・`scale_damage` ほか） | 今の解決と演習場 |
| `battle_ai.ai_suggest_skill`、`state['ai_target_arrows']` | PvE の宣言（`pve_intent_planner.py`） |
| `timeline` | 行動順の表示（`Timeline.js`）、`NEXT_ALLY` の対象 |
| `legacy_globals.js` の `formatSkillDetailHTML` ほか、`battle/utils` | 宣言パネルなど |
| `.panel-header`（`visual_battle.css`） | 宣言パネル・ホロウ・`modals.js` |

## 消すもの

### 段階1：旧来の入口と広域マッチ（独立して消せる）

**画面**

- ファイルごと：`static/js/wide_match_synced.js`、`static/js/visual/visual_wide.js`、`static/js/battle/components/MatchPanel.js`、`MatchPanelState.js`、`static/css/modules/visual_duel.css`。`scripts/build_frontend.mjs` の `CLASSIC_SCRIPTS`、`battle/index.js` の import、`styles.css` の `@import` から外す。CSS 変数 `--ui-match-panel`・`--ui-match-wide-badge`（`common_ui.css`）も消す。
- `static/4_visual_battle.html` の `#match-panel` 一式（1対1の `.duel-container` と広域の `#wide-match-container`）。
- `visual_panel.js`：`canControlCharacter` を移したうえでファイルごと消す（中身は旧来の窓・宣言・実行・`request_ai_suggest_skill` の送信）。
- 一部：`visual_map.js`（手番の強調と広域ボタン、トークンを押したときの旧来のマッチ処理、`generateStatusIconsHTML`）、`visual_controls.js`（`enter/exitAttackTargetingMode`）、`visual_globals.js`（`matchActionInitiated`・`attackTargetingState`）、`action_dock.js`（`updateDefenderUIForOneSidedAttack`）、`visual_main.js`（MatchPanel の初期化）、`SocketClient.js`（`startMatch`）。
- `visual_socket.js`：手番キャラの変化検知、`renderMatchPanelFromState`、`open/close_wide_declaration_modal`、`match_modal_opened`・`match_error`・`match_modal_closed`、`skill_declaration_result` の `visual_*`・`visual_wide_*` の分岐、`ai_skill_suggested`、広域マッチの受信の登録。
- CSS：`visual_battle.css` の `.match-panel`・`.panel-toggle-btn`・`.panel-reload-btn`・`.panel-content`・`.match-panel .duel-container`、`room_theme.css` の `#match-panel`・`#wide-match-container`。

**サーバー**

- ファイルごと：`manager/battle/wide_solver.py`、`events/battle/wide_routes.py`、`events/socket_wide_calculate.py`（`calculate_wide_skill`）。
- `events/battle/duel_routes.py`：`request_match`・`declare_skill`（`request_skill_declaration` は残す）。
- `events/battle/common_routes.py`：`open_match_modal`・`close_match_modal`・`sync_match_data`・`request_force_end_match`・`request_next_turn`・`request_wide_modal_confirm`・`request_ai_suggest_skill`。
- `common_manager.py`：`process_wide_declarations`・`process_wide_modal_confirm`、ラウンド開始の `open_wide_declaration_modal` の送信、`pending_wide_ids`、`isWideUser` の付け外し（`combat_session.py` も）。`battle_ai.ai_select_targets`（呼び元は `process_wide_declarations` だけ）。
- `manager/sim/battle_runner.py`：`wide_solver` の差し替えを外す。

**テスト**

- ファイルごと：`test_match_integraton.py`、`test_legacy_confusion_multiplier.py`、`test_unmatchable_logic.py`（マッチ不可の判定は `test_battle_match_odds`・`test_drill_match` が確かめる）。
- 一部：`test_valwaire_power_floor.py` の `test_legacy_wide_match_uses_same_valwaire_lower_bound`、`test_retaliation_routing.py` の `test_wide_match_passes_attacker_to_on_damage`、`test_socket_room_auth.py` の `next_turn` の2件と補助の差し替え、`test_hollow_progress_authority.py` の `request_next_turn` の確認、`test_origin_bonuses.py` の対象パスから `wide_solver.py` を外す。`test_combat_session_frontend.py` のコメントの課題IDを直す。

**消す前に今の方式へ足すテスト**（消すとルールの確認が減るもの）

- 広域（個別・合算）でのヴァルヴァイレの下限：今は旧来の広域のテストにしかない。`resolve_auto_mass_phase` の経路で確かめる。
- 被ダメージ反応に攻撃者を渡すこと：今の方式のテストは一方攻撃だけ。1対1（delegate）と広域で確かめる。

### 段階2：`duel_solver.execute_duel_match` を今の方式専用にする

段階1の後は、`execute_duel_match` を呼ぶのは今の解決だけになる。旧来のためだけの分岐を消す。

- `__select_resolve_delegate__` が無いときだけ通る分岐（コストの消費、`execute_pre_match_effects`、出身の補正の加算など）と、旗そのもの。
- `active_match` の `match_id`・`executed` の二重実行の防止、末尾の `proceed_next_turn`・`match_modal_closed`。
- 混乱の行動不能の分岐（`S-Confusion`）。今の方式では混乱のキャラは宣言から外れ、解決中に混乱したら未解決の枠を飛ばす（[B03](../../implemented/B03_SelectResolve_Spec.md)）。演習場（`drill/match.py`）の `MatchRules` の行動不能は別物なので残す。
- `runtime_actions.execute_pre_match_effects`：呼び元が無くなれば消す。
- テスト：`test_valwaire_power_floor.py` の `test_legacy_match_uses_declared_preview_once_and_keeps_floor`、`test_retaliation_routing.py` の `test_duel_match_passes_attacker_to_on_damage`（どちらも旗なしで呼ぶ）を、今の方式の経路のテストに置き換える。
- 入力の形（`commandA` の文字列からのスキルIDの読み取りなど）を今の解決の呼び方に合わせて減らすかは、段階2の作業で判断する。名前を変える（例：1対1の計算）のもこの段階で決める。

### 段階3：旧来の手番の項目（調べてから決める）

- 今の解決（`resolve_auto_single_phase.py`）は、処理後に `proceed_next_turn` を呼び、旧来の手番の項目（`turn_char_id`・`turn_entry_id`・`has_acted`）を合わせている。
- `turn_char_id` は `Timeline.js`・`visual_ui.js`・`BattleStore.js`・`BoardPresentationCoordinator.js`、`active_match` は `visual_combat_session.js`（戦闘終了時の確認）・`BattleStore.js` が読む。
- 段階1・2の後に、これらが今の表示で意味を持つかを調べ、不要なら項目と合わせ処理を消す。`timeline` 自体は残す。

## 段階外の扱い

- PR35-21 のレビューで見つけた「旧来の広域マッチでバフの使用時の行が動かない」件は、段階1で `wide_solver.py` ごと消えるので直さない。
- 同じレビューの「広域合算などへのダメージ倍率の適用」は今の方式の仕様の判断で、この計画では扱わない。
- 調査で見つけた旧来側の不具合（`closeDuelModal` が未定義、AI Suggest ボタンの置き場が HTML に無い、`visual_wide_*` を送る箇所が無い）は、段階1で消えるので直さない。

## 資料の直し

段階ごとに、消した経路の説明を資料から外す。

- 節ごと消す：B01「旧マッチの混乱」、E01「6.2 広域マッチモーダル」、E01「意図的に残したもの」の `declare_skill` の項。
- 書き換える：B01「5.5 荊棘・荊棘重絡」「6. 威力計算レーン」、B02「2.6 実装適用ポイント」、B03「4. RoundStart」「5.0」、D01「3.2 スキル提案ロジック」「4.1 矢印描画」、E01「2. モジュール構造」「3. グローバル状態」、E02「ルームの枠と盤面の周り（UI-2b）」、F01 Part 4 §5、A02「2.4」。
- `manuals/planned/` の記録（46 など）は履歴として残す。

## 検証

各段階で次を通す。

- `pytest -q`（全件）、フロントエンド変更時の `npm run build`、文字コード・文字化けの検査。
- 消した名前の残りがないこと（`rg` で、`wide_solver`、`execute_wide_match`、`openDuelModal`、`openSyncedWideMatchModal`、`match-panel`、`request_match`、`request_next_turn` などが資料の履歴以外に無い）。
- 写しの DB で起動した実画面で、宣言から解決まで（通常・PvE・広域・ホロウ・即時発動・宣言パネルの予測）が通り、コンソールにエラーが出ない。行動枠が無いラウンドで旧来の窓が出ない。

## 段階1の結果（2026-12-04）

- 旧来のマッチ画面・Socket受け口・広域マッチの計算を撤去し、操作権限の判定を `visual_globals.js` へ移した。
- 撤去前に、広域個別・合算のヴァルヴァイレの威力下限と、1対1・広域個別の被ダメージ反応が攻撃者を受け取ることを10ケースで確認した。
- 攻撃対象専用の枠しかないラウンドで、配信時に速度のない枠を行動順へ入れようとして例外が出た。既存のスロット生成で作った行動順をそのまま配信し、回帰テストを追加した。
- 全件テストは2400件成功・45件スキップ。フロントエンドビルドと文字コード・文字化け検査に成功した。
- 検証用DBの Chrome で、通常・PvE・広域個別・ホロウの宣言から解決まで、即時発動、宣言パネルの予測を確認した。行動枠がないラウンドで旧来の窓は表示されず、確認中のコンソールエラーは0件。検証用DBは削除した。
- 削除対象名は稼働するデスクトップのソース・テスト・生成物から除去した。配信を停止している `static/mobile/` には旧イベント名が残る。

## 段階2の結果（2026-12-04）

- `execute_duel_match` は参加キャラ・スキル・予測を直接受け取る。旧マッチの分岐と仮の手番を撤去し、コストと使用時効果は解決側が処理する。
- ダイスと最終威力は計算結果として返す。結果タイミングのダメージ加算は引数で渡す。ログは計算中のルームに限って捕捉し、解決のトレースへ引き継ぐ。関数や Socket の差し替えは不要になった。
- `NEXT_ALLY` は、実際の行動順にあるキャラIDを読み取るよう修正した。1対1で次の味方が選ばれることを回帰テストに追加した。

## 進め方

- 実装は Codex に段階ごとに依頼し、段階ごとに1コミットにする。Claude は依頼文と検証を担当する。
- 段階1の前に「消す前に今の方式へ足すテスト」を先に入れる（TDD）。
