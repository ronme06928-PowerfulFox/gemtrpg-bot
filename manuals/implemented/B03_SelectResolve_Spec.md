<!-- 旧: 09_SelectResolve_Spec.md を B 系列へ移管 (2026-05-09) -->
# 09 Select/Resolve 確定仕様書 v1.2

**最終更新日**: 2026-12-23
**文書バージョン**: v2.0
**対象実装**: `events/battle/common_routes.py` / `manager/battle/common_manager.py` / `manager/battle/core.py`
**版注記**: v2.0 で、解決を複数ダイスの衝突と連撃に切り替えた（計画74）。ルールを決めた理由は[戦闘ルールの検討メモ](../projects/battle_rules/multi_dice_match.md)を参照

## 1. 目的・スコープ
戦闘の1ラウンドは `RoundStart -> Select -> Resolve` の順に処理する。

- RoundStart: スロット生成、initiative 決定、timeline 確定
- Select: 全員が全スロットを選択し commit
- Resolve: Mass を最優先し、その後 Single を解決

対象はバトル進行ロジック、選択制約、引き寄せ、解決判定、イベント入出力である。

## 2. 用語（slot, initiative, intent, commit, redirect, no_redirect, mass_individual, mass_summation, one-sided, clash, resolve trace）
- `slot`: 1ラウンド中の1回行動単位。キャラクターの行動回数ぶん生成される。
- `initiative`: スロット単位の行動優先値。RoundStart でロールしてラウンド中固定。
- `intent`: スロットに対する選択内容（`skill_id` と `target`）。
- `commit`: intent を確定する操作。Resolve 進行条件に使用。
- `redirect`: 単体指定時に initiative 差で対象を強制変更する自動処理（引き寄せ）。
- `no_redirect`: 引き寄せ不可/被引き寄せ不可タグ。
- `mass_individual`: 広域-個別。敵全員へ個別に解決する mass。
- `mass_summation`: 広域-合算。敵ごとに解決し、衝突を1回だけ行う mass。
- `one-sided`: 相互指定が成立しない一方的解決（一方攻撃）。
- `clash`: 相互指定が成立した対決解決（マッチ）。
- 衝突: マッチの中の1回の比較。解決記録の `clash` の出来事に当たる。
- 打: 攻撃の技の、ダイス1個ぶんの攻撃。左から①②③と数える。
- 連撃: 1回の使用で、残ったダイスの数だけ続けて打つこと。
- `exchange`: 1段の中の衝突・打・ダメージを、起きた順に並べた解決記録（§11.1）。
- `resolve trace`: Resolve 中の各判定結果を逐次記録するログ列。

PR4の記録追加仕様（2026-10-29）：

- `applied.fired_effects`: 処理順の効果 `{kind: 'effect', term_id, name, actor_id, target_id, results: [{name, delta}]}` と付与 `{kind: 'grant', actor_id, target_id, name, status, delta}`（計画52 PR7）。効果名は用語図鑑の `display_name`。HPはresultsへ入れない。対応表にない効果・名称欠損・不発は省略する。
- 付与は効果ループの変更列から、出血・破裂・亀裂・戦慄・荊棘・荊棘重絡・凝魔・蓄力の正の増分だけを記録する。名前のある効果の中の付与はその `results` に残し、付与行を重ねない。付与後すぐ消費しても付与行を残す。`status` は元の状態のアイコンキー、`name` はその時点の表示名。凝魔の `blood_plasma` はBu-48、蓄力の `burst_guidance` / `explosion_guidance` / `induce_burst` / `induced_burst` はBu-49のバフ図鑑の表示名を使う。
- 普通の `APPLY_BUFF` で混乱が新規付与されたときはW-10（用語図鑑の名称・空のresults）を処理順に記録する。戦慄殺到による混乱はW-07のresultsに残す。状態差分から混乱を補わない。
- ループの外の付与も同じ段の記録へ処理順に積む。段の記録先は `effect_presentation` のContextVarで、一覧を作るところ（単体・広域の各段）が `start_step_effects()` で新しくし、`_append_trace` が閉じる。解決の全体は `step_effects_scope()` で包み、範囲の外では記録先を持たない（ループの外の付与は記録しない）。威力ロール（`BEFORE_POWER_ROLL`）も同じ記録先へ積む。
  - HITの場効果（`APPLY_STATE_ON_CONDITION`）：効果ループの前に、付けた人なし（`actor_id: null`）で記録する。
  - 被ダメージ反応（`on_damage_state` / `on_damage_reaction`）：反応ごとに持ち主と攻撃者の前後を比べ、増えた分を持ち主を付けた人として記録する。
  - 死亡時効果（`process_on_death`）：その効果ループへ記録先を渡し、倒れた人を付けた人として記録する。
- 記録の元は `manager/game_logic.py` の `process_skill_effects` の効果ループ。戻り値は変えず、contextに明示された `fired_effects` リストへだけ足す。名前のある効果の対応は `manager/battle/effect_glossary_map.py` に置く：W-01 出血氾濫・W-03 破裂爆発（蓄力-誘爆から続けて起きるものを含む）・W-05 亀裂崩壊（`亀裂崩壊_DAMAGE` / `FISSURE_COLLAPSE`）・W-07 戦慄殺到・W-09 荊棘飛散（いずれもCUSTOM_EFFECT）、W-79 血漿転化・W-81 爆破誘導（`CONVERT_STACK_RESOURCE_VARIANT` で凝魔・蓄力を変換したとき）、W-58 再使用。自滅（W-59、戦闘不能の演出で見せる）・召喚（W-61、盤面に出る）・伝授（W-60）・震盪（W-64）と、用語図鑑に用語のない効果（追加攻撃・最大HPの割合ダメージ・ラウンドの即時終了）は記録しない。
- `applied.statuses`: MPも他の状態と同じ `{target_id, name, before, after, delta}` で記録する。
- `applied.damage`: 各行へ `hp_after`（その行の適用後HP）を追加する。`hp_after === 0 && hp_after + hp > 0` が戦闘不能への移行。
- `self_destructed`: この段の記録送信直後に既存の自滅処理を実行するキャラIDの一覧。判定条件を既存処理と共有し、実際の自滅の順序は変えない。
- 一方攻撃・マッチ・広域個別・合算の解決段で収録する。敗者の強硬攻撃は同じ段に入る。`RESOLVE_STEP_END` は送信後、`RESOLVE_START` と宣言時は段外のため表示用一覧へ含めない。

## 3. フェーズと遷移（select / resolve_mass / resolve_single / round_end）
フェーズは次の固定順で遷移する。

1. `select`
2. `resolve_mass`
3. `resolve_single`
4. `round_end`

遷移条件:
- `select -> resolve_mass`: 行動可能者の全スロットが commit 済み
- `resolve_mass -> resolve_single`: mass 対象の解決完了
- `resolve_single -> round_end`: single 対象の解決完了

## 4. RoundStart（行動回数→スロット生成→スロットごとinitiativeロール→timeline、同速は同速グループだけ追加ロール）
RoundStart は次の順序で処理する。

1. 各キャラクターの行動回数を確定する。
2. 行動回数ぶん `slot` を生成する。
3. 各スロットで[B01 §2.3の範囲](B01_Skill_Logic_Core.md#23-敏捷-と-速度値-の違い)から振り、加速・減速とステージ効果を反映した速度値をラウンド中固定する。
4. `initiative` 降順で `timeline` を作成する。
5. 同速が存在する場合、同一 initiative の同速グループのみ各スロットで追加の1d6を振って順序を確定する。
6. `加速(Bu-11)` / `減速(Bu-12)` は initiative 計算に反映する。付与後1ラウンド待機し、1ラウンド有効。ロール後には解除せず終了時に減衰する（D24）。
7. スロットIDと同じIDでルームの行動順 `state.timeline` を再構築し、各枠を未行動（`acted=false`）にする。`NEXT_ALLY` はこの行動順で、使用者の最初の枠より後ろから生存している別の味方を探し、末尾に達したら先頭へ戻る。デスクトップの行動順欄はCSSで非表示。描画は `battle_state.timeline` の順で行い、プレイヤーが選択した枠を強調する。
8. 行動枠がない場合も宣言フェーズ（`select`）に入る。対象専用の枠は `slots` に持ち、行動順の `timeline` は空のまま配信する。

## 5. Select（行動可能者のみ、全スロット選択→commitでのみ進行、instantはcommit時発動でスロット消費なし、全公開矢印）
- 選択可能なのは行動可能キャラクターのみ（混乱・行動不能は除外）。
- 対象キャラクターの全スロットに対し `skill_id` と `target` を選択する。
- Resolve への進行は全対象スロットの `commit` 完了時のみ。
- `即時発動` タグのスキルは宣言の候補に出さず、`commit`・スキル変更でもサーバーが拒否する。アクションドックの⚡で手札の段に開く一覧から実行し、実行した時点でコスト・効果を処理する。スロットを消費せず、Resolve の対象にならない。基本は1キャラクターにつき1ラウンドに1回（2026-10-20ユーザー裁定、計画46 D20）。同ラウンドの再確定はサーバーで拒否し、コスト・効果を処理しない。次ラウンドの開始成功時に `flags.immediate_action_used` を解除し、状態を配信する。
- `宝石の加護` タグを持つスキルは、即時発動かどうかに関係なく、1回の戦闘（戦闘突入から戦闘終結まで）で1キャラクター1回まで（2026-10-20ユーザー裁定、計画46 D20追補。2026-10-22に即時発動以外へ拡張）。即時発動の宝石の加護スキルには1ラウンド1回の制限もかかり、両方を満たす必要がある。
  - 印 `used_gem_protect_this_battle` は実際に使ったとき、つまりコストを処理するときに立てる。即時発動は確定時、通常の宣言は Resolve で実行してコストを処理するとき（`free_cost` でコスト0でも立てる）。宣言しても実行されなかった（不発・取消）場合は立てず、その戦闘中に再び使える（2026-10-22ユーザー決定）。戦闘突入とリセットで解除する。
  - 印が立っていれば、即時発動の確定はサーバーで拒否し、コスト・効果を処理しない。⚡の一覧からも外す。
  - 通常の宣言では `evaluate_skill_access` が使用不可とする（commit・スキル変更の拒否、手札の `usable_skill_ids`）。同じキャラクターの別スロットが同じラウンドに宝石の加護スキルを確定済みのときも使用不可とし、1ラウンドで2回実行されないようにする。
- 目標指定は全公開矢印として可視化する。
- `required slots` は「行動可能かつ未消費」のスロットのみ。行動不能者や `committed+instant` は Resolve 必須条件から除外する。

### 5.0 通常ルームの戦闘セッション境界（2026-09-08）

- 通常ルームは `combat_phase` を用い、`ready`（戦闘準備中）と `active`（戦闘中）を区別する。探索表示を切り替える既存の `mode` とは別の状態である。
- `ready` 中は、RoundStart、ラウンド終了、宣言、Resolveの進行要求をサーバー側で拒否する。
- 新規作成した通常ルームは `ready` で始まる。GMの戦闘突入で `active` となり、`combat_session` を新規作成して戦闘内一時状態を初期化する。召喚体は残し、荊棘重絡0化・バフの初期状態への復元は行う（2026-10-21 D25、C1）。既存保存データにこの状態がなければ、互換性のため `active` として扱う。
- GMの戦闘終結で、結果を`VICTORY`、`DEFEAT`、`RETREAT`、`INTERRUPTED`から必須選択して `ready` に戻す。通常キャラクターのHP、MP、FP、配置は保持し、召喚体を除去し、荊棘重絡を0にする（D25）。timeline、slots、intents、resolve queue、active match、ラウンド制状態、伝授スキル、戦闘内使用フラグを消去する。
- 行動可能者と行動対象は、HPが正で逃走しておらず、盤面に配置済み（並びの番号 `post` が0以上。[D01「並びと配置」](D01_Play_Mode_Specs.md)）のキャラクターに限る。未配置のキャラクターは、timeline、Select/Resolve slot、PvE自動行動、AI対象選択、ラウンド終了時の未行動判定に含めない。

### 5.1 Select UI補正（対象先行）
- 対象選択後、対象条件に合致するスキルのみ候補表示する（逆方向フィルタ）。
- 既に選択済みスキルが新しい対象と非整合になった場合、そのスキル選択は自動で解除する。
- 目的は「宣言可能でない組み合わせ」の commit 前検出。

### 5.2 Select時の権限・入力バリデーション（実装準拠）
- `battle_intent_preview` / `battle_intent_commit` / `battle_intent_uncommit` は、対象 `slot_id` が存在しない場合 `battle_error: unknown slot_id` を返し、状態を変更しない。
- 各 intent イベントは「そのスロットの actor を操作可能なユーザー」だけが実行できる。権限不足時は `battle_error: <event> permission denied` を返し、状態を変更しない。
- `GM` は全キャラクターのスロットを代理操作可能。
- `battle_resolve_confirm` は `GM` 専用。通常ルームの `battle_resolve_start` も `GM` 専用。
- `battle_resolve_flow_control` は、後述する共有 Resolve presentation の進行役だけが実行できる。

## 6. redirect（自動、init(A)>init(B)でB.target=A、競合は条件を満たす最後の宣言が最終勝者、同速不可、マッチできなくなった側はone-sided）
- 宣言の確定・取り消しごとに全体の redirect を再計算する。A が単体で B（相手スロット）を target にする宣言によって、`initiative(A) > initiative(B)` 等の条件を満たせば `B.target = A` に自動変更する。
- redirect を再計算する前に、行動できない actor（HP 0・逃走・行動枠なし・未配置・混乱など、必須枠の判定と同じ条件）の slot の intent を外す。外した intent から redirect を作らない（PERF-REDIRECT-CLEANUP、2026-11-23。以前は再計算の後に必須枠の判定で外していたため、外した intent 由来の redirect が残りえた）。
- 同一 B への redirect 競合は、各候補が `init(A)>init(B)` 等の引き寄せ条件を満たす場合、最後に宣言したスキルがマッチを取る。候補同士の最大 initiative では決めない（2026-10-20ユーザー裁定、計画46 D16）。
- 後の宣言がBへの引き寄せ条件を満たせば再上書き可能。先の候補Aより速い必要はない。
- 同速（`initiative(A) == initiative(B)`）では redirect 不可。
- redirect の結果、相互指定を失ってマッチできなくなった側は `one-sided` として実行する（対象が盤面に残る限り）。
- 例外: B が「広域スロット（`mass_individual` / `mass_summation`）」を単体 target 中なら、その target は redirect で横取りしない（広域への応戦を守るため）。
- 追加固定ルール（2026-03-28）: `target_scope=same_team`（互換: `ally`、同陣営指定/味方指定）スキルは redirect に参加しない（発生させない/受けない）。

## 7. no_redirect（引き寄せできない/されない、locked_targetでも解除して自由にtarget再選択、過去の引き寄せは無効化され得る）
- `no_redirect` スキルを選択したスロットは、redirect できず、redirect されない。
- `locked_target` 状態でもロックを解除し、自由に target を再選択できる。
- 過去に適用済みの redirect 結果は無効化され得る。
- その結果、相互指定が崩れた引き寄せ側は `one-sided` へ移行し得る。
- 追加固定ルール（2026-03-28）: `target_scope=same_team`（互換: `ally`、同陣営指定/味方指定）スキルは宣言時に `no_redirect` 相当として扱う。

## 8. Resolve（処理順：Mass最優先→Singleはtimeline、clashは相互指定のみ、one-sidedの対象は"選択時の対象スロットのactor"、1スロット複数絡みはclash1組のみ、コストは実行時、対象消失＝未配置なら不発）
処理順:
- Mass を最優先で解決する。
- Mass 同士は initiative 降順、同速は追加ロール順。
- Single は timeline 順に解決する。

マッチ生成:
- `clash` は相互指定のみ成立。
- それ以外は `one-sided`。
- `one-sided` の対象は「選択時に指定した対象スロットの actor」とする。
- 追加固定ルール（2026-03-28）: 同一陣営どうしの相互指定で、どちらかが `target_scope=same_team`（互換: `ally`）なら `clash` を作らず `one-sided` として扱う。
- 追加固定ルール（2026-02-27）: 同一陣営からの行動には、待機の枠と再回避（§9）は反応しない。
- Select/Resolve では `同時攻撃` / `相互命中` を独立 outcome としては扱わない。相互指定は `clash` として解決し、結果は `attacker_win` / `defender_win` / `draw` のいずれかに正規化する。両者にダメージを発生させたいスキルは、強硬（§8.4）や `CUSTOM_DAMAGE` などの効果で表現する。どちらかの技がマッチ不可のときは `clash` を作らず、それぞれの順番に `one-sided` を1段ずつ行う。

複数絡み制約:
- 1スロットに複数の対戦候補がある場合、`clash` は1組のみ成立（優先者のみ）。
- それ以外の関連解決は `one-sided` とする。

実行時判定:
- コスト消費は「通常解決では実行時」が原則（`mass` は Resolve開始時に先払い）。コストを支払ってから使用時の効果を処理する（2026-10-20ユーザー裁定、計画46 D18）。
- 通常単体は対象・組合せによる不発判定を通過してから支払い、`PRE_MATCH`（使用時）→`BEFORE_POWER_ROLL`→威力の確定→衝突または攻撃へ進む。マッチは両者の使用コストを使用時効果より前に支払う。広域の戦闘開始時先払いと即時発動の確定時支払いは維持する。広域は先払い後に不発になっても、支払ったコストを返さない（2026-10-22ユーザー裁定、D06）。
- 広域の先払いも通常のステータス更新で行い、`[スキル名]: キャラ名: FP (5) -> (2)` のチャット行を残す。HPコストで0になった場合は通常どおり戦闘不能へ移行する。
- 対象消失は「理由を問わず未配置（盤面から消失）」として扱う。
- 実行時に対象が未配置なら不発（`fizzle`）とする。

### 8.1 Resolve開始時の固定化（snapshot）
- Resolve 開始時に `resolve_snapshot_intents` を作成し、Resolve中はこの snapshot を参照する。
- 目的は、Selectフェーズの後続編集が進行中 Resolve に混入しないようにすること。
- `resolve_snapshot_intents` は `round_end` でクリアする。

### 8.2 進行カウンタ（step_total）の扱い
- `resolve.trace` 各要素は `step` に加えて `step_index` / `step_total` を持つ。
- `step_total` は「mass推定件数 + single推定件数」で初期化し、必要に応じて実件数で増補する。
- 新ラウンドで `trace` が空のとき、前ラウンドの `step_total` は持ち越さない。

### 8.3 衝突と連撃

技は、基礎威力と、左から並んだ技ダイス（①②③…）を持つ。使用時の処理が終わったところで、基礎・面数・マッチ威力補正を確定する（[B01 §6](B01_Skill_Logic_Core.md#6-威力計算レーンbasedicematch)）。計算は `manager/battle/clash_engine.py` が行う。

**マッチ**（攻撃どうし、攻撃と防御）

1. 双方が残っている技ダイスを全部振り、**基礎威力＋出目の合計＋マッチ威力補正**（マッチ威力）を比べる。
2. 低い側は、残っているダイスの末尾を1個失う。同じ値なら双方が1個失う。
3. 双方にダイスが残っていれば、振り直して1に戻る。
4. 片方が尽きたら、残った側の勝ち。同時に尽きたら引き分けで、どちらも攻撃しない。

**攻撃**　マッチに勝った攻撃の技と、一方攻撃をする技は、残ったダイスを①から順に打つ。

- マッチに勝った側は最後の衝突の出目を引き継ぐ。一方攻撃と、回避を相手にする攻撃は、始めに全ダイスを1回だけ振る。
- 各打の威力は、**基礎威力＋①からその打までの出目の合計**。マッチ威力補正は含めない。割れたダイスは打たず、出目にも入れない。
- 例：基礎2、出目3・1・3なら、威力は5・6・9。
- 打のたびに、的中時効果・被弾時の反応・荊棘・亀裂・戦闘不能を処理する。誰かが倒れたら、残りの打を止める。

**防御**　攻撃と同じく衝突する。決着したら、勝敗にかかわらず、最後の衝突での**基礎威力＋出目の合計**（マッチ威力補正は含めない。この衝突で失うダイスの目を含む）だけバリアを得る。負けたときも、相手の最初の打より前に得る。防御の技は攻撃しない。

**回避**　先に衝突せず、相手の打のたびに、残った回避のダイスを全部振って**基礎威力＋出目の合計**を求める。

- 打の威力以上なら、その打は当たらず、回避のダイスは減らない。避けた打の出目は、次の打の威力に残る。
- 打の威力未満なら当たり、回避のダイスを末尾から1個失う。尽きたら、以後の打は判定なしで当たる。
- 双方ともマッチ威力補正を含めない。尽きたら攻撃側、攻撃の後に残っていれば回避側がマッチの勝者になる。

**面数0**　面数0のダイスは乱数を使わず、出目0として位置を保つ。1個と数え、打つこともできる。割れたダイスとは区別する。技ダイスのない技は、面数0のダイスを1個持つものとして扱い、能力補正もそこに足す。

### 8.4 強硬・牽制・マッチ不可・非ダメージ

**強硬**　特記処理の `hard_dice` で、ダイスごとに決める。攻撃の技だけが持てる。

- 衝突で割れても、攻撃のときに出目0で元の位置に戻って打つ。威力は、基礎威力と、手前まで残っている出目の合計になる。
- マッチの敗者は、勝者の攻撃がすべて終わった後に、戻った強硬ダイスだけで攻撃する。防御に負けたときも行う。引き分け、広域合算を受けた側、誰かが倒れているときは行わない。
- 敗者の強硬攻撃には、勝者の待機中の回避と再回避だけが反応できる。待機中の防御は反応しない。勝者が持つバリアは吸収に使う。
- 同じ段の2つ目の `strike`（`hard: true`）として記録する。別の段は作らない。

**牽制**　タグ「牽制スキル」で、技全体に付ける。

- 牽制の技との衝突で割れた強硬ダイスは戻らない。同値で割れたときも同じ。
- 強硬ダイスを持つ技とのマッチに勝つと、効果のタイミング「牽制成功時」（`CURB_SUCCESS`）が1回動く。広域では対象ごとに1回。
- 相手が強硬ダイスを持たない攻撃の技なら、マッチに勝った後の攻撃の与ダメージが50%減る。ほかの与ダメージ増減と加算する。

**マッチ不可**　対決せず、待機中の防御・回避も反応しない。互いに狙っていれば、それぞれの順番に一方攻撃を1段ずつ行う。後の側が倒れていれば不発。すでにあるバリアは吸収に使う。

**非ダメージ**　`deals_damage=false` か、タグ「非ダメージ」の技。衝突と打は行い、的中時効果も動く。通常ダメージ・亀裂・バフの追加のダメージは出さない。

### 8.5 勝敗種別とFP、不発

- 衝突の比較は、攻撃・防御のどちらでも、同じ値なら双方のダイスが割れる。回避だけは、同じ値なら回避の成功とする。
- **攻撃の技に勝った側は、FPを1得る**（`[マッチ勝利]`）。勝った技が攻撃・防御・回避のどれでも同じ。防御や回避に勝った攻撃側は得ない。引き分けは双方0。
- マッチの勝敗が付いたときは、FP、`WIN`（勝者）、`LOSE`（敗者）、敗北の記録（§8.6）、反撃の石の順に処理する。
- 防御と回避、回避どうし、防御どうしの組み合わせは、マッチを作らず `fizzle`（不発）とする。双方の枠を使い切り、スキルは未使用扱いにする。コストは消費せず、`RESOLVE_START` / `PRE_MATCH` / `RESOLVE_END` を含む効果も動かない。
- 例外として、`RESOLVE_START` の後に対象消失などで不発になった場合は、`RESOLVE_START` だけは発動済みとして残る。

### 8.6 的中確定とマッチの敗北の記録（計画35 PR35-26）
- バフのタイミング `HIT_CONFIRMED`（的中確定時）は、攻撃の技の打が当たるたびに、使ったキャラのバフの行を動かす。スキル自身の効果は持たない。本体ダメージ・的中時効果・被弾時の処理・撃破の処理の後、対象が生存していれば1回。処理の順は通常のバフ、魔力負荷、淵遺物（入手順）。
- 非ダメージのスキルや、味方・自分への使用でも動く。防御の勝利と回避の成功では動かない。回避された打は、`HIT` も `HIT_CONFIRMED` も動かない。
- 的中確定時の条件では、参照元 `hit_target_before` でその行動の `PRE_MATCH` より前の対象の状態を読める。同じ行動の `PRE_MATCH`・`WIN`・`HIT` で付いた状態は含まない。
- 的中確定時のダメージはバフの効果として与え、`HIT`・`ON_DAMAGE` を新たに起こさない。そのダメージで倒したときは、バフの持ち主の撃破として `ON_KILL` を1回処理する。
- 三連のような技では打の数だけ動く。1回にしたいバフには `limit` を付ける（[C01](C01_JSON_Definition_Master.md#複数ダイスの書き方計画74)）。
- マッチの敗北は、マッチの勝敗が付いたときの敗者を、`battle_state.match_losses` にラウンドごとに `{char_id, skill_id}`（敗者自身のスキル）で記録する。回避との勝敗、敗者の強硬攻撃を避けられた場合も含む。引き分け・一方攻撃・不発は記録しない。戦闘の始まりと終わりの `clear_combat_transients` で消え、戦闘の履歴には入らない。
- バフの `match_loss_damage_reduction` は、敗者が続けて受ける**各打**の通常ダメージを、倍率の後に減らす。荊棘・反撃の石・効果のダメージには効かない。

### 8.7 1段の順序と1打の処理

`manager/battle/clash_host.py` が、計算とアプリの間に立つ。対決・一方攻撃・待機・再回避・強硬・広域は、すべてここを通る。段の共通の処理（使用回数・待機・再回避・自滅・再使用・記録）は `manager/battle/resolve_steps.py` に置く。

**1段**

1. 反応する待機の枠を決める（§9）。
2. 双方のコスト、`PRE_MATCH`（攻撃側が先）、`BEFORE_POWER_ROLL`。対決も反応もしない相手の技は、条件の参照にだけ使い、効果は動かさない。
3. 双方の基礎・面数を確定し、衝突と攻撃を行う。コストや使用時効果で倒れていたら、衝突も攻撃もしない。
4. マッチなら `END_MATCH`（双方）。続けて、自傷しない技の荊棘の消滅、戦慄の消費。

防御・回避の枠の順番が先に来た対決も、攻撃の技を `attacker` にして解決する。

**1打**

1. 当たった時点の亀裂を読む。
2. 一方攻撃で最初に当たった打なら、`UNOPPOSED` を1回。
3. 通常ダメージ。続けて、爆縮などバフの追加ダメージ、亀裂を、別々のダメージとして与える。
4. 的中時効果（`HIT`・`HIT_UNBROKEN`）を、書いた順に1件ずつ適用する。`HIT_UNBROKEN` は、割れて戻った強硬の打では動かさない。亀裂を見る条件は1の値で判定する。
5. この打でHPが減った人ごとに、被弾時の反応を1回。荊棘の自傷では動かさない。
6. `HIT_CONFIRMED`。
7. 攻撃した側の荊棘の自傷。

通常ダメージは **（打の威力＋舞台の与ダメージ補正）× 与ダメージ倍率 × 被ダメージ倍率** で、端数を切り捨てる。倍率は通常ダメージだけに掛け、亀裂・追加ダメージ・状態異常には掛けない（[B01 §10.3](B01_Skill_Logic_Core.md#103-ダメージ倍率の統合)）。`AFTER_DAMAGE_APPLY` は、HPが実際に減るたびに双方の技で1回ずつ動く。0ダメージやバリアで全部吸収された打も的中とする。

一方攻撃では `END_MATCH`・`WIN`・`LOSE` を動かさない。回避を相手にしたときは、勝敗が付くので `WIN`・`LOSE` は動くが、`END_MATCH` は動かさない。

### 8.8 計算とアプリの境

**計算部分**（`manager/battle/clash_engine.py`）は、乱数・部屋・DB・通信を持たず、HPや状態も変えない。入口は次の2つ。

- `prepare(actor_id, role, …)` 　技を1回の使用の形にする。面数と基礎威力の下限0、戦慄の配分、技ダイスのない技を面数0の1個にする処理はここだけに置く。
- `resolve(attacker, target_id, defender, *, roll, host, summation=False)` 　1段を最後まで進め、`exchange` を返す。`defender` がなければ一方攻撃。

| 担当 | 決めること |
|---|---|
| `clash_engine` | 出目、衝突の勝敗、割れるダイス、強硬の復帰、牽制、打つ順番、各打の威力、回避の成否、防御の獲得量、打ち切り、記録の形 |
| 呼び出し側（`host`） | HP・バリア・状態、ダメージの倍率と軽減、的中時効果と回数制限、荊棘の自傷、衝突・マッチの勝敗時効果とFP、待機と再回避の選択、戦慄の消費 |

`host` は次の関数を持つ。`log` は記録係で、値を変えたら `log.damage`・`log.barrier`・`log.status` で残す。

| 関数 | 呼ばれる時 |
|---|---|
| `state(actor_id)` | 段の始めのHP・バリア・状態を記録する |
| `is_down(actor_id)` | 衝突と打のたび。復活の処理は、先に済ませておく |
| `react(actor_id, evade_only)` | 一方攻撃を受ける前と、敗者の強硬攻撃の前（回避だけ）。反応する技がなければ `None` |
| `clashed(log, winner, loser)` | 衝突と回避判定の勝敗が付いたとき。同値では呼ばない |
| `decided(log, winner, loser)` | マッチの勝敗が付いたとき。引き分けでは呼ばない |
| `guard(log, actor_id, amount)` | 防御がバリアを得るとき |
| `hit(log, skill, target_id, blow)` | 打が的中したとき。通常ダメージと的中時効果を処理し、同じダイスを再使用するなら `True` を返す |
| `recoil(log, actor_id)` | 攻撃の技が衝突した後と、1打の後（荊棘の自傷） |
| `finish(log, skill)` | 技を使い終えたとき。残ったダイス（`skill.live`）がある回避は、次の攻撃への再回避に使える |

牽制で負けた攻撃への半減は、`blow.outgoing` に−50（％）として渡し、呼び出し側がほかの与ダメージ増減と加算する。割れたダイスも元の位置を保ち、残存数を出目や合計から数えない。計算部分に個別のスキル名やバフ名を書かない。

## 9. 待機と再回避

対決にならなかった防御・回避は、自分の順番が来ても動かずに待ち、敵から受ける次の一方攻撃に反応する。選ぶのは `manager/battle/reaction_slots.py` の `select_reaction` で、待機中という状態は保存せず、その時点の盤面から求める。

- 候補は、敵を狙う未使用の防御・回避のうち、宣言した対決がもう成立しない枠。まだ処理していない広域に応じる予定の枠は含めない。
- 優先は、再回避、待機の枠（速度の降順、枠番号の昇順）、「どうにかもがく」の順。1つの攻撃の技に反応するのは1つだけ。
- 反応した時にコストを払い、使用時効果を動かし、属性の使用回数に数える。
- 単体の処理が終わっても使われなければ、コストを払わず使用済みにする。
- マッチ不可の攻撃、防御・回避の技、同じ陣営からの行動には反応しない。

**再回避**　相手の技が終わってもダイスが残った回避は、そのまま次の敵の技にも使う。

- `battle_state.resolve.evading` に、人ごとに持つ（技・枠・基礎・面数・残った番号・回数制限の使用数）。
- 次の技でも、マッチの勝敗・FP・`WIN`・`LOSE` を改めて処理する。コスト・使用時効果・戦慄・荊棘の消滅・使用回数は、最初の1回だけ。
- ダイスが尽きるか、単体の処理が終わると消える。

反応したときは、段の `kind` は `one_sided` のままで、`exchange` に `wait` の出来事が入る。反応した技は段の `defender_skill_id`・`defender_skill_name` で送る。

## 9.1 解決タイミング

| timing | 動く時 |
|---|---|
| `RESOLVE_START` | 戦闘開始時（解決フェーズの開始直後） |
| `PRE_MATCH` | 使用時。コストを払った直後 |
| `BEFORE_POWER_ROLL` | 基礎と面数を確定する直前 |
| `WIN` / `LOSE` | マッチの勝敗が付いた時。衝突で決着したら勝者の攻撃より前、回避が相手なら回避が尽きた時か攻撃の後。引き分けと一方攻撃では動かない |
| `CURB_SUCCESS` | 牽制成功時。牽制の技で、強硬ダイスを持つ技とのマッチに勝った時に1回。`WIN` の直後で、敗者の `LOSE` と勝者の攻撃より前。引き分け・敗北では、強硬ダイスを割っていても動かない |
| `UNOPPOSED` | 一方攻撃で最初の打が当たった時に1回 |
| `HIT` | 打が当たるたび |
| `HIT_UNBROKEN` | 破壊されずに的中時。マッチで割れなかったダイスの打が当たるたび。割れて出目0で戻った強硬の打だけ除く。一方攻撃では、どの打でも動く |
| `AFTER_DAMAGE_APPLY` | HPが実際に減るたび。`base_damage` には減った量を渡す（自分のHPが減った側の効果では0） |
| `HIT_CONFIRMED` | 打が当たるたび、被弾時の処理の後（バフだけ。§8.6） |
| `END_MATCH` | マッチの攻撃がすべて終わった後。引き分けでも双方で動く |
| `RESOLVE_STEP_END` | 1段の記録を送った後 |
| `RESOLVE_END` | 解決フェーズの終了時 |

- `WIN` の付与は、同じマッチの1打目から効く。`HIT` で付けた亀裂は次の打から効く。`END_MATCH` で付けたものは、同じ段の打には間に合わない。
- 打の指定（`die`）と回数制限（`limit`）は[C01](C01_JSON_Definition_Master.md#複数ダイスの書き方計画74)を参照。

## 9.2 再使用

**スキル再使用**（`USE_SKILL_AGAIN`、`manager/battle/skill_reuse.py`）は、同じ技を同じ相手へもう一度使う。

- 的中時効果を動かした本人の枠を、直後にもう一度使う。1回の使用から足すのは1枠だけ。
- 仮想スロット `<元の枠>__EX1`、`__EX2` … を `single_queue` の次に足す。段の表示名は元の段の番号に `-EX`、`-EX2` を付ける。
- 新しい1段なので、全ダイスを振り直し、使用時効果・戦慄・荊棘・回数制限も最初から処理する。使用コストは払わない。
- `stack_reuse_cost` があれば、そのスタックを払えたときだけ足す。
- 連鎖の上限は `max_reuses` と、実装の上限20の小さい方。
- 広域の技自身は再使用しない。広域に応じた技の再使用は、広域がすべて終わった後、単体の先頭で行う。

**ダイス再使用**（`REUSE_DIE`）は、当たったダイスを1個だけ振り直し、同じ技の中でもう1打する。枠も段も増えない。

- 出目はそれまでの合計に加え、後の打も強くなる。振る面数は、能力補正と戦慄を適用した後のもの。
- 強硬で戻ったダイスは、出目0のまま打つ。割れたダイスは再使用できない。

## 10. Mass（広域）

個別も合算も、敵1人ごとに単体と同じ1段を解決する（`manager/battle/resolve_auto_mass_phase.py`）。

### 10.1 広域個別（mass_individual）

**相手選び**

- 対象は、場にいる敵全員をキャラの並び順で1人ずつ。自分の番までに倒れた相手には段を作らない。
- その広域を指定した枠があれば、1人1枠（速度の降順、同じなら枠番号の昇順。2026-10-22ユーザー裁定）で `clash` を行う。応じた枠は使い切る。
- 応じる枠がない相手には `one-sided`。待機の枠と再回避は、単体と同じように反応する（§9）。
- 広域か応じる技がマッチ不可なら応じず、その枠は残って自分の順番で動く。
- 選ばれなかった2枠目以降の防御・回避は、対決が成立しないので待機になる。攻撃の技は、自分の順番に一方攻撃を行う。
- 広域を使う側が途中で倒れたら、残りの対象への段は作らない。

**対象をまたいで分け合うもの**

| 内容 | 扱い |
|---|---|
| コスト | Resolve開始時に1回だけ先払いする（`cost_consumed_at_resolve_start=true`。2026-10-20ユーザー裁定、計画46 D19）。先払い後に不発になっても返さない（2026-10-22ユーザー裁定、D06） |
| 使用時効果・威力を決める直前の効果 | 最初の段で1回。`target` が `target`（省略時も同じ）の行だけは、対象ごとに1回 |
| 使用時効果で得た自分の威力補正 | 最初の段の値を、すべての対象に使う |
| 回数制限（`limit`） | 全対象の合計で数える |
| 戦慄 | 使い始めの値で全対象の面数を減らし、最後の対象の段で1回だけ消費する |
| 自傷しない技の荊棘の消滅・自滅・属性の使用回数 | 最後の対象の後で1回 |
| 威力（対象の状態を見る補正など）・出目・勝敗・衝突・打 | 対象ごと |

攻撃の技の荊棘は、対象ごとの衝突と打のたびに自傷する。荊棘重絡がなければ、最初の自傷で荊棘が消える。

### 10.2 広域合算（mass_summation）

広域個別と同じ処理で、違いは次の2つだけ。

- **衝突は1回だけ。負けた側は、残っているダイスをすべて失う。** 同じ値なら双方がすべて失う引き分けで、どちらも攻撃しない。
- **受けた側が勝っても攻撃しない。** 強硬攻撃も行わない。広域の攻撃を止め、FPと `WIN` を得る。

広域側が勝てば、残ったダイス全部で連撃する。応じる人どうしの威力は合計せず、1人ずつ解決する。コスト・使用時・防御・回避・待機・マッチ不可は広域個別と同じ。

### 10.3 mass種別の推論（後方互換）
- `mass_type` 未指定でも、スキルの `tags` / `distance` / `距離` / `target_type` などから自動推論する。
- `広域-合算` / `summation` / `sum` を含む場合は `mass_summation`。
- `広域-個別` / `individual` を含む場合は `mass_individual`。
- `広域` のみ判定できる場合は `mass_individual` を既定とする。
- 自動推論された `mass` は target を `{"type":"mass_*","slot_id":null}` に正規化する。

## 11. データモデル（battle_stateに持つべき slots/intents/phase/redirects/resolve.trace の推奨JSON例）
`battle_state` の推奨最小構造例:

```json
{
  "room_id": "room_1",
  "battle_id": "battle_1",
  "round": 12,
  "phase": "select",
  "slots": {
    "slot_a": {
      "actor_id": "char_A",
      "initiative": 9,
      "index_in_actor": 0,
      "disabled": false,
      "locked_target": false
    },
    "slot_b": {
      "actor_id": "char_B",
      "initiative": 7,
      "index_in_actor": 0,
      "disabled": false,
      "locked_target": false
    }
  },
  "timeline": ["slot_a", "slot_b"],
  "intents": {
    "slot_a": {
      "slot_id": "slot_a",
      "actor_id": "char_A",
      "skill_id": "skill_attack_01",
      "target": { "type": "single_slot", "slot_id": "slot_b" },
      "committed": true,
      "committed_at": 1730000000123,
      "committed_by": "player_a",
      "intent_rev": 4,
      "tags": {
        "instant": false,
        "mass_type": null,
        "no_redirect": false
      }
    }
  },
  "redirects": [
    {
      "from_slot": "slot_a",
      "to_slot": "slot_b",
      "winner_slot": "slot_a",
      "applied": true
    }
  ],
  "resolve_snapshot_intents": {
    "slot_a": {
      "slot_id": "slot_a",
      "actor_id": "char_A",
      "skill_id": "skill_attack_01",
      "target": { "type": "single_slot", "slot_id": "slot_b" },
      "committed": true,
      "committed_at": 1730000000123,
      "committed_by": "player_a",
      "intent_rev": 4,
      "tags": { "instant": false, "mass_type": null, "no_redirect": false }
    }
  },
  "resolve_snapshot_at": 1730000000456,
  "resolve": {
    "mass_queue": [],
    "single_queue": [],
    "resolved_slots": [],
    "step_total": 3,
    "step_estimate": { "mass": 1, "single": 2, "total": 3 },
    "trace": [
      {
        "step": 1,
        "step_index": 0,
        "step_total": 3,
        "kind": "clash",
        "attacker_slot": "slot_a",
        "defender_slot": "slot_b",
        "target_actor_id": "char_B",
        "attacker_actor_id": "char_A",
        "defender_actor_id": "char_B",
        "exchange": { "...": "§11.1" },
        "outcome": "attacker_win",
        "cost": { "mp": 0, "hp": 0, "fp": 0 },
        "display_label": null,
        "notes": null
      }
    ]
  }
}
```

### 11.1 解決記録（exchange）

1マッチ・1使用を1段とし、`resolve.trace` の1件にする。衝突や打ごとに段を増やさない。段の終了処理が重複するため。段の中の経過は `exchange` に入れる。以下は3＋2d4（①に破裂2）が、バリア3を持つ6＋1d5に勝つ例（見本の `clash_basic`）。

```json
{
  "kind": "clash",
  "exchange": {
    "attacker": {"actor_id": "a", "role": "attack", "base": 3, "dice": [8, 4], "match_power": 0, "hard": [], "curb": false, "fear": 0},
    "defender": {"actor_id": "b", "role": "attack", "base": 6, "dice": [9], "match_power": 0, "hard": [], "curb": false, "fear": 0},
    "start": {
      "a": {"hp": 120, "barrier": 0, "states": {}},
      "b": {"hp": 120, "barrier": 3, "states": {}}
    },
    "events": [
      {"type": "clash", "rolls": [[1, 3], [4]], "power": [7, 10], "winner": "defender", "lost": [[2], []]},
      {"type": "clash", "rolls": [[6, null], [1]], "power": [9, 7], "winner": "attacker", "lost": [[], [1]]},
      {"type": "decision", "winner": "attacker"},
      {"type": "strike", "side": "attacker", "dice": [1], "rolls": [6], "hard": false},
      {"type": "blow", "die": 1, "roll": 6, "power": 9, "restored": false, "reused": false},
      {"type": "damage", "target": "b", "source": "normal", "amount": 9, "absorbed": 3, "hp_after": 114, "barrier_after": 0},
      {"type": "status", "target": "b", "name": "破裂", "value_after": 2}
    ]
  }
}
```

**段の見出し**

- `kind` は、相手の枠と対決したら `clash`（防御・回避を含む）、していなければ `one_sided`。広域は `mass_individual`・`mass_summation` で、対象1人につき1段。
- `attacker` は宣言した側、`defender` は対決した側の技で、いなければ `null`。`role` は `attack`・`guard`・`evade`。
- `dice` は、①に能力補正を足し、戦慄を適用した後の面数。`fear` はその技で減らした面数の合計。
- `opening` は技を使った時の変化。`start` にコストと使用時効果の前の値（形は下の `start` と同じ）、`events` にその間の出来事を持つ。
- `start` は使用時効果の後、最初の衝突か打の前の状態。段の送りで、ここから再生できる。`states` は0の項目を書かない。

**出来事**

| `type` | 意味 | 項目 |
|---|---|---|
| `clash` | 衝突1回。2つ組は［攻撃側, 守備側］の順 | `rolls` 位置ごとの出目、`power` 比べた威力、`winner`（同値は `null`）、`lost` 割れたダイス |
| `barrier` | 防御がバリアを得る | `target`、`amount`、`barrier_after` |
| `decision` | マッチの決着。回避では、尽きた時か攻撃の後 | `winner`（引き分けは `null`） |
| `wait` | 待機していた技、または再回避が反応する | `side`、`source`（`reserved` 待機・`again` 再回避）、`slot`（再回避は `null`）、`skill`（見出しと同じ形） |
| `strike` | 一連の攻撃の始まり | `side`、`dice` 打つ順の番号、`rolls` その出目、`hard` 敗者の強硬攻撃か |
| `blow` | 1打。`evade` が続かなければ的中 | `die`、`roll`、`power`、`restored` 強硬で復帰、`reused` ダイス再使用 |
| `evade` | 直前の打への回避 | `rolls`、`power` 回避の威力、`evaded` 避けたか、`lost` 割れたダイス |
| `damage` | ダメージ1件 | `target`、`source`、`amount` 算出値、`absorbed` バリアの吸収、`hp_after`、`barrier_after` |
| `status` | 状態異常の値が変わる | `target`、`name`、`value_after` |
| `buff` | バフが付く・増える・消える | `target`、`name` 表示名、`gained` 付いたか、`harmful` 受けた人に不利か、`amount` 付いた数（加速2など。数を持たないバフと、数が残り回数のバフ `Bu-32`〜`Bu-47` は `null`） |
| `effect` | 効果が発動した | `index` 段の `applied.fired_effects` の番号（0から）。名前と対象はそちらに持つ |
| `heal` | HPが増えた（吸収・回復・復活） | `target`、`amount`、`hp_after` |
| `enter` | 召喚された人が盤面へ出た | `target`、`hp`（出た時のHP） |
| `stop` | 戦闘不能による打ち切り | `side` 打つはずだった側、`unused` 打たなかった番号 |

- ダイスの番号は1から数える。`null` は割れたダイス、`0` は面数0で残っているダイス。真偽で存在を判定しない。
- `damage.source` は `normal`・`fissure`（亀裂）・`thorns`（荊棘）・`rupture`（破裂爆発）・`extra`（その他の追加）。
- 復帰した強硬ダイスの `roll` は0。敗者の強硬攻撃は、同じ段の2つ目の `strike`（`hard: true`）として続ける。
- 防御は、割れなくても負けても `barrier` を1回だけ出す。
- バリアはキャラの状態に1項目として持ち、ラウンド終了時に消す。
- 広域合算の `clash` は1回だけで、`lost` に負けた側の全ダイスが入る。受けた側が勝ったら `decision` で終わる。
- 画面は出来事を順に再生するだけで、勝敗やHPを計算しない。盤面の再生・チャットの記録・詳細の窓は、どれも `exchange` と `applied` だけから作る。
- FPとMPの変化も `status` に入れる（`name` は `FP`・`MP`）。凝魔・蓄力は仕組みはバフだが、数を持つ状態として `status` に入れる（派生した物は「凝魔-血漿」「蓄力-誘爆」の名前）。
- `buff` に入れないもの：凝魔・蓄力、亀裂の期限別の内訳（`Bu-Fissure`）、パッシブが付けた分、再回避の印（`Bu-05`）。数が減っただけの時と、期間だけが延びた時も出さない。
- `harmful` は、バフ図鑑の `effect.category` が `debuff` か、値で決まるバフのうち下げる側（`manager/buffs/value_driven.py` の `HARMFUL_BUFF_IDS`）か、受ける状態異常を増やすバフ（震盪）なら真。
- 効果で起きた出来事（`effect`・`status`・`buff`・`barrier`・`heal`・`damage`）には、効果の `timing`（`HIT`・`WIN` など。被弾の反応は `ON_DAMAGE`、的中の確定は `HIT_CONFIRMED`）を付ける。効果によらない変化には付けない。
- 名前のある効果のダメージ（出血氾濫・破裂爆発など）には `name` を付け、同じ名前の `effect` と結び付ける。
- 段の `actor_visuals` は、その段の2人と、出来事に出てくる人の見た目（`id`・`name`・`type`・`image`・`post`・`maxHp`）。`post` は解決開始時に覚えた並びの番号（`resolve.posts`）で、途中で出た人は出た時の番号。倒れて盤面からいなくなっても、途中参加の画面で描ける。
- 出来事には、対決している2人以外の値の変化も入る。`hp_after` などは変化後の値なので、`start` にいない人もそのまま再生できる。

**見本と照合**　見本は計算だけの記録なので `opening` を持たない（アプリが付ける）。`node scripts/battle_sim/fixtures.cjs` が、シミュレーターから次の2つを `tests/fixtures/multi_dice/` へ書き出す。

| ファイル | 中身 |
|---|---|
| `samples.json` | 名前付きの見本。演出の制作と、[検討メモ](../projects/battle_rules/multi_dice_match.md)の照合例の両方に使う |
| `cases.json` | 種を固定した乱数の対決。計算の照合だけに使う |

どちらも1件に、条件（`input`）・振った出目を順に並べた配列（`rolls`）・解決記録（`steps`）・終了時の状態（`final`）を持つ。`tests/test_clash_engine.py` は、同じ条件と出目を `clash_engine` に入れ、記録と状態が一致するかを調べる。テストの実行にNodeを必要としない。`tests/test_multi_dice_fixtures.py` は、記録だけを順に再生して終了時の状態に着くか、威力と残ったダイスのつじつまが合うかを調べる。

広域の見本は、対象ごとの計算を順につないで作る。回数制限の共有と戦慄の1回だけの消費は見本に含めず、`tests/test_mass_clash.py` で確かめる。

## 12. イベント（固定）

以下を固定イベントとして採用する。

Client→Server:
- battle_round_request_start
- battle_intent_preview
- battle_intent_commit
- battle_intent_uncommit
- battle_intent_change_skill
- battle_intent_change_target
- battle_resolve_confirm（GM専用）
- battle_resolve_start
- battle_resolve_flow_control（進行役専用）
- battle_resolve_flow_claim_request

Server→Client:
- battle_round_started
- battle_state_updated
- battle_resolve_ready
- battle_phase_changed
- battle_resolve_trace_appended
- battle_resolve_presentation_updated
- battle_round_finished
- battle_error

payload例（このまま貼る）:

[Client→Server]
battle_round_request_start:
{"room_id":"string","battle_id":"string","round":12}

battle_intent_preview:
{"room_id":"string","battle_id":"string","slot_id":"string","skill_id":"string|null","target":{"type":"single_slot|mass_individual|mass_summation|none","slot_id":"string|null"}}

battle_intent_commit:
{"room_id":"string","battle_id":"string","slot_id":"string","skill_id":"string","target":{"type":"single_slot|mass_individual|mass_summation","slot_id":"string|null"},"client_ts":1730000000}

battle_intent_uncommit:
{"room_id":"string","battle_id":"string","slot_id":"string"}

battle_intent_change_skill:
{"room_id":"string","battle_id":"string","slot_id":"string","skill_id":"string"}

battle_intent_change_target:
{"room_id":"string","battle_id":"string","slot_id":"string","target":{"type":"single_slot|mass_individual|mass_summation|none","slot_id":"string|null"}}

battle_resolve_confirm:
{"room_id":"string","battle_id":"string"}

battle_resolve_start:
{"room_id":"string","battle_id":"string|null"}

battle_resolve_flow_control:
{"room_id":"string","battle_id":"string","round":12,"action":"pause|resume|prev|next|skip","expected_step_index":3,"expected_revision":7}

[Server→Client]
battle_round_started (最小):
{"room_id":"string","battle_id":"string","round":12,"phase":"select","slots":{"slot_id":{"actor_id":"...","initiative":8,"index_in_actor":0,"disabled":false,"locked_target":false}},"timeline":["slot_a","slot_b"],"tiebreak":[{"initiative":7,"group":["slot_x","slot_y"],"rolls":{"slot_x":3,"slot_y":5}}]}

battle_state_updated (全量例):
{"room_id":"string","battle_id":"string","round":12,"phase":"select|resolve_mass|resolve_single","slots":{},"intents":{"slot_id":{"skill_id":"...","target":{"type":"...","slot_id":"..."},"committed":true,"tags":{"instant":false,"mass_type":null,"no_redirect":false}}},"redirects":[],"resolve_ready":false}

battle_resolve_ready:
{"room_id":"string","battle_id":"string","round":12,"phase":"select","ready":true,"required_count":4,"committed_count":4,"waiting_slots":[]}

battle_phase_changed:
{"room_id":"string","battle_id":"string","round":12,"from":"select","to":"resolve_mass"}

battle_resolve_trace_appended:
{"room_id":"string","battle_id":"string","round":12,"phase":"resolve_mass|resolve_single","trace":[{"step":1,"step_index":0,"step_total":9,"kind":"mass_individual|mass_summation|clash|one_sided|fizzle|gem_blessing_prelude","attacker_slot":"slot_a","defender_slot":"slot_b|null","target_actor_id":"char_X|null","display_label":"1-EX|1-EX2|null","exchange":{},"outcome":"attacker_win|defender_win|draw|no_effect","cost":{"mp":0,"hp":0,"fp":0},"notes":"string|null"}]}

battle_resolve_presentation_updated:
{"room_id":"string","battle_id":"string","round":12,"presentation":{"status":"playing","current_step_index":3,"step_total":9,"revision":8,"step_started_at":1730000000000,"paused_at":null,"skipped":false,"elapsed_ms":0,"controller_user_id":"...","controller_username":"gm","controller_present":true}}

battle_round_finished:
{"room_id":"string","battle_id":"string","round":12}

battle_error:
{"message":"unknown slot_id|<event> permission denied|...","slot_id":"string|null","actor_id":"string|null"}

---

## 13. 参照リンク（タイミング実行時期）
- 効果タイミングの実行時期一覧は `manuals/implemented/C01_JSON_Definition_Master.md` の
  「付録: 効果タイミング実行時期一覧（実装準拠 / 2026-02）」を参照。
- 解決フェーズ特有の運用（`RESOLVE_START` 以降）は本書の「9.1」「付録A」を参照。

---

## 付録A: 2026-02 実装反映（解決フェーズ演出・同期・ログ）

### A-1. 解決タイミングの運用確定
- `RESOLVE_START` は解決演出開始直後に実行し、事前ネタバレとなるダメージ/状態変化ログは出力しない。
- 各 timing の順序は §8.7 と §9.1 を参照。
- `RESOLVE_END` は全処理表示完了後に実行し、まとめログ送信と `round_end` 遷移を行う。

### A-2. 解決フェーズ演出仕様（進行役と同期）
- 全ての段を盤面の上で再生する。見せ方と時間の配り方の正本は[E01 §8.3](E01_Visual_Battle_Architecture.md)。
- マッチ成立時のみ双方スキルを表示する。一方攻撃時は防御側スキルを表示せず、結果は「一方攻撃」とし、勝利表記は使わない。
- 表示は自動で進む。段の終わりに着いたら、進行役の端末が次へ進める。止める・前後へ送る・飛ばす操作も進行役だけが持ち、全参加者の画面に効く。
- 不発は舞台に出さず、チャットの記録だけにする。
- チャットの記録は、その段を見終えて次へ移る時に出す。

### A-3. 表示件数とトレース整合
- `resolve trace` は実処理単位（マッチ/一方攻撃/広域）で1件を原則とする。
- 攻撃側/防御側起点の重複記録で同一処理を二重カウントしない。
- 表示カウンタは、宝石の加護の前置きと不発を除いた件数で数える。

### A-4. ダメージ表示・ログ表示
- 画面の勝敗・威力・ダメージ・ダイスは `exchange` だけから出す。
- ダメージ集計は `ダイス由来`（通常ダメージ）と `効果由来` を分離表示し、効果名ごとの内訳を出す（例: `亀裂`, `破裂爆発`）。
- 内訳表示は対象名の重複列挙を避け、受けた合計値と内訳を優先する。
- チャットログは段の `exchange` と `applied` から作る（`manager/battle/exchange_log.py`）。1行目に組と勝敗と合計ダメージ、続く行に衝突・打・ダメージの内訳・付いた状態・発動した効果を書く。

### A-7. Resolve開始・同期運用
- Resolve開始時に `resolve_snapshot_intents` を固定化し、Resolve中は snapshot を参照する。
- `battle_resolve_ready` は「全 required slot が commit 済み」を通知するが、開始権限は GM のみ。
- `battle_error` は unknown slot / 権限不足 / phase不一致 などの拒否理由を返す。

## 付録B: 2026-03 UI表示仕様追補

本追補は、Manual14 の UI 改善実装を Select/Resolve の恒常仕様として固定するためのものである。

### B.1 スロット表示

- Select/Resolve 中のスロット番号バッジは、トークン本体の上側に退避表示する。
- スロット番号は状態異常アイコン帯と重ならない位置を優先し、トークン右上アイコンより上に置く。
- スロット番号は矢印の始点・終点に隠れてはならない。

### B.2 矢印表示

- Select 中の矢印は「宣言先の可視化」が目的であり、数字の可読性を阻害しないことを優先する。
- 形・色・敵の狙いの出し分けは [E01 §4.4「矢印」](E01_Visual_Battle_Architecture.md)。

### B.3 タイムラインUI

- 戦闘の画面に `timeline` の一覧は出さない（計画73 73-4）。
- 内部の `timeline` データは RoundStart の整列・Resolve 順序決定に継続利用する。

### B.4 Resolve 表示

- Resolve 画面は、スクロール前提になりすぎないよう情報を圧縮して表示する。
- 勝敗、総ダメージ、内訳は下部サマリとしてまとめて表示する。
- attacker / defender の立ち絵表示を許可する。
- `tiebreak` 情報は常時一覧ではなく、現在表示中の Resolve 対象に限って補助表示する。

### B.5 フローティングテキスト

- `select / resolve_mass / resolve_single / round_end` 中は、フローティングテキストを必須表示としない。
- 戦闘開始時に一斉表示されて読解を阻害する場合は、戦闘フェーズ中のみ抑止してよい。
- 代わりに、盤面の再生（[E01 §8.3](E01_Visual_Battle_Architecture.md)）とログで結果を追えることを優先する。
- 本実装では、戦闘フェーズ中のマップ上フローティングテキストは抑止を標準とする。
- 戦闘中の追加演出は、盤面の再生の時計に合わせて出す。

---

## 2026-07 追補: redirect（§6・§7）の実装構成（events/battle/redirect_flow.py 分割）

計画書34（2026-07-08 実装完了・削除済み）により、`events/battle/common_routes.py` にあった
redirect（§6）・no_redirect（§7）の実体ロジックを `events/battle/redirect_flow.py` へ分割した。
**ルール・挙動・resolve trace のログ形式は分割前と同一**（全既存テスト無修正で通過）。

### 構成

- `events/battle/redirect_flow.py`: `clear_redirect_state` / `append_redirect_record` /
  `cancel_redirect_by_no_redirect` / `try_apply_redirect` / `recalculate_redirect_state` の実体。
  `events/battle/phase_flow.py` 等と同じ「サブモジュールは common_routes を import しない・
  依存は関数注入で受け取る」方針を踏襲する。
- `common_routes.py` 側は `_cancel_redirect_by_no_redirect` / `_try_apply_redirect` /
  `_recalculate_redirect_state` の3関数を**シグネチャそのまま**の薄いラッパーとして残す
  （`ensure_intent_for_slot_fn` / `infer_target_scope_fn` / `server_ts_fn` を注入して
  `redirect_flow` へ委譲するだけ）。`clear_redirect_state` / `append_redirect_record` は
  redirect_flow.py 内でのみ使う内部関数のため、common_routes.py 側のラッパーは置かない。

### ラッパーを残した理由（テスト契約）

- `tests/test_select_resolve_smoke.py` が `common_routes._try_apply_redirect(...)` /
  `_recalculate_redirect_state(...)` / `_cancel_redirect_by_no_redirect(...)` を
  **直接呼び出す**ため、3関数は common_routes 側に元のシグネチャのまま存在する必要がある。
- `tests/test_intent_authorization_routes.py`（importlib 隔離ロード）が
  `_recalculate_redirect_state` を monkeypatch するため、当該名は common_routes の
  モジュール属性として残す必要がある（ラッパー自体を丸ごと差し替えられれば足りるため、
  ラッパーの中身が redirect_flow への委譲であることは monkeypatch と無矛盾）。

---

## 2026-07 追補: 非行動・対象可能な戦闘オブジェクト

特殊パッシブ等から`action_slot_mode:none`が有効になった配置済み・生存中キャラクターは、通常行動スロットを生成しない。代わりに`battle_state.slots`へ`target_only:true`の対象専用アンカーを1件生成する。

- 対象専用アンカーは単体スキルの`target.slot_id`として選択できる。
- `timeline`、宣言待ち、Resolveキュー、コスト消費、PvE行動元、redirect行動元へは含めない。
- 対象専用アンカーへの攻撃は、防御intentを持たない一方攻撃として解決する。
- 死亡、未配置、離脱後は次回のスロット再構築で除去する。
- 召喚ラウンドの行動ロック中でも、非行動オブジェクトの対象専用アンカーは生成する。

内部的には対象参照用スロットを持つが、ルール表示上は「行動せず、スロットを持たない」と扱う。

実装: `manager/battle/action_slot_mode.py`、`manager/battle/select_resolve_state.py`。

### 非行動アンカーの共通表現（2026-08-16追補）

恒久非行動オブジェクトと行動チャート上の待機は、`target_only:true`、`source_disabled:true`、`status:inactive`、`initiative:null`を持つ非行動アンカーで表す。`inactive_reason`は`non_action_object`または`behavior_no_action`とする。宣言元、宣言待ち、Resolveキュー、タイムラインには含めず、攻撃対象には指定できる。

混乱・行動不能は通常スロット自体を消さず、配信ペイロード上で`source_disabled:true`と理由を付与する。Select中は該当スロットの既存intentを解除し、preview/commitをサーバーでも拒否する。Resolve中に混乱した場合は、すでに解決済みの行動へ遡及せず、未解決スロットだけを`attacker_confusion`としてスキップする。通常キャラクターが本当に使用可能スキルを持たない場合の`SYS-STRUGGLE`は従来どおり維持する。

実装: `events/battle/pve_intents.py`、`events/battle/common_routes.py`、`manager/battle/resolve_auto_mass_phase.py`、`manager/battle/resolve_auto_single_phase.py`。

## 2026-11-03 追補：宝石の加護の表示記録（計画52 PR5）

- 即時発動の消費・効果の処理が終わった後、宝石の加護タグのスキルだけ `battle_state.pending_gem_blessings` へ `{actor_id, skill_id, skill_name, round}` を積む。`skill_name` は本人のコマンドにある個人別名称を優先する。専用の即時Socket通知は作らず、従来のログ・状態同期を保つ。
- 戦闘開始時に一覧を空にし、そのラウンドに実際に使った即時発動の加護だけを先頭の `resolve.trace` へ `{kind: 'gem_blessing_prelude', step_index: 0, step: 1, timestamp, gem_blessings: [...]}` として置く。空なら段を作らない。表示専用なので判定・コスト・段終了効果・マッチログは実行しない。以降のtraceは通常の連番。前置きも共有presentationの表示対象に数える。
- 前置きは0.4秒の間の後に1件1600msを順番に再生してから通常の待ち600msへ入り、進行役の端末が次へ進める。ほかの段と同じく、止める・送る操作と途中参加の合流が効く。過去の前置きは再生しない。
- 前置きはマッチの表示番号へ数えない。
- 戦闘開始の後の即時発動は次の開始で表示する。通常のラウンド更新では一覧を持ち越し、戦闘突入・終結・戦闘リセットでは捨てる。
- 解決中の実消費時だけ `mark_gem_protect_used` から `resolve.pending_gem_uses: [{actor_id, slot_id}]` へ収録する。使用スキルに対応する解決用intentのスロットへ紐付け、広域の前払いも同じ扱いにする。該当スロットを含む実処理traceへ `gem_blessing_users: [{side: 'attacker'|'defender', actor_id, slot_id}]` として一度だけ移す。合算の参加者も個人IDを残す。札のタグや戦闘後の使用済みフラグから推測しない。
- クライアントは `gemBlessings` / `gemBlessingUsers` に正規化する。使用者一覧があるマッチだけ名前段階を700ms延長し、同期時計・舞台・プレビューの時間表を共用する。判定・コスト・即時発動の使用可否とKOの勝敗段階の延長は変えない。

## 2026-08 追補: Resolve履歴snapshotと共有presentation

Resolveの計算結果と演出位置は分離して管理する。計算結果の正本は`battle_state.resolve.trace`、卓全体の現在表示位置の正本は`battle_state.resolve.presentation`である。再入室・再読込は保存済み結果を復元するだけで、戦闘計算を再実行しない。

`battle_state_updated`は`trace_is_snapshot:true`と当該ラウンドの全`trace`を返す。クライアントは`step_index`で重複排除し、`presentation.current_step_index`より前の演出を自動再生せず現在位置へ合流する。完了ラウンドのtraceは次ラウンド開始まで保持し、過去結果は戦闘ログからも確認できる。

Select中の引き寄せ履歴は`battle_state.redirects`にのみ記録し、Resolve結果の`trace`へ混入させない。presentationの`step_total`とカーソルは、`redirect`、`redirect_cancelled_by_no_redirect`、不発（`fizzle`）を除く表示対象traceだけを数える。`current_step_index`は配列位置ではなく表示対象traceのraw `step_index`であり、除いた行を挟む場合は次の表示対象indexへ進む。

`presentation`は次を保持する。

- `round`、`status`（`idle|playing|completed`）
- `current_step_index`、`step_total`、単調増加する`revision`
- `controller_user_id`、`controller_username`、`controller_present`
- 現在の段が始まったサーバー時刻`step_started_at`。解決の計算が終わるまでは`null`で、画面は「解決中」の表示で待つ。計算を始める前に、フェーズの変更とこの状態を全員へ送り出す（`socketio.sleep`で一度譲る。譲らないと、eventletでは計算が終わるまで届かない）。譲る間もルームの進行のロックを持つので、リセット・終結・ラウンドの進行は計算の後になる。計算の間は`battle_state_updated`を送らず、終わった後に1回だけ送る（途中は、フェーズの変更・解決記録・ログ・HPの知らせだけ）
- 止めた時刻`paused_at`（動いている間は`null`）
- `skipped`。最後の段を、駒が元の場所へ帰る所から見せる

配信する時は、`elapsed_ms`（`paused_at`、なければ現在時刻から`step_started_at`を引いた長さ。計算中は`null`）を足す。端末とサーバーの時計がずれていても合うよう、クライアントは`step_started_at`を読まず、`revision`が変わった時に「受け取った時刻 − `elapsed_ms`」を段の始まりにする。途中参加・再接続・停止中も同じ式で合流する。

`battle_resolve_flow_control`は`room_id`、`battle_id`、`round`、`action`、`expected_step_index`、`expected_revision`を必要とする。在室中の進行役から届き、すべてが現在値と一致した要求だけを一度受理する。遅延・重複・非進行役・効果のない要求は状態を変更せず、要求元へ最新presentationを返す。受理時はroom全体へ`battle_resolve_presentation_updated`を配信するため、全員の表示位置は同じになる。

| `action` | 動き |
|---|---|
| `pause` / `resume` | 止める・再開する。再開時は、止めていた長さだけ`step_started_at`をずらす |
| `next` | 次の段の頭へ。最後の段なら`completed` |
| `prev` | 段が始まって1.25秒を過ぎていれば今の段の頭へ、それより前なら一つ前の段へ |
| `skip` | 最後の段の、駒が帰る所へ（`skipped`）。もう一度で`completed` |

止めている間に送った時は、送った先の頭で止まったままにする。前へ戻っても戦闘の計算はやり直さず、チャットの記録も一度しか出さない。

宣言操作権と演出進行権は別権限である。Resolveを開始したGMが進行役となる。別のGMは`battle_resolve_flow_claim_request`で明示的に引き継げる。引き継いでも、表示の位置と停止中かどうかは変わらない。

最後の段の次へ進むとサーバーが`completed`を確定し、ラウンド終了処理を一度だけ実行する。クライアントのローカル再生完了をラウンド終了の根拠にしない。traceが0件の場合はResolve計算直後に同じ完了処理へ進む。

解決の計算が完了すると、使わずに終わった枠も含め、ルームの行動順の各枠を処理済み（`acted=true`）にする。ラウンド終了処理は、ラウンドが始まっていない（`round` が0）ときは拒否する。行動可能なキャラに未行動の枠が一つでもある場合は、そのキャラ名を示して拒否する。行動順に枠を持たないキャラ（PvEで待機のみの敵、ラウンドの途中で戦闘不能から戻ったキャラなど）は、ラウンドの途中で枠を足せないため終了を妨げない。盤外、戦闘不能、逃走、混乱による行動不能、次ラウンドまで行動できないキャラ、行動枠が無効のキャラは判定から外す。

実装: `manager/battle/resolve_presentation.py`、`events/battle/resolve_presentation_routes.py`、`events/battle/phase_flow.py`、`static/js/battle/duel/flow.js`。

## 宣言の任意計測

`battle_intent_preview` / `battle_intent_commit` は、調査時だけ `_intent_perf_id`（英数字・ハイフン・アンダースコア、16〜64文字）を受け付ける。通常の要求は従来どおり処理し、計測用ACK・配信メタデータを追加しない。

有効なIDがある要求では、処理終了時のACKに `intent_perf` として `id`・`handler_ms`・`stages_ms`・`state_emitted` を返す。redirect再計算・ready確認・状態配信構築/送信の時間を各区間で計測する。いずれもサーバーの単調時計による経過時間で、ACK自体のシリアライズ・送信時間は含まない。

その要求が直接発行した `battle_state_updated` の最上位へ `_intent_perf: {id}` を付ける。要求IDだけを持つ一時メタデータで、ルーム・intent・DBには保存しない。共有ルーム内の他端末にも届くが、計測元だけが自身の要求IDに対応付ける。認可・検証・順序・revision・解決移行は変更しない。拒否時は既存エラーを維持し、ACKの `state_emitted: false` を成功した画面反映とは扱わない。内部例外はそのまま例外として扱う。

手順と測れる範囲は[宣言の応答計測](../operations/intent_performance_measurement.md)を参照。

## 固定スキル定義の解析を評価内で共有する

`evaluate_skill_access` は、対象スキルの固定ルールを1回の評価内で一度だけ抽出・正規化し、タグ・基礎コスト・分類参照・制約適用で共有する。同じ評価で取得したskill referenceと制約一覧を追加コスト計算にも渡す。使用可否の結果や正規化結果を評価の外へ保持しない。別スロット・別キャラ・次の呼出しでは改めて評価する。

マスターの直接costリストをrule内costより優先する契約、instant・宝石の加護の早期拒否、invalid rule・制約エラーの拒否順序、block時にも返す実効コスト、マッチする制約IDと順序を維持する。定義解析の失敗はタグによる早期拒否の後、従来の厳密検証位置で処理する。外部から呼ぶ `build_skill_reference` と `get_effective_skill_cost` の公開引数・返却形式も維持する。

評価ごとに新しい返却値を作り、前の返却値を編集しても次の評価とマスターへ影響させない。別スキルの宝石の加護の確定状況は従来どおり別途確認する。通知回数・owner参照・保存・演出はこの変更では扱わない。

## 確定確認内のルーム状態参照

必須宣言スロットを求める `_required_slots` は、呼出しごとにルーム状態を一度取得し、同じ走査中の各actor行動可否へ渡す。行動可否の判定は取得済み状態を入力とする。次の呼出しでは状態を再取得し、HP・配置・撤退・行動不能・PvE/PvPの変更を再評価する。状態や判定結果を呼出しの外へキャッシュしない。

無効枠・対象専用枠の除外、行動不能actorのintent削除、確定済みinstantの除外、PvEでスキル未設定の敵枠を除外する順序を維持する。操作受付の在室・宣言操作権・スキル利用可否・対象検証は省略しない。`get_room_state` の所有者更新や通常の呼出し側も変更しない。

ready判定前後の状態通知、全員確定時のready通知、保存、revision、解決開始の権限とタイミングはこの変更では扱わない。二重配信と更新順序の整理は別の変更とする。

## 宣言確定後の状態配信とready通知

`battle_intent_commit` は既存の認可・対象検証・スキル利用可否検証・intent更新とredirect再計算の後、必須枠とready情報を更新し、整理後の戦闘状態を1回配信する。行動不能actorのintent削除も配信前に終える。未確定枠が残る場合も、この最新のready情報と状態を1回配信する。

必須枠が1つ以上あり、readyがfalseからtrueへ変わった場合だけ、状態配信の後に `battle_resolve_ready` を1回送る。既にreadyの場合は状態更新のみ。必須0枠はready=falseとして配信し、ready通知は送らない。readyは解決開始ではなく、GM等による既存の解決開始要求と認可は維持する。

この処理は `_publish_intent_commit_state` に集約する。更新前のready情報を含む最初の状態通知は廃止する。preview・uncommit・解決開始前後の配信は対象外。revision・コスト・保存・DB rollback処理は変更しない。ready計算や配信が例外で失敗した場合は、readyの成功通知を出さず、要求した接続へ `battle_error`（「宣言の確定を反映できませんでした。もう一度確定してください。」）を送り、最新の戦闘状態を1回送り直して画面を合わせる（送り直しも失敗したらログだけ残す）。intent更新は巻き戻さない。確定はコストを消費しないので、同じ確定をもう一度送っても処理は重ならない（OPS-COMMIT-ERROR-NOTIFY、2026-11-23）。

確定処理中に別の処理等でselect以外へ変わった場合は、ready計算を行わず最新状態を1回返す。旧経路の最初の状態通知で行っていた同期を保ち、ready通知や解決開始を追加しない。これはスレッド・eventletでのすべての並行動作を保証するものではない。

ready計算（`_refresh_resolve_ready`）は、必須枠を数え終えた時点でフェーズを確かめ直す。数えている間（ルーム状態の取得など）に解決開始などでselect以外へ変わっていたら、`resolve_ready`・`resolve_ready_info` を書き込まず、readyでない結果を返す。確定処理はこの場合ready通知を送らず、最新状態を1回返す。preview・uncommit・スキルや対象の変更から呼ぶ場合も同じ（OPS-READY-PHASE-RACE、2026-11-23）。

## 敵行動パターンの配置

配置時に編成の指定パターンまたはユニットの既定パターンを敵の `flags.behavior_profile` へ写す。Select で使うのは配置済みキャラクターの定義。味方にはパターンを写さない。

# 敵のスキルの非公開と予告での公開（計画66 PR66-3）

敵側の宣言が PvE の自動選択または手動操作で確定すると、そのスキルをキャラクターの `hidden_skills` から外す。選び直したスキルは確定時に公開し、取り消しで公開済みのスキルを再び隠すことはない。使用不能や対象不在で取り消された自動宣言は公開しない。公開後のキャラクター状態はルームに配信し、確定時に参加中のユーザーへ出会いを記録する。

## 戦況予測（計画63 PR63-3）

`battle_match_odds` は在室のSocketだけが呼べる読み取り専用の要求。`{room_id,battle_id,slot_id,target_slot_id,skill_ids}`（候補IDは100件まで）を受け、ackに`{odds:{候補ID:{advantage,win_rate,has_excluded_effects}}}`を返す。値・相手スキル・分布・除外理由は受け渡さない。非在室、battle_id不一致、select以外、不正なスロットや形は`{error}`。存在しないルーム/戦闘を新規作成せず、メモリの状態だけを読む。

現在の宣言を写し、予告のある枠を確定した場合として既存のキュー・競合判定を適用する。候補は最後に確定した宣言として扱い、§6 の引き寄せを同じ関数で当てる（速い側が相手を狙うと、相手が別の人を狙っていてもマッチを奪える。2026-11-26 修正。以前は引き寄せを入れず、奪えるマッチで札が出なかった）。対決するかは、解決と共通の `reaction_slots.py` の `match_partner`・`mass_partner`・`select_reaction` で決める。広域を指定した技には、その広域との予測を出す（合算は衝突1回）。広域を使う側には、相手が複数いるため出さない。待機した防御・回避が反応する場合も含む。全体・自己対象・マッチ不可、未配置・無効な枠、不発になる防御・回避どうしは計算しない。キャラの値はサーバーのルームの状態なので、演習場のAPIの入力の大きさの上限（文字列2048字など）は掛けない（全スキルを持つデバッグ用キャラのパレットは上限を超える）。候補ごとの計算失敗は飛ばし、戦闘を中断させない。飛ばした候補があれば、件数と最初の3件の理由を1行の警告ログに残す。結果は要求元だけへ返し、保存・ログ・HP・宣言を変更しない。

勝率の計算は[B01 の「1段の勝率」](B01_Skill_Logic_Core.md#1段の勝率と演習場計画74)を参照。

## バフの誘発効果の実行順（計画35 PR35-12）

一方攻撃で相手のスキル情報を参照するときも、相手がその解決でスキルを使っていなければ相手のバフは誘発しない。

- 単体・マッチ・広域で既存のスキルタイミングを使う。同じタイミングのスキル効果を先に評価し、行動者のバフを続けて処理する。解決トレースにはバフ名と対象・結果を記録する。
- ラウンド開始は予約効果の後、行動順を作る前。ラウンド終了はそのキャラのスキルの終了時効果の後、出血・持続の更新の前。宣言の有無にかかわらず、配置済みの生存者を処理する。
- 撃破効果は HP が戦闘不能の境界を越えたとき、既存の対象の死亡時効果の後に実行する。戦況予測では誘発を実行せず、除外として表示する。
- 簡易シミュレーターは解決とラウンド終了を共通の処理で実行する。戦闘突入と行動順を組む前のラウンド開始処理は通らない。
