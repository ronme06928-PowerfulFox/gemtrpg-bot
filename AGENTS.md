# AGENTS.md

このリポジトリを編集する AI エージェント（Codex / Claude Code など）および開発者向けの共通ルール。
**作業前に必ず一読し、コミット前に該当チェックを通すこと。**


これは個人用アプリであり、開発中のPJのため後方互換やデータ移行は行わず、常に理想的かつKISSなコードに書き換えて下さい。開発は以下のサイクルで行って下さい

1. 資料を更新する。常に開発は資料ファーストで先に資料を更新して矛盾や古い情報が無いことを確認して下さい

2. テストを書く。TDDで進めてください。

3. 最小実装する。

4. 不要コード、資料矛盾がないか最終確認する。

**ユーザーへの返答・報告・質問は、常に日本語で書く。** 作業途中の進捗の一言、選択肢やボタンの文言、作業一覧の項目名も含む。長い作業の途中で英語に切り替えない。


## 計画77　立ち絵の工房（キャラメーカー）

この作業を再開するときは [作業引き継ぎ](scripts/maker77/README.md) を先に読む。過去の会話や計画書の通読は不要。工房の本体は `static/portrait_maker/`、原画と検査は `scripts/maker77/`。原画を替えたら `python scripts/maker77/build_parts.py` で配布用の画像を作り直す。工房の JS・CSS を直したら `npm run build` で版の印を付ける。区切りごとに引き継ぎの現在地・検証結果・次の作業を更新する。

## プロジェクト概要

- ジェムリアTRPG用ダイスボット。**Flask + Flask-SocketIO**（リアルタイム）。
- 永続化は **PostgreSQL**（本番 Render）/ ローカルは SQLite。画像は **Cloudinary**、マスターデータ7種類は **アプリDB** が正本（空DBへの初回取り込みはJSONキャッシュ）。
- デプロイ: **main へ push すると Render が自動デプロイ**（Render は Python 環境で **Node を持たない**）。main への push は本番反映と同じなので、エージェントは commit / push をユーザーの指示があるときだけ行う。
- バックエンド主要: `app.py`（ルート/起動）, `manager/`（ロジック層）, `events/`（Socket ハンドラ）, `models.py`。

## フロントエンド JS は必ずビルドする（最重要）

`static/index.html` は個別の JS/CSS ではなく **バンドル成果物**のみを読み込む:
`static/dist/app.bundle.js`（クラシックスクリプト連結）, `static/dist/battle.bundle.js`（`battle/index.js` の ES モジュールツリー）, `static/dist/app.bundle.css`（`styles.css` の `@import` を全インライン化）。

**ルール:**
1. JS/CSS の編集対象は **必ず `static/js/` と `static/css/`（および `static/styles.css`）のソース**。`static/dist/` の成果物は直接編集しない（ビルドで上書きされる）。
2. `static/js/*` や `static/css/*`・`styles.css` を編集したら **`npm run build` を実行**してから起動・確認・コミットする。実行しないとブラウザに反映されず、リポジトリ上でソースと成果物が不整合になる。ビルドは `index.html` の `?v=` も成果物のハッシュで書き換える。
3. ビルド成果物 `static/dist/*`（`.map` 含む）は **リポジトリにコミットする**（Render に Node が無いため）。`node_modules/` は `.gitignore` 済み。
4. **新しいクラシック JS** は `scripts/build_frontend.mjs` の `CLASSIC_SCRIPTS` 配列に依存順で追加する（ここがバンドル順の単一の正）。`index.html` に個別の `<script>` タグを書かない（バンドルと二重読み込みになり、トップレベル宣言が衝突する）。CSS の新モジュールは従来どおり `static/styles.css` に `@import` を追加すればよい（ビルドが自動でインライン化する）。
5. 連結バンドルはグローバルスコープ共有方式を保つため **識別子の mangling は無効**（空白/構文圧縮のみ）。グローバル名（`window.X` や トップレベル関数）に依存するコードは安全。
6. `static/mobile/` はバンドル対象外。モバイル版は開発停止中で `/mobile` とそのアセット配信も止めているため、編集依頼が来たら着手前にユーザーへ確認する。
7. 演出の一覧は `npm run gallery` で `/_local/fx_gallery/fx_gallery.html` を作る。本番のバンドルには入らない。
8. 演出の試作の見比べ用HTMLは `npm run fx-proto` で作る（宝石の加護と戦闘の終わり、`/_local/fx_proto/pr5_proto.html`）。本番のバンドルには入らない。
9. マスターデータの管理画面の見比べ用HTMLは `npm run catalog-preview` で `/_local/catalog_preview/catalog_preview.html`（計画60 の管理画面の試作）と `/_local/catalog_preview/ui_revision.html`（見やすさの改修、計画60 PR60-16〜19）を作る。PR60-19 の試作は `node scripts/catalog_preview/pr19/build.mjs` で `/_local/catalog_preview/pr19/compare.html` を作る（本物の管理画面のコードを、本物の API の返事を写した偽物のサーバーで動かす）。PR60-21 の試作は `node scripts/catalog_preview/pr21/build.mjs` で作り、`python scripts/catalog_preview/pr21/serve.py` を動かして `http://127.0.0.1:8766/` で見る（威力の計算は本物）。PR60-22 の試作は `node scripts/catalog_preview/pr22/build.mjs` で `/_local/catalog_preview/pr22/index.html` を作る（`?as=author` で制作者の見え方）。PR60-24 の試作は `node scripts/catalog_preview/pr24/build.mjs` で `/_local/catalog_preview/pr24/index.html` を作り、作った文章が元の効果に戻るかを `node scripts/catalog_preview/pr24/measure.mjs` で数える。管理画面の使い方ページの試作は、`python scripts/catalog_preview/help/shots.py --db <写しのDB>` で本物のアプリから写真を撮り（同じ写しを `python app.py --db` で起動したアプリが要る）、`node scripts/catalog_preview/help/build.mjs` で `/_local/catalog_preview/help/index.html` を作る。本番のバンドルには入らない。
10. メインメニューと専用の管理画面（権限・密度・配色）の試作は `node scripts/ui_layout_proto/build.mjs` で `/_local/ui_layout_proto/index.html` を作る（UI 基盤計画 §7.2）。本番のバンドルには入らない。
11. ルームと戦闘の夜色と金の試作は `node scripts/ui_room_night_proto/build.mjs` で `/_local/ui_room_night_proto/index.html` を作る（UI 基盤計画 §7.4）。実アプリの撮影は `scripts/ui_room_night_proto/README.md` を参照。本番のバンドルには入らない。
12. ルームの試作の第3回（大理石の白の窓・宝飾の台座の飾り・操作ボタンの色分け）は `node scripts/ui_room_proto3/build.mjs` で `/_local/ui_room_proto3/index.html` を作る（UI 基盤計画 §7.4 論点7〜9）。本物の素材と `common_ui.css` を使った見本の画面で、アプリは起動しない。本番のバンドルには入らない。
13. 図鑑の見た目の試作は `node scripts/encyclopedia_proto/build.mjs` で `/_local/encyclopedia_proto/index.html` を作る（E02 の「図鑑の画面」の元になった、第6回で固めた形）。標本箱の扉と同寸の背表紙、3冊一組のスキルの区画、影絵の小物、用語の章別目次と耳を遊ぶ人と GM の両方で試せる単体HTML。`node scripts/encyclopedia_proto/check.mjs --shots` で両方の表示を検査・撮影する。本番のバンドルには入らない。
14. ホロウデータと「淵の夜」の試作は `node scripts/hollow_data_proto/build.mjs` で `/_local/hollow_data_proto/index.html` を作る（計画35 PR35-2）。本番のバンドルには入らない。
15. Tier・固定階の編集画面の試作は `node scripts/hollow_tier_proto/build.mjs` で `/_local/hollow_tier_proto/index.html` を作る（計画35 PR35-4）。本番のバンドルには入らない。
16. ダンジョン入口とホロウの部屋一覧の試作は `node scripts/dungeon_proto/build.mjs` で `/_local/dungeon_proto/index.html` を作る（計画35 PR35-5）。本番のバンドルには入らない。
17. ホロウの部屋の操作盤（パーティ・参加者・参加コードの窓）の試作は `node scripts/hollow_party_proto/build.mjs` で `/_local/hollow_party_proto/index.html` を作る（計画35 PR35-6）。本番のバンドルには入らない。
18. ホロウの地図の画面（地図の見せ方と、地図と戦闘の画面の切り替え）の試作は `node scripts/hollow_map_proto/build.mjs` で `/_local/hollow_map_proto/index.html` を作る（計画35 PR35-9）。本番のバンドルには入らない。
19. マップの選択とパーティメンバーの追加の窓の試作は `node scripts/hollow_map_select_proto/build.mjs` で `/_local/hollow_map_select_proto/index.html` を作る（計画35 PR35-11）。本番のバンドルには入らない。
20. 淵遺物の窓・戦闘の報酬・虚夢変転の試作は `node scripts/hollow_relic_proto/build.mjs` で `/_local/hollow_relic_proto/index.html` を作る（計画35 PR35-14）。本番のバンドルには入らない。
21. 魔素だまり・宝箱・町・キャンプの画面とホロウデータのイベントのタブの試作は `node scripts/hollow_event_proto/build.mjs` で `/_local/hollow_event_proto/index.html` を作る（計画35 PR35-16）。本番のバンドルには入らない。
22. 推薦ピンの試作は `node scripts/hollow_pin_proto/build.mjs` で `/_local/hollow_pin_proto/index.html` を作る（計画35 PR35-18）。本番のバンドルには入らない。
23. ホロウの仕上げ（未踏の段の霧・50F のクリアと封鎖・右の列の状態の帯）の試作は `node scripts/hollow_finish_proto/build.mjs` で `/_local/hollow_finish_proto/index.html` を作る（計画35 PR35-19）。本番のバンドルには入らない。
24. 核片と行商人（店・通常戦闘の後の核片・精鋭の報酬の見送り・地図の行商人のマス）の試作は `node scripts/hollow_shop_proto/build.mjs` で `/_local/hollow_shop_proto/index.html` を作る（計画35 §4.10）。本番のバンドルには入らない。
25. 戦闘の盤面の試作（音源の試作が終わるまで残す。本番の仕様は E01）は `node scripts/battle_board_proto/build.mjs` で `/_local/battle_board_proto/index.html`（対決）と同じ場所の `declare.html`（矢印と手札の宣言、第7回）・`hand.html`（6対6の奥行きの陣形と手札、拡大と視点移動、人物へ寄るキャラ詳細、敵の矢印の切り替え、第15回）・`play.html`（第33回の特殊宣言（`?party=special`）・PvP表示（`?party=pvp`）・第37回の戦闘準備（`?party=prep`、GMとプレイヤーの入れ替え）・第31回の編成変化は `?party=shift`。第30回の陣形とボス戦は `?party=boss` は獣王単独、`?party=escort` は護衛付き、`?party=swarm` は4対10。`?tone=night` で夜色の手札。解決は第38回の複数ダイスの再生で、`?party=dice` が連撃の見本。第40回の攻撃の種類は `?party=arts`、遠隔のカメラは `?party=range`。第43回の緩急は「間」か `?pace=even` で均等と比べる。`?review=1` はラウンドの終わりに点検用の記録の窓を出す。仮の音は先に `python scripts/sound_lab/board/build.py` で書き出す）を作る。第33回の試遊はその後 `.venv\Scripts\python.exe scripts/battle_board_proto/serve.py` で `http://127.0.0.1:8773/` を開く。攻撃の絵は本番の `static/js/battle/duel/attacks.js` を読む。本番のバンドルには入らない。
26. 間隔の段階（現行・8段階・8段階＋強弱）の試作は `node scripts/ui_spacing_proto/build.mjs` で `/_local/ui_spacing_proto/index.html` を作る（UI 基盤計画 §7.7）。本番のバンドルには入らない。
27. 効果文を①②ごとに括る表示の試作は `node scripts/skill_effect_proto/build.mjs` で `/_local/skill_effect_proto/index.html` を作る（計画74）。本番のバンドルには入らない。
28. GMとプレイヤーの戦闘準備の画面の試作は `node scripts/battle_prep_proto/build.mjs` で `/_local/battle_prep_proto/index.html` を作る（計画73 第47回）。陣形・駒・行動チャートの編集画面は本物のコードを組み込む。本番のバンドルには入らない。
29. 戦闘の音の試聴は `python scripts/sound_lab/listen/serve.py` を動かして `http://127.0.0.1:8774/` で行う（計画55）。記録した1ラウンドを本番のコードで流し、`_local/sound_lab/plans/<案>/` の音と切り替える。本番のバンドルには入らない。

```bash
# JS 編集後
npm install   # 初回のみ（esbuild 取得）
npm run build
```

## 文字コード / 文字化け対策（CONTRIBUTING.md と同一）

- 全テキストファイルは **UTF-8（BOM なし）**。既知の文字化けマーカー文字を含めない。
- Python でファイル書き込み時は `encoding="utf-8"`、PowerShell では `-Encoding utf8`。
- 外部コマンド出力をエンコーディング未確認のままソースへ保存しない。
- コミット前チェック:

```bash
python scripts/check_text_encoding.py
python scripts/check_mojibake_markers.py
```

CI と pre-commit（`.pre-commit-config.yaml`）でも自動実行され、違反は fail する。

## 行末・インデント（`.gitattributes` / `.editorconfig`）

- コード（`.py .js .html .css .json .md .yml .yaml`）は **LF**。`.bat .cmd .ps1` は **CRLF**。
- インデント: Python = スペース4 / JS・HTML・CSS・JSON 等 = スペース2。
- 最終改行を入れる、行末空白を除去する。

## Python モジュール行数制限

- 1 ファイル **1500 行以内**（`tests/test_python_module_size_guard.py` が強制）。
- 超過時は分割する。やむを得ず一時的に許容する場合のみ同テストの `LEGACY_FILE_CEILINGS` に登録（現在は空）。

## テスト

```bash
pytest -q
```

`save_specific_room_state` 等の保存系はテストでモックされる前提。ルーム/戦闘ロジックを変更したら関連テストを通すこと。

全件テストは通常2分を超える。エージェントが `pytest -q` を実行する場合は、コマンド実行のタイムアウトを **300秒以上** に指定すること。

## ローカル実行

```bash
python app.py        # 開発サーバ (127.0.0.1:5000, async_mode=threading)
python app.py --pull    # 本番の公開APIからマスターデータ7種類を手元へ取得
python scripts/hollow_playtest.py  # 手元でホロウを1人で試遊（Windows はリポジトリの一番上の ホロウの試遊.cmd）
```

本番は gunicorn + eventlet（`gunicorn_config.py`, worker=1）。`/healthz` はスピンダウン防止/死活監視用の軽量エンドポイント。

## 手元のDBを守る（エージェント向け・最重要）

手元の `instance/gemtrpg.db` はユーザーのデータ。エージェントは開かない（起動・確認・スクリプト・テストのどれでも）。起動時の移行が走ると元に戻せない。

- 確認用のアプリは、DB の写しを `--db` で指して起動する。カレントのフォルダを移すやり方は使わない（相対の `sqlite:///gemtrpg.db` は読み込んだ `app.py` の `instance/` に解決されるので、カレントでは守れない）。

```bash
python app.py --db _local/agent_db/gemtrpg.db   # 無ければ空のDBを作り、マスターデータはJSONキャッシュから取り込む
```

- スクリプトから `create_app` を呼ぶときは、環境変数 `GEMTRPG_DB=<写しのパス>` を付けるか、`config={"SQLALCHEMY_DATABASE_URI": ...}` で写しを指す。
- 写しは `_local/agent_db/` に置き、確認が済んだら消す。手元の DB から写しを作るときは、ファイルを読んでコピーするだけにする（`sqlite3` で手元の DB に書き込まない）。
- `.claude/launch.json` の `gemtrpg` は `_local/agent_db/gemtrpg.db` を使う。手元の DB で起動する設定を足さない。
- 仕組みの蓋：エージェントのプロセス（環境変数 `CLAUDECODE`・`AI_AGENT`・`CODEX_` で始まる名前のどれか）から手元の DB を開こうとすると、接続の時点でエラーになる（`manager/local_db_guard.py`）。止まったら写しを指し直す。ユーザー専用の解除 `GEMTRPG_ALLOW_LOCAL_DB=1` をエージェントは使わない。
- もう一つの蓋：手元の DB で起動するたび、移行の前に `instance/backups/` へ写しを取る（新しい3つを残す）。

## 効果のコードの置き場所

- スキル・バフ・遺物・アイテムの効果のコードは、[B01 の「効果のコードの置き場所」](manuals/implemented/B01_Skill_Logic_Core.md#効果のコードの置き場所repo-effect-layout)の表に従って置く。新しい効果の種類は `manager/battle/effect_handlers/`、バフは `manager/buffs/`、アイテムは `manager/items/`。
- バフの効果はまず DB の `effect` に書き、DB の書式で書けないときだけコードに書く。遺物は `HBu-` のバフとして作る。
- `manager/` の一番上に効果のファイルを作らない。`plugins/` を作り直さない。何でも入れの `utils.py` を作らず、共通の処理も役割の名前が付いたモジュール（ステータスの読み書きは `manager/status.py` など）に置く。`sys.modules.get(...)` で循環を避ける遅延読み込みを足さない。
- `tests/test_effect_layout_guard.py` がこの形を検査する。落ちたら検査を緩めず、置き場所を直す。

## 状態管理・永続化の注意

- ルーム状態の真実は **メモリ上の `active_room_states`**。DB はその永続化。
- `save_specific_room_state` は **デバウンス**（約2秒）して書き込みを集約する。即時の DB 反映を前提にしたコードを書かないこと（読み取りはメモリ優先なので整合する）。
- worker=1 / eventlet のため、重い同期処理はイベントループ全体をブロックする点に注意。

## マスターデータ管理画面の使い方

- 管理画面を直したら、使い方ページ（`static/help/master_data.html`）と写真（`static/help/master_data/`）も直す。
- 確認用の DB の写しを `python app.py --db <写し>` で起動し、`python scripts/catalog_preview/help/shots.py --db <同じ写し> --publish` で撮り直す。`static/help/master_data/` に出力された写真の切り出し範囲を確認する。

## 確認用の出力の片付け

マニュアル・動画・アプリのアニメーションなどの確認で作る画像・PDF・MP4の部品・ソースの写しは、ストレージを大きく使う。作ること自体はかまわないが、作業の区切り（コミット・push、段階の完了、確認の完了）ごとに整理する。

- 使い捨ての出力は、Git管理外の決まった置き場（本は `typst_manual/_local/`、動画は `typst_manual/動画/out/` と `typst_manual/動画/_local/`、演出の一覧は `/_local/fx_gallery/`、演出の試作は `/_local/fx_proto/`、管理画面の見本は `/_local/catalog_preview/`、プリセットの画面の試作は `/_local/preset_preview/`）か、エージェント自身の一時フォルダに出す。
- 残すのは、組み直し・作り直しに必要なもの（`typst_manual/_local/fonts/`、動画の声キャッシュなど）と、再開の目印になる最新の1点だけ。確認が済んだ画像や古い段階の写しは消す。
- 消す前に中身を確かめる。Gitにない唯一の成果物はリポジトリへ移してから消し、何を消して何を残したかを報告する。
- 別の作業者（セッション）が使っている出力は、その作業者が片付ける。
- `_local/playtest/` はユーザーの試遊の記録なので、エージェントは片付けで消さない。
- 繰り返し使う検査は使い捨てにせず `scripts/` に置く（例：`scripts/check_ruby_clearance.py`）。

## 素材・アイコンとコミットの手引き

- 外の素材（アイコン・音・フォント）を使う時や、小さなアイコンを作る時は、先に [素材の探し方とアイコンの作り方](manuals/asset_and_icon_guide.md) を読む。大きさの確認は `python scripts/icon_lab/sheet.py <SVG>...`。
- 作業フォルダに別の作業の未コミットの変更がある時は、[自分の分だけをコミットする手順](manuals/operations/shared_checkout_commit.md) に従う。

## ドキュメント（manuals/）

- `manuals/implemented/` の仕様書は **A〜F 系統のファイルで管理**する（詳細は `manuals/README.md`）。
- 実装済み内容を追記するときは既存の系統ファイルへ節を追加する。`implemented/` に番号付きファイルを新規作成しない。
- `manuals/planned/` は未実装の計画のみ。実装完了後は計画書を削除し内容を系統ファイルへ統合する。
- アプリの基盤整備・安定運用は、番号付きの機能計画とは別に `manuals/projects/app_foundation/` の常設プロジェクトで管理する。入口は同フォルダの `README.md`。個別課題の完了後もプロジェクトを残し、実装済み仕様は既存のA〜F系統、運用手順は `manuals/operations/` に反映する。
