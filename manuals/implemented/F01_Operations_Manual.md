<!-- 旧: 14 / 16 / 21 を統合 (2026-05-09) -->

# 運用マニュアル

**最終更新日**: 2026-11-10（計画60 PR60-15：残る4種類の管理画面）
**系統**: F — 運用
**統合元**: 14_GM_Buff_Item_Operations_Spec / 16_Manual_Update_Protocol / 21_Render_Deploy_Operations / 26_Account_Auth_Plan

---

## 本書の構成

GMが画面で行う手順は[A02](A02_GM_Creator_Manual.md)を入口にする。本書はAPI・権限境界・永続化・管理者運用の仕様を保持する。公開操作ガイドへの編集対象と内部限定の範囲は[計画46の出典・不足台帳](../planned/46_Publication_Source_Inventory.md)§17を参照。

| 保持先 | 内容・利用者 |
| --- | --- |
| Part 1 | バフ・状態・アイテム操作の内部契約。画面手順はA02 §3.2 |
| Part 1-B | GM PIN・マスターキー・アプリ管理者・初回セットアップ（内部管理） |
| Part 1-C | 画像の検証・公開範囲・Cloudinary運用。画面手順はA02 §1.4 |
| Part 2 | マニュアル更新プロトコル・改善案（内部制作） |
| Part 3 | Renderデプロイ・依存管理（内部運用） |
| Part 4〜6 | Socket認証・アーキテクチャ・アカウント/ルーム権限（内部仕様） |
| Part 7〜8 | 保存・ログ保全・サーバーダイス（内部仕様） |
| Part 9 | 持ちキャラAPI・投入・成果反映・成長。操作はA01 §5／A02 §2.5 |
| Part 11 | 管理者用の資産回収・所有権移譲・完全バックアップ |
| Part 12 | DB正本・環境間移送の仕様・旧JSON救済。画面手順はA02 §4.3 |
| Part 13 | 一時退出・再入室の同期仕様。操作はA02 §2.5・§3.4 |
| Part 14 | 説明動画の制作仕様・台本・検証記録。制作手順はtypst_manual/動画/README.md |

既存のPart番号は参照を保つため維持する。アプリ管理者・デプロイ・API仕様を、公開GM編の通常セッション手順へ混在させない。

---

# Part 1: GMバフ・アイテム操作仕様

**最終更新日**: 2026-05-02
**対象バージョン**: Current
**関連フェーズ**: Phase A（認可強化）/ Phase B（GM API）/ Phase C（GM UI）

## 1. 本書の目的

セッション進行中に GM が行う以下の操作について、実装済み仕様を一箇所に固定する。

- 任意キャラクターへのバフ/デバフ付与
- 任意キャラクターからのバフ/デバフ解除
- 任意キャラクターのアイテム個数増減（付与/没収）
- 既存イベントの認可強化（所有者 or GM）

## 2. 実装済み範囲

## 2.1 Phase A: 認可強化

- `request_state_update`
  更新対象キャラに対して `所有者 or GM` のサーバー側チェックを実施。
- `request_use_item`
  `payload.user_id` で指定されたキャラに対して `所有者 or GM` を必須化。

## 2.2 Phase B: GM API

- `request_gm_apply_buff`
- `request_gm_remove_buff`
- `request_gm_adjust_item`

いずれもサーバー側でルームGMとして認証済みの `attribute == "GM"` を必須とし、反映後は状態同期を行う。
`attribute == "GM"` は、ルームGM PIN、マスターキー、またはアプリ管理者のGM入室によってサーバー側で付与されたものだけを信用する。

## 2.3 Phase C: GM UI

`static/js/action_dock.js` のクイック編集に GM 専用パネルを実装。

- バフ付与フォーム（`buff_id`, `lasting`, `delay`, `count`）
- バフ解除フォーム（付与済み一覧から選択）
- アイテム増減フォーム（`item_id`, `delta`）
- 状態付与フォーム（`request_gm_apply_state`。GMの在室・状態名・スタック量・継続Rをサーバーで検証）

加えて、バフ付与フォーム上部に各入力値の意味を表示するヘルプ行を追加済み。簡易編集の対象は配置済み・HP1以上で、期限切れの召喚体ではないキャラクターに限る。

サーバーの拒否通知はバフ/状態/解除が`gm_buff_error`、アイテム増減が`item_adjust_error`だが、現行`static/js`には受信ハンドラーがない。パネルは送信直後に「送信: …」を表示するだけで、成功・失敗を示さない。ログの付与/解除/増減記録と同期後の値で確認する。エラー表示の追加は別のアプリ修正であり、計画46では行わない。

## 3. GM UI 入力ルール（確定）

画面の操作順は[A02 §3.2](A02_GM_Creator_Manual.md#32-バフ状態アイテムを調整する)へ集約する。以下は送受信フィールドの契約である。

## 3.1 バフ付与欄の意味

- `buff_id`: `Bu-xx` 形式のID（必須）
- `lasting`: 効果が継続するラウンド数
- `delay`: 効果が有効化されるまでの待機ラウンド数
- `count`: スタック数/使用回数系バフ向けの任意値

## 3.2 解除欄

- 現在 `special_buffs` に存在するエントリから選択して解除する。
- 解除要求は `buff_id` のみ送る（Phase3仕様）。

## 3.3 アイテム増減欄

- `delta > 0`: 付与
- `delta < 0`: 没収
- `delta == 0`: 不正入力として拒否

## 4. API仕様（運用視点）

## 4.1 `request_gm_apply_buff`

入力:

- `room`
- `target_id`
- `buff_id`（必須）
- `lasting`（省略時はサーバー側既定）
- `delay`（省略時はサーバー側既定）
- `count`（任意）

動作:

- `buff_id` から名称解決して付与する。
- `buff_name` 単独指定は受理しない（エラー）。
- 付与後は `broadcast_state_update` で同期。

## 4.2 `request_gm_remove_buff`

入力:

- `room`
- `target_id`
- `buff_id`（必須）

動作:

- `buff_id` が一致するエントリのみ解除対象とする。
- `buff_name` ベース解除は行わない。

## 4.3 `request_gm_adjust_item`

入力:

- `room`
- `target_id`
- `item_id`
- `delta`

動作:

- 正負で増減を分岐（付与/没収）。
- 在庫不足など失敗時はエラーを返して反映しない。

## 5. `buff_name` で動的バフは使えるか

結論: **使えない（Phase3）**。
2026-05-02 以降、`buff_name` 単独指定は受理しない。
バフ付与/解除は `buff_id` 指定が必須。

運用上の注意:

- 一部のシステム特殊処理は `buff_id` 依存で分岐するため、常に `buff_id` を指定すること。
- `count` の意味はバフごとに異なるため、汎用UIでは「任意の追加値」として扱う。

## 6. 既存マニュアルとの関係

- 操作全体の導線は `A02_GM_Creator_Manual.md` を正とする。
- データ定義の詳細は `C01_JSON_Definition_Master.md` を正とする。
- 本書は「GM運用時のバフ/アイテム操作」に限定した確定仕様。

---

# Part 1-B: GM PIN / アプリ管理者権限運用

**最終更新日**: 2026-07-20
**対象**: ルームGM認証、マスターキー、ユーザー管理権限、Render環境変数

## 1. 権限の分離

| 権限 | 範囲 | 主な用途 |
|---|---|---|
| ルームロール（owner/gm/player） | 入室中の特定ルーム | 戦闘進行、代理操作、GM専用Socket/API |
| 制作者（`is_catalog_author`） | アプリ全体 | マスターデータの下書き作成・申請用。承認はアプリ管理者のみ |
| アプリ管理者権限（`is_app_admin`） | アプリ全体 | ユーザー管理、全ルームへの入室、ルームのowner相当操作 |

通常ユーザーのルームロールはDB上のメンバーシップ（`room_members`テーブル）が正本。アプリ管理者は、実際の`Room.owner_id`やmembershipを書き換えず、権限判定時だけ全ルームの仮想ownerとして扱う。非公開・募集締切ルームもロビーに表示され、参加コードやGM PINなしでGM相当として入室できる。ルーム設定、参加コード、メンバー管理、owner移譲、削除もowner相当で実行できる。ただしメンバーのGM付与/解除・除名・owner移譲はAPIのみで、現行画面から呼ぶ入口はない。playerのGM PIN入室はgm membershipへの昇格で、退出しても自動で戻らない。

## 2. ルームGM PIN

練習用ルーム（PR63-4）はPIN・DBのRoomMemberを使わず、メモリの登録簿の所有者だけをGMとする。通常のルームと同じ保存・一覧には載せない。詳細は末尾の「保存しない練習用のルーム」。

- ルーム作成時、4桁数字のGM PINを必須入力する。
- GM PINは平文保存せず、ハッシュとして `rooms.gm_pin_hash` に保存する。
- プレイヤーとして入室する場合、PIN入力は不要。
- GMとして入室する場合（または gm membership 取得のため）、4桁GM PINまたは8桁マスターキーを入力する。
- GM PINは参加コードとは別の秘密値であり、用途を混用しない。

## 3. マスターキー

マスターキーは8桁数字で、環境変数 `GM_MASTER_KEY` から読み込む。

用途:

- 任意ルームへのGM入室（GM PIN代替）
- 最初のアプリ管理者を `/api/admin/set_user_management_admin` で付与する（初回セットアップ）
- ルーム削除
- アプリ管理者権限の付与/解除

未設定、または8桁数字以外の場合、マスターキー機能は無効として扱う。

## 4. ユーザー管理

- ユーザー管理画面の一覧/詳細は **アプリ管理者のみ** 閲覧できる。
- 削除/所有権譲渡はアプリ管理者のみ実行できる。
- パスワードリセット用ワンタイムコード発行はアプリ管理者のみ実行できる（`POST /api/admin/issue_login_code`）。
- 制作者の印は `users.is_catalog_author`（既定false）。指名・解除はアプリ管理者だけが `POST /api/admin/set_catalog_author` の `{user_id, enabled: 真偽値}` で行う。ログイン・復帰・セッション確認の `is_catalog_author` は管理者もtrueとする。ユーザー一覧の印は保存された指名の値を返す。
- 管理者権限は `users.is_app_admin` に保存され、半永続的に保持される。
- ルームGMロールはユーザー管理操作の根拠にしない。
- ユーザー情報変更モーダルには、8桁マスターキーを入力して自分自身へユーザー管理権限を付与する導線を表示する。キーは保存せず、`POST /api/admin/set_user_management_admin` の検証にのみ使う。

## カタログ管理HTTP API（計画60 PR60-4・PR60-7・PR60-10）

管理用APIはすべてセッション認証が必要です。種類は `glossary`・`buff`・`skill` です。権限はDBの現在の制作者・アプリ管理者の印で判定します。下書きの書き換え・申請・取り下げは、制作者である作成者かアプリ管理者に限ります。一般ユーザーには下書きの中身を返しません。管理画面はロビーの「マスターデータ」です。操作は[E02 Part 15](E02_UI_Component_Specs.md)を参照してください。

| メソッド・パス | 権限 | 入力・返却 |
|---|---|---|
| GET `/api/catalog/skill/text_references` | ログイン全員 | `{summon_refs}`。現在の召喚のID・名前・持続・タグだけを返す（文章の名前解決用） |
| GET `/api/catalog/<kind>` | ログイン全員 | `{kind, entries}`。制作者・管理者には `drafts` も返す |
| GET `/api/catalog/<kind>/<entry_id>/history` | ログイン全員 | `{history}`。版・操作・実行者・日時・中身 |
| GET `/api/catalog/<kind>/<entry_id>/references` | ログイン全員 | `{references, outgoing}`。参照元と参照先をそれぞれ `kind`・`entry_id`・`display_name`・`path` の配列で返す。公開版の関連用語と文章内の用語リンク、バフの `buff_id`・`buff_name`、その他の種類の ID に一致する値・キーを照合する。非公開ユニットの参照元は制作者・アプリ管理者に表示する |
| POST `/api/catalog/<kind>/drafts` | 制作者・管理者 | `{target_id}` で既存の写し、`{}` で新規（スキルは `{id_prefix: "Ps"}` などが必須）。既存下書きがあればそれを返す |
| POST `/api/catalog/<kind>/inspect` | 制作者・管理者 | `{payload, entry_id?, id_prefix?}` の入力を申請と同じ規則で検査して `{problems}` を返す。新規スキルの敵カテゴリは `id_prefix` で判定する。DB は変更しない |
| PUT `/api/catalog/drafts/<id>` | 制作者である作成者・管理者 | `{payload: {...}}`。未完成の保存も可。承認待ちは409、却下後の編集でdraftへ戻る |
| POST `/api/catalog/drafts/<id>/submit` | 制作者である作成者・管理者 | 検査後にpendingへ |
| DELETE `/api/catalog/drafts/<id>` | 制作者である作成者・管理者 | 取り下げて `{id, withdrawn: true}` |
| POST `/api/catalog/drafts/<id>/approve` | 管理者 | 新規は `{entry_id}` 必須。公開版を返す |
| POST `/api/catalog/drafts/<id>/reject` | 管理者 | `{reason}` 必須。却下後の下書きを返す |
| POST `/api/catalog/<kind>/<entry_id>/deprecate` | 管理者 | `{deprecated: true/false}`。変更後の公開版 |
| POST `/api/catalog/<kind>/<entry_id>/restore` | 管理者 | `{revision: 正の整数}`。復元で版を進めた公開版 |
| GET `/api/catalog/<kind>/next_id` | 管理者 | `{entry_id}`。廃止分も含む公開IDの最大番号+1（空なら用語W-00、バフBu-00）。スキルは `?prefix=Ps` などが必須 |

公開版は `id, kind, entry_id, payload, revision, deprecated, updated_by, updated_by_name, updated_at`。下書きは `id, kind, target_id, payload, status, base_revision, created_by, created_by_name, reject_reason, created_at, updated_at, submitted_at, problems`。履歴は実行者ID・名前を `actor_user_id, actor_user_name` として返します。削除済みのユーザー名はNULL、日時はUTCのISO 8601です。作成以外の下書き操作は変更後の下書きを直接返します。

未認証401、権限不足403、未知の種類・ID・下書き404、版・状態・IDの競合409、入力の検査失敗422です。409・422は `{error, errors: {項目名: 理由}}` を返します。保存処理は `manager/catalog/repository.py` を呼び、成功した公開・廃止変更・復元の後だけ全接続へ `catalog_updated`（`{kind, entry_id, revision}`）を送ります。用語ではルームログを追加しません。用語図鑑は通知を受けるとすぐ公開API `/api/get_glossary_data` から読み直し、読み終わるまでは古い中身を表示し続けます。公開APIは引き続き認証不要です。

### 変更をまとめて取り込む（2026-12-22）

何十件ものマスターデータを、1つのファイルから同時に直す手段。流れは「直す内容を書く → 写しのDBで検査 → 管理画面で前後を見比べて公開」。AIエージェントはファイルを作るところまでを受け持ち、本番への公開はアプリ管理者が画面で行う。画面は [E02「変更の取り込み」](E02_UI_Component_Specs.md#変更の取り込み2026-12-22)。処理は `manager/catalog/change_set.py`。

ファイルの形（JSON）：

```json
{
  "format": "gemtrpg-catalog-changes-v1",
  "title": "連撃スキルの第1陣",
  "note": "全体の説明（任意）",
  "entries": [
    {"kind": "skill", "entry_id": "Mp-09", "reason": "三連にする",
     "fields": {"基礎威力": {"before": "6", "after": "1"}}},
    {"kind": "buff", "entry_id": "Bu-70", "payload": {"name": "新しいバフ"}},
    {"kind": "skill", "entry_id": "E-06", "deprecated": {"before": false, "after": true}}
  ]
}
```

- 既存の項目は、直す項目だけを `fields` に変更前と変更後の組で書く。書かなかった項目は本番の値を保つ。廃止の印は `deprecated` で変える。
- 新しい項目は正式IDと `payload` を書く。使われたことのあるIDは使えない。
- **変更前の値が今の公開版と違う項目は止める。** ファイルを作った後に本番で直された物を上書きしない。版番号ではなく中身で比べるので、手元と本番で版が違っても使える。
- 下書きが残っている項目、バフの内部名の変更も止める。
- 検査は、ファイルの変更を全部当てた後の状態で、承認と同じ規則で行う。同じファイルに入れた新しいバフをスキルから参照できる。
- **全部公開するか、1件も公開しないか。** 1件でも問題があれば公開しない。画面で外してから公開する。
- 公開した束は `catalog_change_sets` に、項目ごとの前後の版番号と一緒に残る。取り消しは全項目を前の版の中身へ戻し（履歴は `restore`）、新しく作った項目は廃止にする。公開後に1件でも直されていれば取り消しを止め、該当のIDを示す。
- 同じ項目を2つの束で直さない。後の束を取り消しても版番号が進むため、先の束を取り消せなくなる。取り消した中身も承認と同じ規則で検査するので、規則が変わるコードと一緒に公開した束は、コードを先に戻してから取り消す。
- 取り消した束の中の新しい項目のIDは使用済みになるため、同じファイルは再び使えない。変更だけの束は使える。

手元のコマンド（`scripts/catalog_changes.py`）：

```bash
python app.py --pull                                   # 変更前の値を本番に合わせる（ユーザーが行う）
python scripts/catalog_changes.py make edits.json -o changes.json
python scripts/catalog_changes.py check changes.json --db _local/agent_db/copy.db
python scripts/catalog_changes.py apply changes.json --db _local/agent_db/copy.db   # 写しで試遊するとき
python scripts/catalog_changes.py cache changes.json   # 公開前の変更を、開発中のブランチの data/cache へ先に入れる
```

`make` に渡す `edits.json` は `{"title", "note", "skill": {"Mp-09": {"reason", "fields": {"基礎威力": "1"}}}, "buff": {"Bu-70": {"payload": {...}}}}` の形で、変更後の値だけを書く。変更前の値は `data/cache/` から補う。スキルのチャットパレットが定型どおりなら、威力や名前に合わせて自動で作り直す。`check` は写しのDBを変えず、問題があれば終了コード1で終わる。

| メソッド・パス | 権限 | 入力・返却 |
|---|---|---|
| POST `/api/catalog/changes/preview` | 管理者 | `{package}`。`{title, note, entries}` を返す。各項目に変更前後の中身・`errors`・`warnings`。DB は変更しない |
| POST `/api/catalog/changes/confirm` | 管理者 | `{package}`。全件を1つのトランザクションで公開し、束の記録を返す。問題があれば422 |
| GET `/api/catalog/changes` | 管理者 | `{changes}`。新しい順の束の記録 |
| POST `/api/catalog/changes/<id>/undo` | 管理者 | 束ごと前の版へ戻す。取り消し済み・公開後の変更があれば409 |

公開と取り消しの後は、変わった種類ごとに `catalog_updated`（`{kind}`）を1回送る。

### 本番の公開データを手元へ取り込む（計画60 PR60-9）

`python app.py --pull` は本番の公開APIから用語・バフ・スキル・アイテム・特殊パッシブ・輝化スキル・召喚テンプレートを取得し、`data/cache/`の対応する7つのキャッシュを書き換えます。既定の取得先は `https://gemtrpg-diceapp.onrender.com`。別の環境を読む場合は環境変数 `CATALOG_PULL_BASE_URL` にURLを指定します。公開APIだけを読み、認証情報や本番への書き込みは使いません。

本番側のマスターデータ7種類を直したあと、手元のシミュレーター・lint・確認スクリプトを使う前や、キャッシュをコミットする前に実行してください。`--update` とSheets取得は廃止済みです。`--pull` 自体はcommit・push・HTTPサーバーの起動を行いません。Render上（環境変数 `RENDER` がある場合）では通信や書き換え前に拒否します。

7種類すべてのHTTP応答とJSONの形を確認してから書き換えます。取得・検査で1つでも失敗すると既存ファイルとDBを保って終了コード1で終わります。通常のファイル反映・DB保存の例外もロールバックします。ファイルの復元自体が権限などで妨げられた場合は、元データの退避ファイルを残してその場所をエラーに示します。7種類の公開DBは取得した内容へ入れ替え、廃止の印も反映します。中身か廃止の印が変わった行だけ版を進め、`action='import'` の履歴を残します（画面では「取り込み」と表示）。同じ中身の行は版も履歴も増やしません。既存履歴と下書きは消しません。版はローカルの履歴から進めるため、既存下書きの元の版は自動で合わせず、古い下書きは承認時に競合になります。本番の版番号・履歴は公開APIの対象外です。スキルは特記処理のJSON文字列を保存用オブジェクトへ変換します。公開APIに含まれるシステムスキル（`SYS-STRUGGLE` など、IDが `SYS-` で始まるもの）はコードが正本で起動時に辞書へ足されるため、ファイル・DBには写しません。DBが空のときの初回取り込みは、キャッシュの廃止の印（`deprecated`）も読みます。

### スキルのDB読み込み（計画60 PR60-10）

起動時は用語・バフを準備したうえで、スキルDBが空ならキャッシュの通常スキル138件を取り込み、共有辞書に公開版とコード定義のSYS-スキルを読み込む。Sheetsからスキルを再取得する経路は削除する。残る4種類もDBから読み、`--update`・Sheets取得・Googleサービスアカウント鍵は不要。単独のlint・シミュレーターなどは引き続きキャッシュを読む。

伏せたパッシブ（D01「伏せたパッシブとラウンドの進行」）がある本番では、公開APIはログインしていない取得に中身を返さない（`X-Gemtrpg-Redacted: 1`）。`--pull` はその応答でも止まらず、伏せた分だけ手元のキャッシュの版で補う（2026-11-23）。

- 特殊パッシブ：応答に無い手元のパッシブを残す。
- スキル（特記処理に `REVEAL_PASSIVE` を含む行）・召喚テンプレート（`hidden_passive_count` を持つ行）：手元の版を残す。手元の版を同じ規則で伏せた形が応答と違うとき（本番で直した）と、手元に無いとき（本番で新しく作った）は、その行を写せなかったと表示する。新しい行は取り込まない。
- 伏せたパッシブを使うユニットはもともと `--pull` の対象外。本番の完全な控えは DB のバックアップで取る。

`--pull`はスキルもDBの入れ替え対象にし、JSON文字列の特記処理を保存用オブジェクトへ変換する。SYS-はファイル・DBとも対象外。変わっていない行は版を進めず、既存履歴・下書きを残す。catalog_drafts.id_prefixは起動時の既存列追加処理で用意する。POST /api/catalog/skill/draftsの新規作成ではid_prefixを必須にし、GET /api/catalog/skill/next_id?prefix=Psはカテゴリ別に採番する。下書きJSONにはid_prefixとproblemsを返す。

Sheetsからの最後の取り込みとキャッシュの一致確認は、PR60-14着手前に旧`--update`で行い、差分なしを確かめた（2026-11-09）。以後は本番DBを公開API経由の`--pull`で取り込む。

スキル専用画面の新規チャットパレット生成は自身の仮IDを使うため、新規承認では自身の仮IDを正式IDへ変換してから検査する（PR60-11）。他の下書きへの仮ID参照は公開不可のまま。効果スキーマAPIは説明文と同じ対象の言い換え表 `target_labels` も返す。

### バフのDB正本化（計画60 PR60-7）

起動時は用語→バフ→スキル→アイテム→特殊パッシブ→輝化スキル→召喚テンプレートの順に、各公開DBが空の場合だけ種類別キャッシュから初回取り込みし、共有辞書へ読み込みます。Sheetsからの取得と`--update`はありません。キャッシュの更新は`--pull`で行います。

単独の `python scripts/skill_catalog_tool.py lint` も、バフ辞書が未準備ならDBから読み込みます。空のDBは同じ初回取り込みを行います。HTTPサーバーやほかの種類の再取得は起動せず、初期化の出力は標準エラーへ出して `--json` の標準出力を保ちます。

下書きの `problems` は申請段階の検査結果 `[{level: "error"|"warning", field, message}]` です。保存は未完成でも成功します。申請は形と用語参照の欠落、承認はさらに未公開の仮IDで422となり、廃止用語の参照はwarningだけで止めません。バフの内部名は重複・公開後の変更を拒否します。参照一覧はバフについてスキル（JSON文字列の特記処理を含む）・アイテム・特殊パッシブ・輝化スキルの `buff_id` と内部名に一致する `buff_name` を検索します。プリセットは検索しません。

バフの公開・廃止変更・復元も `catalog_updated` を送ります。ルームログや表示通知は追加せず、ブラウザは `/api/get_buff_data` を再検証して読み直し、成功まで以前の `window.buffCatalogData` を保ちます。用語・バフの管理画面はロビーのマスターデータから開きます（PR60-8）。

## 5. Render環境変数

Renderでは、以下を環境変数として設定する。

| 変数 | 要否 | 内容 |
|---|---|---|
| `SECRET_KEY` | 必須 | Flaskセッション署名用。GMマスターキーとは別。 |
| `DATABASE_URL` | 必須 | PostgreSQL URL。未設定/非PGは起動失敗（fail-fast）。`postgres://`・`postgresql://`・`postgresql+<ドライバ>://` のいずれでもよく、起動時に導入済みドライバ用の `postgresql+psycopg2://` へ正規化する。 |
| `CORS_ORIGINS` | 必須 | 許可Origin。例: `https://gemtrpg-diceapp.onrender.com` |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | 必須 | 画像アップロード |
| `GM_MASTER_KEY` | 任意 | 8桁数字のマスターキー。未設定ならマスターキー無効。 |
| `PORT` | 環境から指定 | Gunicornの待受ポート。未指定時は10000。 |
| `RENDER` | 環境判定 | 存在するとRenderとしてeventlet・PostgreSQL設定を選ぶ。ローカル開発では設定しない。 |
| `ACCOUNT_DISABLE_NAME_ONLY_LOGIN` | 推奨 | `1` で名前だけログイン（旧 `/api/entry`）を無効化。本番では必ず `1`。 |

`CORS_ORIGINS` はOriginだけを指定し、末尾スラッシュは付けない。フロントとAPI/Socketは同一オリジンで配信（Flask+WhiteNoise）。`SameSite=Lax` + Cookie認証でSocket connectが成立する。

---

## 6. 初回の管理者設定と責務

旧A02 §1.2・§1.3の内部運用は本Partへ集約する。最初のアカウントを登録後、`/api/admin/set_user_management_admin`でマスターキーを検証して自分へアプリ管理者権限を付与し、以後のユーザー管理を担当する。`SECRET_KEY`と`GM_MASTER_KEY`は別の値である。

ワンタイムコードは10文字・発行から15分間有効・5回失敗で失効し、実値は発行時だけ表示される。アプリ管理者権限の付与/解除にはマスターキーが必要で、GM入室だけを根拠にユーザー管理を許可しない。ルーム・資産の一括所有権移譲とユーザー削除はPart 11も参照する。

---

# Part 1-C: 画像アップロード運用

**最終更新日**: 2026-05-30

**対象**: 画像ピッカー、`/api/upload_image`、Cloudinary連携、画像レジストリ、使用量の見張り

## 1. 基本方針

画像ピッカーは送信前に画像を整える。サーバーは受け取ったファイルを検証したうえでCloudinaryへ送信する。クライアントの形式指定は選択の補助であり、サーバーの許可判定は以下のとおり。

Cloudinaryへ送信する前に、次をすべて満たす必要がある。

| 項目 | 許可内容 |
|---|---|
| サイズ | 10MB以下 |
| 拡張子 | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` |
| MIMEタイプ | `image/png`, `image/jpeg`, `image/gif`, `image/webp` |
| ファイル内容 | 先頭シグネチャがMIMEタイプと一致すること |

SVGは許可しない。ブラウザ上で能動的コンテンツを含みうるため、通常の立ち絵・背景画像用途ではPNG/JPEG/GIF/WebPへ変換してから使う。

## 2. 利用手順

画像ピッカーの登録・選択手順は[A02 §1.4](A02_GM_Creator_Manual.md#14-画像を登録選択する)を参照する。以下には画像検証・公開範囲・環境依存の運用仕様を保持する。

背景画像として使う場合も、同じ検証を通過した画像だけが登録される。

## 2.1 公開範囲

画像の公開範囲は `public` と `gm` の2種類。

| 公開範囲 | 表示対象 | 用途 |
|---|---|---|
| `public` | 通常プレイヤーとGM | 一般の立ち絵、背景、共有素材 |
| `gm` | GMとして入室中のユーザーのみ | 敵立ち絵、秘匿NPC、事前準備用の背景 |

GM専用画像は、アップロード者本人であってもプレイヤー状態では一覧に表示されない。ルームGM PIN、マスターキー、またはアプリ管理者権限でGMとして入室している場合だけ、画像一覧に表示される。

アップロード時に `visibility=gm` が送られても、サーバー側でGM状態でなければ `public` として登録する。公開範囲の最終判定はクライアントではなくサーバー側で行う。

## 3. エラー時の確認

アップロードに失敗した場合は、次の順番で確認する。

1. ファイルサイズが10MBを超えていないか。
2. 拡張子が `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` のいずれかか。
3. ファイルの実体と拡張子が一致しているか。
4. SVG、PDF、テキスト、拡張子だけ画像に変えたファイルを送っていないか。
5. Cloudinary環境変数が本番環境で正しく設定されているか。

サーバー側検証で拒否された場合はHTTP 400を返し、Cloudinaryへは送信しない。Cloudinary側または通信で失敗した場合は、Cloudinary送信後のエラーとして扱う。

## 4. 実装上の確認箇所

- アップロード入口: `app.py` の `/api/upload_image`
- 検証ロジック: `manager/image_upload_validation.py`
- 登録処理: `manager/image_manager.py` の `register_image`
- 公開範囲フィルタ: `manager/image_manager.py` の `get_images`
- DBモデル: `models.py` の `ImageRegistry`
- 回帰テスト: `tests/test_image_upload_validation.py`
- GM専用画像の回帰テスト: `tests/test_image_visibility.py`

機能改修時は、最低限 `pytest -q tests/test_image_upload_validation.py tests/test_image_visibility.py` を実行する。アップロード仕様を変える場合は、許可拡張子、MIMEタイプ、サイズ上限、シグネチャ検証、GM専用画像の表示境界テストも同時に更新する。

## 5. Render / 本番運用

Renderでは、画像アップロード機能の利用にCloudinaryの環境変数が必要になる。

| 環境変数 | 内容 |
|---|---|
| `CLOUDINARY_CLOUD_NAME` | Cloudinaryのクラウド名 |
| `CLOUDINARY_API_KEY` | Cloudinary APIキー |
| `CLOUDINARY_API_SECRET` | Cloudinary APIシークレット |

これらが未設定の場合、画像検証を通過してもCloudinary送信で失敗する。公開環境で画像アップロードを使う場合は、デプロイ前にRenderのEnvironmentで3項目を確認する。

ルールブックの配布URL（2026-10-23）：`/manuals/rulebook.pdf`（基本ルールブック）と `/manuals/guide.pdf`（セッション操作ガイド）は、各冊子の `typst_manual/<冊子>/main.pdf` をそのまま返す。ログインは不要。Discordには、この2つのURLを一度だけ案内する。URLは版が変わっても同じなので、`Cache-Control: no-cache` を付けて、ブラウザが毎回新しい版を確かめるようにする（`/static/` の1年キャッシュは使わない）。保存するときのファイル名は「ジェムリアTRPG_<書名>.pdf」。本の版を上げて push すると、Renderのデプロイで中身が新しい版に変わる。UptimeRobotが5分ごとにアクセスしているため、無料プランの停止（15分アクセスがないと止まる）は起きない。

---

## 6. 画像の使用量

アプリ管理者用の `GET /api/admin/image_usage` は [Cloudinary Admin API の usage](https://cloudinary.com/documentation/admin_api#get_product_environment_usage_details) を日付指定なしで1回呼ぶ。ユーザー管理を開いたときだけ取得し、保存や定期取得は行わない。無料枠では転送・変換の集計は直近30日間、保存量は現時点の値。 [Cloudinary の集計期間](https://cloudinary.com/documentation/developer_onboarding_faq_credits#how_the_30_day_window_works)

- 成功時は `available: true`、`credits`（`usage`・`limit`・`percent`）、`breakdown`（`storage`・`bandwidth`・`transformations` ごとの `usage` と `credits`）、`last_updated`、`over_half` を返す。保存・転送の単位はバイト、変換は回数。更新情報の日付・時刻の精度は Cloudinary の返却値に従う。
- 使用率は API が返す消費量と上限から計算する。使用量 ÷ 上限が 0.5 を超えたときだけ `over_half` が真になる。
- 未ログインは 401、アプリ管理者以外は 403。鍵の未設定・取得失敗・時間切れは HTTP 200 で `available: false` と短い `reason` を返す。通信にはタイムアウトを指定し、本番では取得全体を3秒で打ち切る。鍵や外部 API の例外本文は返答・ログに出さない。ユーザー一覧は独立して取得する。

---

# Part 2: マニュアル更新プロトコルと機能改善ロードマップ

最終更新: 2026-04-05
対象: 実装運用（Current）

---

## 0. 目的

この資料は次の2点を同時に満たすための運用ガイドです。

- 追加要素が増えても「大マニュアルがすぐ古くなる」問題を防ぐ
- 機能改修時に、仕様・テスト・運用手順を同時更新する

---

## 1. 現状課題（要約）

- 仕様の主語が複数（コード、テスト、manuals）に分散している
- JSON定義の許容範囲がドキュメントより実装側で先行しやすい
- 大きい統合マニュアルほど差分更新が重く、更新漏れが起きやすい

---

## 2. 推奨ドキュメント構成

運用は「3層構造」に分ける。

1. 導線層（利用者向け）
2. 仕様層（実装ルール）
3. 変更層（差分履歴）

具体案:

- 導線層: `01`, `02`, `10` を中心に「操作方法」だけを維持
- 仕様層: `09`, `14`, `15` を中心に「機械的ルール」を維持
- 変更層: 追加で `manuals/changes/` を作り、日付単位で差分記録

---

## 3. 更新ルール（Definition of Done）

機能追加・仕様変更の完了条件を固定する。

必須3点:

- コード更新
- テスト更新
- マニュアル更新

最低限更新すべきファイル:

- スキル/バフJSON仕様に触れた場合: `C01_JSON_Definition_Master.md`
- Select/Resolve挙動に触れた場合: `B03_SelectResolve_Spec.md`
- GM操作導線に触れた場合: `A02_GM_Creator_Manual.md`

---

## 4. 変更時の実務フロー（推奨）

1. 仕様変更を先に1行で宣言する
2. コードを変更する
3. 先にテストを通す
4. `15` に「何が増えたか」を追記する
5. `manuals/changes/YYYY-MM-DD_*.md` を1本追加する

`changes` ファイルの最小テンプレート:

```md
# 2026-04-05: target_scope alias update

## Added
- target_scope に same_team/opposing_team の正規化を追加

## Changed
- 同陣営対象スキルは redirect 対象外に統一

## Tests
- tests/test_target_scope_aliases.py
- tests/test_skill_target_tags.py
```

---

## 5. 機能改善提案（優先度順）

### P1: JSON定義バリデータAPI + UI

- 目的: 編集中に即時で定義ミスを検知
- 内容: `skills/buffs/radiance/passive/items/summon` の lint をAPI化
- 効果: テスト実行前にエラー原因を可視化

### P1: カタログ参照整合チェックの拡張

- 目的: `buff_id`, `skill_id`, `summon_template_id` の参照切れを防止
- 内容: 既存 `test_skill_catalog_smoke.py` を基点に他カタログにも横展開
- 効果: 運用データ更新時の事故率低下

### P2: 差分ベースのマニュアル自動生成

- 目的: 大マニュアル更新の手作業を削減
- 内容: キャッシュJSONから「キー一覧」「effect type一覧」を自動抽出して下書き生成
- 効果: 仕様書の鮮度維持

### P2: スキル/バフ定義プレビュー画面

- 目的: JSON更新の確認コスト削減
- 内容: `timing`, `target_scope`, `effects` を可視化し、実行順も表示
- 効果: 実装担当以外でもレビューしやすい

### P3: 変更影響マップ

- 目的: 変更時に関連章を漏れなく更新
- 内容: 「このeffect typeを触ると更新すべき manual/test 一覧」を自動提示
- 効果: 更新漏れ防止

---

## 6. マニュアル要約の作り方（実戦向け）

大マニュアル更新時は「全文書き換え」ではなく、章ごとの責務を固定する。

- 章A: 目的（何ができるか）
- 章B: 入力（何を設定するか）
- 章C: 実行（どう処理されるか）
- 章D: 検証（どのテストで担保するか）

この4点だけを各章に揃えると、追加要素があっても追記位置が明確になる。

---

## 7. 今回の着地点

このプロトコルに合わせて、JSON定義の大元として以下を新設済み。

- `manuals/implemented/C01_JSON_Definition_Master.md`

次アクション候補:

1. `manuals/changes/` の新設
2. `tests/` にカタログ横断lintの追加
3. JSONバリデータAPIの実装

---

# Part 3: Renderデプロイ運用手順

最終更新: 2026-10-31
状態: 実装済み・本番反映済み

---

## 1. デプロイ前に固定すべき条件
1. `schema=skill_json_rule_v2`
2. `APPLY_BUFF/REMOVE_BUFF` は `buff_id` 必須
3. 自然言語入力では `的中時` を使用（`中時/命中時` 禁止）

---

## 2. 事前チェック
1. `skills_cache.json` バックアップ
2. `buff_catalog_cache.json` バックアップ
3. 本番PostgreSQLの直近バックアップ状態を確認
4. 重要なシナリオのユニット資源は分類単位のJSONも書き出す
5. 直前安定コミットSHAの記録

---

## 3. 反映後スモーク
1. 宣言→確定が正常
2. `的中時` 付与系が正常
3. `buff_id` 付与/解除が正常
4. 特記（条件補正）が正常
5. スキル編集の「文章から作る」が読み取り・行エラー表示で動作し、JSONタブで表示内容をコピーできる

---

## 4. 監視
1. `logs/json_rule_v2_audit.jsonl` の failure 件数
2. battle_error の急増有無
3. 主要フロー（宣言/解決/ラウンド終了）

---

## 5. ロールバック条件
1. 宣言確定不能の再現
2. 特記解釈失敗の多発
3. `buff_id` 参照不整合で進行不可

---

## 6. ロールバック最小手順
1. 直前安定コミットへ戻す
2. Render再デプロイ
3. `/api/get_skill_data` と宣言フローを再確認

---

## 7. Python依存の固定と更新手順

Renderは再起動では既存ビルドを使い回すが、新規デプロイのたびに `requirements.txt` を入れ直す。未固定の依存があると、ローカルでテストしていない最新版が本番に入る（2026-10-15、SQLAlchemy 2.1.4で起動失敗）。そのため `requirements.txt` には本番に必要な依存を**間接依存まで含めて全て `==` で固定**する。

- `requirements.txt` は「直接依存」と「間接依存」の2節に分ける。間接依存は直接依存が要求するもの（greenlet、python-socketio、python-engineio、dnspython、bidict、simple-websocket など）。
- 開発専用の依存（pytest 等）は `requirements-dev.txt` に置き、`requirements.txt` には混ぜない。
- Render のビルドコマンドが `pip install -r requirements.txt` でも `render-build.sh` でも同じく効くよう、constraints ファイルは使わず `requirements.txt` 1本に書く。
- `tests/test_requirements_lock.py` が次を検証する。
  - 全行が `名前==版` で固定されている。
  - 固定値がテスト環境に入っている版と一致する。
  - 直接依存から辿れる依存（マーカーは Render と同じ Linux x86_64 / CPython 3.11 で評価）が過不足なく固定されている。

依存を上げる・追加するときの手順:

1. ローカル（`C:\Users\yharu\anaconda3\python.exe`、Python 3.11）で対象パッケージを更新する。例: `python -m pip install "Flask-SocketIO==X.Y.Z"`。
2. `python -m pip check` で依存の矛盾が無いことを確認する。
3. `requirements.txt` の直接依存を書き換え、間接依存の節を実際に入った版へ合わせる（新しく増えた依存は追加し、不要になった依存は削除する）。
4. 全件テスト `pytest -q` を通す。`tests/test_requirements_lock.py` が固定値とテスト環境の不一致・固定漏れを検出する。
5. 固定した版に Linux 向けの配布物があることを確認する（Render はビルド時にCコンパイルしない前提で運用する）。

   ```bash
   python -m pip download --no-deps --only-binary=:all: --python-version 3.11 --implementation cp --abi cp311 --platform manylinux_2_17_x86_64 --platform manylinux_2_28_x86_64 --platform any -d <空の作業ディレクトリ> -r requirements.txt
   ```

6. コミットして `main` へ push する（= 本番デプロイ）。反映後に `/healthz` と第3節のスモークを確認する。

---

## 8. 起動と接続設定

2026-10-31に、ルートの旧Render設定ガイドを現在のコードへ照合して統合した。設定の実装元は [app.py](../../app.py)、[gunicorn_config.py](../../gunicorn_config.py)、依存の正本は [requirements.txt](../../requirements.txt)。環境変数はPart 1-B §5、画像設定はPart 1-C §5を参照する。

| 項目 | 現在の指定・役割 |
|---|---|
| ビルド | `render-build.sh`は `pip install -r requirements.txt` を実行。フロントエンドはローカルでビルドした `static/dist/` を配信 |
| RenderのStart Command | `chmod +x render-start.sh; ./render-start.sh`。2026-10-31にユーザー提示の設定画面で確認 |
| `Procfile`の入口 | `gunicorn -c gunicorn_config.py app:app`。本番と同じ既定appを使う |
| `render-start.sh`の入口 | `gunicorn -c gunicorn_config.py app:app`。`app.py`側の既定appを使う |
| worker | `eventlet`・1 worker。ルーム状態をメモリに持つ現構成では、単純にworker数を増やさない |
| 時間設定 | `timeout=120`、`graceful_timeout=30`、`keepalive=5`（秒） |
| worker再起動 | `max_requests=5000`、`max_requests_jitter=50` |
| ログ | access/errorとも標準出力・標準エラー側へ出し、レベルはinfo |
| DB接続プール | `pool_pre_ping=True`、`pool_recycle=300`、`pool_size=10`、`max_overflow=20` |

`pool_pre_ping`は再利用前の接続確認、`pool_recycle`は古い接続の再利用を避けるための指定であり、トランザクション途中の切断や全DBエラーの解消を保証するものではない。

本番Renderの実際のBuild Commandは未確認。Start Commandの確認を受け、リポジトリの入口を `app:app` に統一し、未使用の `wsgi.py` を削除した。本番設定・`render-start.sh`・`app.py`・Gunicorn設定・保存処理は変更していない。ローカルでの入口検証は、本番Linux上のGunicorn起動・終了時の保存検証を代替しない。再起動時の保存・復元は[基盤課題OPS-RECOVERY](../projects/app_foundation/backlog.md)で追う。エージェントはユーザーの指示があるときだけcommit / pushを行う。

マスター等のJSONの配置（2026-10-31）: パスの正本は `manager/cache_paths.py`、保存先は `data/cache/`。スキル・アイテム・輝化・パッシブ・バフ・用語・召喚の7キャッシュを置く。旧ルート配置からの自動読込・コピーは行わない。共通の `load_json_cache(path)` は指定ファイル不在なら `None` を返し、不正JSONは例外とする。用語・バフ・スキルはDBを正本とし、このJSONは初回取り込みと本番の公開データの写し（`--pull`）に使う。その他のローダーの再取得・明示更新時の保存は従来どおり。これらのJSONを単なる一時出力として削除しない。

## 9. 障害時の確認

旧保存データの保管（2026-10-31）: 現行コードから未参照の旧ルームJSON・戦闘状態JSON・ユーザーDBは、ユーザー判断により `_local/legacy_data/2026-10-31/` へ原本のまま退避した。同フォルダはGit除外の保管先であり、出力の片付けでは削除しない。旧画像JSONはGit管理対象の [data/archive/](../../data/archive/README.md) に保管する。元の場所・サイズ・SHA-256はローカル保管先の `manifest.json`、経緯は[基盤課題の決定・結果](../projects/app_foundation/backlog.md#repo-legacy-data判断事項)を参照。現行のDBやマスターの読込先として使用しない。

旧設定ガイドには、eventlet mainloopの例外、worker異常終了、PostgreSQLのSSL切断についての過去の対応記録があった。現在も解消済みとは断定せず、再発時は次を確認する。

1. Renderのログで、発生時刻・デプロイ・再起動・対象操作と例外を対応付ける。接続情報や認証情報を資料へ転記しない。
2. 起動失敗は実Start Command、依存、環境変数を確認する。eventletのmonkey patchは `app.py` のRender分岐で実行する。
3. 応答待ち・timeoutは、HTTP計測の `[PERF]`、Socket・計算・DB処理を切り分ける。状態配信の構築・標準エンコードだけを隔離比較する場合は[ローカル計測手順](../operations/state_delivery_measurement.md)を使う。これは本番の往復・描画時間ではない。秒数やworker数の増加を先に解決策としない。
4. PostgreSQL切断はDB側の状態・接続先・接続プールと例外の発生箇所を確認する。保存失敗・復旧はPart 7と[安定運用計画](../projects/app_foundation/reliability_and_operations.md)へ進む。
5. 入室ログの表示不良は、`events/socket_main.py` の初期状態→戦闘同期→`broadcast_log`、クライアントの `state_updated` / `new_log` の受信と描画・重複判定を追う。旧説明にある「入室ログ前に短い待機を入れる」処理は現行コードにないため、待機追加を前提にしない。
6. `/healthz`はDB・外部APIへ触れない生存確認。応答200だけで保存・Socket・画像の正常性を確認したとは扱わない。

---

# Part 4: Socket イベント在室認証パターン（Plan 27 より統合・2026-06-28）

## 1. 原則

全 Socket ハンドラは、ペイロードの `room` に対して SID が在室済みかを検証する。
クロスルーム操作（在室していないルームへの書き込み/読み取り）は不可能にする。

## 2. 基本パターン

```python
from manager.room_access import is_sid_in_room

@socketio.on('any_event')
def handle_any_event(data):
    room = data.get('room')
    if not room:
        return
    if not is_sid_in_room(request.sid, room):
        emit('error', {'message': 'Not in this room'}, to=request.sid)
        return
    # 既存処理
```

## 3. GM 権限が必要なイベントの検証順序

在室チェック → GM 権限チェック の順で行う。GM 権限は `get_user_info_from_sid` 経由で membership から取得。

```python
if not is_sid_in_room(request.sid, room):
    emit('error', {'message': 'Not in this room'}, to=request.sid)
    return
user_info = get_user_info_from_sid(request.sid)
if user_info.get('attribute') != 'GM':
    emit('error', {'message': 'GM only'}, to=request.sid)
    return
```

## 4. キャラクター操作の検証順序

在室チェック → キャラ所有者チェック（`is_authorized_for_character`）の順。

`request_delete_character` と `request_update_token_scale` も移動と同じ基準で検証する。持ち主またはGMだけが実行できる。拒否時は要求元SIDだけに `character_operation_denied`（「このキャラクターを操作する権限がありません。」）を返し、キャラクター・保存状態を変更せず、更新を配信しない。存在しないキャラクターへの要求は何もしない。クライアントは移動拒否と同じ通知表示を使う（E01 §8.5）。未配置一覧のボタン表示は維持し、サーバーで毎回認可する。

## 5. 適用済みファイル（2026-06-28 実機スモーク確認済み）

| ファイル | 適用 |
|---|---|
| `events/socket_main.py` | ✅ |
| `events/socket_room_presets.py` | ✅ `_require_room_participant()` ヘルパー |
| `events/socket_exploration.py` | ✅ 判定の依頼・取り消しは GM のみ。振るのは持ち主か GM のみで、拒否時は `character_operation_denied`（E02「探索の判定」） |
| `events/battle/common_routes.py` | ✅ |
| `events/battle/duel_routes.py` | ✅ |
| `events/battle/lineup_routes.py` | ✅ 入れ替えは2人のどちらかの所有者か GM、整列とボスの指定は GM のみ。拒否時は `character_operation_denied` |
| `events/socket_char.py` | ✅（`request_deploy_character`・`request_delete_character`・`request_update_token_scale` も §4 の所有者チェック適用済み。持ち主または GM のみ。拒否時は `character_operation_denied` を本人へ返し状態を変えない） |
| `events/socket_items.py` | ✅ |

---

# Part 5: アプリ安全性・アーキテクチャ確定方針（Plan 25 より統合・2026-06-28）

*P0 実装確認済み（2026-05-31）。以下は確定した設計方針。*

| 決定 | 内容 |
|---|---|
| GM 認証方式 | ルーム作成時に GM が手入力する 4 桁 GM PIN と環境変数 `GM_MASTER_KEY`（8桁）を併用。クライアント自己申告の GM 昇格を廃止。 |
| チャット本文 | 完全テキスト表示のみ。HTML 装飾不可（XSS 対策を単純で維持しやすくするため）。 |
| 本番環境変数 | `SECRET_KEY` と `CORS_ORIGINS` は本番環境で必須。ローカル開発時のみ未設定時の緩和を許可。 |
| スキル定義キー優先順位 | `分類` > `カテゴリ` > `category` > `type`（既存 JSON の意味を保つため。B01 §10 / C01 §9 参照）。 |
| e2e テスト分離 | 通常 pytest はネットワーク依存 e2e を走らせない。`RUN_E2E=1` など明示時のみ実行。 |
| `app.py` 段階移行方針 | 一括リライトではなく、起動処理関数化 → HTTP ルート登録分離 → Socket 登録明示化 → テスト用 factory → 本番入口切替の順で段階移行する。 |

---

# Part 6: アカウント認証・ルーム権限 システム仕様（Plan 26 より統合・2026-06-28）

## 1. 設計不変条件

実装方式を選んでも変更しない原則。

1. 認証済みユーザーの正本は `session['user_id']` とDB上の `User`。
2. `username`（表示名）は認証・所有権・認可のキーにしない。
3. ルーム内権限の正本は `room_members` テーブルのmembership。Flask sessionの `attribute` を正本にしない。
4. Socket接続時に認証し、各イベントではSIDが対象ルームへ参加済みかを共通ヘルパーで検証する。
5. owner/gm/playerの変更・剥奪は、再ログインを待たず既存Socketへ反映する。
6. 未参加者向けロビーカードと参加者向けルーム状態は別DTO・別認可経路にする。
7. 短い秘密値は、値のハッシュ、期限、試行上限、失効日時をセットで管理する。
8. 認証失敗レスポンスでは、アカウントの存在有無を判別できる文言を返さない。
9. パスワード、コード、トークン、マスターキーをログ・監査payload・Socket broadcastへ出さない。
10. 既存データ移行はexpand → backfill → cutover → contractの順に行い、単一デプロイで破壊的変更しない。

## 2. データモデル概要

### User 拡張列

| 列 | 型 | 用途 |
|---|---|---|
| `login_name_normalized` | VARCHAR(100) unique | ログイン識別子（NFKC+casefold正規化）。表示名とは別。 |
| `password_hash` | VARCHAR(255) | werkzeugハッシュ。新規アカウントのみ必須。 |
| `auth_version` | INTEGER default 1 | パスワード再設定/全端末ログアウトで増加。sessionに同値を持たせ不一致で失効。 |
| `is_catalog_author` | BOOLEAN | 制作者の指名。既定false。管理者は権限判定では常に制作者。 |
| `is_app_admin` | BOOLEAN | アプリ全体の管理者フラグ。ルームロールとは別。 |

### TrustedDeviceToken（端末トークン）

- `selector`（公開側識別子）+ `token_hash`（secret部分のハッシュ）の2列構成。
- localStorageには `selector + secret` を保存。DBにはsecret平文を保存しない。
- 通常ログアウトは行を失効させず自動復旧を停止。完全ログアウトは行を失効しlocalStorage削除。全端末ログアウトは全行失効＋`auth_version` 増加。

### OneTimeLoginCode（ワンタイムコード）

- app adminがユーザー単位で発行（`POST /api/admin/issue_login_code`）。
- ハッシュ保存。コード実値は発行時の一度だけ返す。
- 10文字・15分有効・5回失敗で失効。使用したコードはその場で失効（一回使用）。
- 使用後はパスワード設定専用grantへ交換し、設定完了後に通常sessionへ昇格する。

### RoomMember

- `(room_id, user_id)` の有効membership（`revoked_at IS NULL`）は一意。
- `role`: `owner` | `gm` | `player`。
- ルーム作成と owner membership 作成は同一トランザクション。
- 最後の owner 削除は禁止（先に owner 移譲を要求）。

### Room 拡張列

| 列 | 型 | 用途 |
|---|---|---|
| `lobby_visibility` | VARCHAR(20) | `hidden` / `listed` / `closed` |
| `join_code_hash` | VARCHAR(255) | 参加コードのハッシュ。GM PINとは別の秘密値。 |
| `description` | TEXT | ロビーカードに表示するルーム説明 |
| `recruitment_status` | VARCHAR(20) | 募集状態（owner/gmが編集可） |

## 3. 認証・セッション仕様

### Cookie設定

| 設定 | 値 |
|---|---|
| `SESSION_COOKIE_HTTPONLY` | True（全環境） |
| `SESSION_COOKIE_SAMESITE` | `Lax`（全環境） |
| `SESSION_COOKIE_SECURE` | True（Render本番のみ） |

sessionには `user_id`、`auth_version`、必要最小限の状態だけを置く。ログイン直前に `session.clear()` して古いルーム権限を持ち越さない。

### パスワード

- `werkzeug.security` でハッシュ化・照合。
- 最小10文字・最大128文字。trim/Unicode正規化しない（入力文字列をそのまま照合）。
- login_nameはNFKC+casefoldで正規化した別列に保存し、SQLiteとPostgreSQLのcollation差に依存しない。
- 連続失敗にはインメモリレート制限あり（worker=1のため再起動でリセット）。

### ログアウト（`POST /api/logout`）

| mode | Flask session | 現端末token | `auth_version` |
|---|---|---|---|
| `session` | clear | 保持 | 変化なし |
| `device` | clear | 失効 | 変化なし |
| `all` | clear | 全件失効 | 増加（他sessionも失効） |

## 4. HTTP認可境界

| API | 必要権限 |
|---|---|
| `/api/get_session_user` | 認証済み |
| `/api/admin/users` / `/api/admin/user_details` | app admin のみ |
| `/list_rooms` | 認証済み（非memberには安全なロビーカードのみ） |
| `/load_room` | 有効membership（`room_members`）または入室済みsession |
| `/save_room` | 有効membership（owner/在室参加者）。全状態上書きは将来廃止予定 |
| ルーム設定更新 | owner=全項目 / gm=募集状態のみ |
| ルーム削除 | 認証済み＋owner membership＋有効なGM PIN/マスターキー。アプリ管理者はPIN不要（D15修正済み） |

ルーム削除のロビーボタンとサーバーの認可はowner/アプリ管理者に限定する。`routes/room.py::delete_room` はowner以外を正しいPINでも拒否し、DB・メモリ・保存予約を変更しない（D15、作業B7）。

未参加者向けロビーカードに `owner_id`・参加者一覧・ログ・キャラクター・画像URL・参加コードを含めない。

## 5. Socket.IO認可境界

- `connect` では有効な認証sessionを要求する。
- `join_room` はpayloadの username/role を無視し、sessionの `user_id` とDB membershipから役割を解決する。
- 各イベントで `is_sid_in_room(request.sid, room)` で在室を検証する（`manager/room_access.py`）。
- GM判定は `get_user_info_from_sid` を単一チョークポイントとし、`attribute` を毎回 membership から再解決する。
- role剥奪時は次のイベントから即時反映（再接続不要）。
- HTTPとSocketで別々の権限ロジックを複製せず `manager/room_access.py` に集約する。

## 6. 環境分離方針

- ローカル環境: `DATABASE_URL` を無視し `sqlite:///gemtrpg.db`（`instance/gemtrpg.db`）を使用。`python app.py --db <パス>` または環境変数 `GEMTRPG_DB` で別の SQLite ファイルを指せる（確認用の写し）。
- 手元のDBの保護（`manager/local_db_guard.py`、2026-11-16）：
  - エージェントのプロセス（環境変数 `CLAUDECODE`・`AI_AGENT`・`CODEX_` で始まる名前のどれか）から `instance/gemtrpg.db` を開くと、SQLAlchemy の接続の時点で `RuntimeError` にする。ユーザーが自分で開くときだけ `GEMTRPG_ALLOW_LOCAL_DB=1` で解除できる。
  - `instance/gemtrpg.db` で起動するたび、起動時の移行の前に `instance/backups/gemtrpg_<日時>.db` へ写しを取り、新しい3つを残す。
  - 手順は AGENTS.md「手元のDBを守る」。
- ローカルSQLiteは起動時に WAL・`busy_timeout` に加えて外部キー制約（`PRAGMA foreign_keys = ON`）を有効にする。SQLiteは既定で外部キーを検査しないため、有効にしないとルームやユーザーを削除しても `ON DELETE CASCADE` が働かず、関連行が孤立する。本番PostgreSQLは常に検査する。
- Render本番: `DATABASE_URL` 未設定または非PostgreSQLなら **起動失敗（fail-fast）**。PostgreSQLのURLはスキームを `postgresql+psycopg2://` へ正規化して使う。`requirements.txt` のDBドライバは `psycopg2-binary` のみであり、SQLAlchemy 2.1以降で `postgresql://` の既定ドライバがpsycopg（v3）に変わったことや、接続文字列の書式によって未導入のドライバが選ばれて起動失敗することを防ぐ。
- `requirements.txt` は間接依存まで含めて全パッケージを `==` で固定する。Renderの新規ビルドは未固定の依存を最新版で入れるため、ローカルでテストしていない版が本番に入る（2026-10-15、未固定だったSQLAlchemy本体に2.1.4が入り起動失敗した）。固定値は全件テストが通るローカル環境の版と一致させ、依存を上げるときは Part 3 §7 の手順に従う。
- ローカルとRenderのユーザー・ルーム・権限・画像レジストリは共有しない。
- DBマイグレーション（`manager/db_migration.py`）は冪等設計で、本番（PostgreSQL）とローカル（SQLite）のどちらでも起動時に実行し、足りない列を足す。列追加失敗時は `RuntimeError` を raise して起動を中断する。

---

# Part 7: 保存信頼性・ログ長期保全仕様（Plan 28 Phase 1 より統合・2026-07-10）

## 1. 保存信頼性

ルーム状態の正本はメモリ上の `active_room_states`。DBは永続化先として扱い、通常保存は既存どおりデバウンスして書き込みを集約する。

追加仕様:

- デバウンス保存が失敗した場合、対象ルームがDB上に残っていれば1回だけ再試行する。
- 再試行しても失敗した場合はエラーログと未保存のダーティ状態を保持し、自動再試行を止める。次の保存要求・明示フラッシュ・正常終了で再試行できる。未保存を保存済みとして扱わない。
- ルーム存在確認のDBエラーは「削除済み」と区別し、セッションをrollbackして保存失敗として扱う。DBで不存在と確認できた場合のみ保存要求を破棄する。
- 削除済みルームは再試行対象にしない。これにより、削除後の遅延保存でルームが復活する事故を防ぐ。
- `flush_room_state_now(room_name)` により、重要イベント直後に保留保存を即時フラッシュできる。
- 明示フラッシュは対象ルームの再試行枠を再開し、対象の未保存が残れば `False` を返す。通常の `save_specific_room_state()` の `True` は保存要求の受付を表す。
- 最初の保存が明示フラッシュの場合も、終了時の再試行に使うFlaskアプリを保持する。
- 正常終了時の `flush_pending_saves()` は進行中の保存を待ち、未保存ルームを再試行枠を含めて最大2回フラッシュする。失敗が残れば未保存件数をERRORで記録する。強制終了や電源断では終了時処理が走る保証はない。
- 未保存の保持先は稼働中のメモリであり、終了時の保存も失敗した内容は再起動で復元できない。約2秒は初回試行までの待ちであり、DB障害を含む未保存時間の上限ではない。

ローカルSQLiteでの検証条件・復元範囲は[保存・復元確認手順](../operations/persistence_recovery_runbook.md)を参照。PostgreSQLのPC保管は[手元バックアップ手順](../operations/postgres_backup_runbook.md)に従う。独立CLIで読取専用のpg_dumpを取得し、Git除外先で読込検査・SHA-256を確認する。本番への復元機能は持たない。合成PostgreSQLの別DB復元と、11/1のユーザーによる初回取得・読込再検査は成功した。その取得分の実DB復元・Linux/eventlet・Renderの終了猶予は別途確認する。

即時フラッシュ対象:

- ラウンド開始
- ラウンド終了
- 戦闘リセット
- 強制マッチ終了
- 戦闘モード切替
- 探索/戦闘パート切替

## 2. ログ長期保全

ルーム状態内の `logs` は従来どおり最新500件を通常表示用に保持する。ただし500件を超えて切り捨てる前に、古いログを `room_log_archives` テーブルへ保存する。

`room_log_archives` の主な列:

| 列 | 用途 |
|---|---|
| `room_id` / `room_name` | 対象ルーム |
| `log_id` | ルーム内ログ連番 |
| `timestamp_ms` | クライアント/サーバーログ時刻（ms） |
| `log_type` | `chat` / `system` / `match` / `state-change` など |
| `user_name` | ログ投稿者 |
| `secret` | 秘匿ログかどうか |
| `message` | 表示本文 |
| `payload` | 元ログ辞書 |
| `archived_at` | アーカイブ保存時刻 |

アーカイブ保存に失敗した場合、メモリ上のログ切り捨ては行わない。ログ喪失を避けるため、状態サイズ増加より記録保全を優先する。

`broadcast_log` を通る通常ログに加え、Select/Resolve解決トレースが直接 `state["logs"]` に追加する経路でも同じアーカイブ付き切り詰めを使う。

## 3. ログエクスポート

GMは次のAPIでルームログをエクスポートできる。

```text
GET /api/room/export_logs?room_name=<room>&format=json
GET /api/room/export_logs?room_name=<room>&format=text
```

認可:

- 有効なルームロールが `owner` または `gm` のユーザーのみ実行可能。
- `player` は403。

出力:

- `json`: `gem_dicebot_room_logs.v1` スキーマで、アーカイブログと現行 `state["logs"]` を時刻/連番順に統合して返す。
- `text`: 1ログ1行のプレーンテキストとして返す。
- レスポンスは `Content-Disposition: attachment` を付け、ブラウザ保存できる。

## 4. ログ履歴検索UI

ビジュアル戦闘画面の「履歴」ボタンは、ログ履歴モーダルを開く。

実装済み機能:

- 表示中の `battleState.logs` を対象にフリーワード検索できる。
- 種別フィルタ（全て、チャット、システム、戦闘、状態変更）を選べる。
- GMにはJSON/TXTエクスポートボタンを表示する。
- エクスポートボタンはログ履歴モーダル右上の「JSON保存」「TXT保存」として表示する。
- エクスポートはサーバーAPIを使うため、500件を超えてアーカイブされたログも含まれる。

## 5. 回帰テスト

主な検証:

- `tests/test_room_log_archive.py`
  - 500件超過ログが切り捨て前にアーカイブされる。
  - GM以外はログエクスポートできない。
  - エクスポートにアーカイブ済みログと現行ログが時系列で含まれる。
  - 保存失敗時に1回再試行される。
  - 削除済みルームをデバウンス保存で再作成しない。
- `tests/test_phase1_schema_expand.py`
  - `room_log_archives` テーブルが新規環境で利用できる。

---

## get_room_stateの所有者照会と失敗境界

メモリ上の `active_room_states` がルーム状態の正である。キャッシュがある場合の `get_room_state` はDBへ一切アクセスせず、SQLは0回。DB接続断・停止・失敗済みSessionでも、メモリだけで完結する取得と正規化は継続できる。認可や保存など別途DBを必要とする操作の成功を保証するものではない。

`state['owner_id']` は表示用のメモリ値であり、認可には使わない。所有者とmembershipの認可は従来どおり `manager/room_access.py` の `get_room_owner_id` / `RoomMember` がDBを正本として判断する。DBを直接編集した所有者変更は、ルームを読み直すまで表示へ反映されない。worker=1の運用でこの遅延を許容する。

メモリにない初回読込だけは、既存SessionのConnectionのSAVEPOINT内でowner_idとdataを1回のSELECTで取得する。正常時はSAVEPOINT・SELECT・RELEASEの3 SQLコマンド。Session.begin_nestedは使わず、呼出し元のnew/dirty/deleted・flush済み未commit更新を自動flush・commit・全体rollbackしない。初回読込・SAVEPOINT境界・接続の失敗は例外を伝え、空状態をキャッシュしない。app contextがない初回取得も例外にする。これは読込失敗時の保証であり、SQLが成功してルームが不存在だった場合やdataがdictでない場合は、従来どおり既定の空状態をキャッシュする。照会中に他の処理が読み込んだメモリ状態は優先し、DB snapshotで上書きしない。

`set_cached_room_owner(room_name, owner_id)` は既にメモリにあるルームだけを更新し、未読込ルームを作らず、追加配信もしない。所有者変更の同期はDB commit成功後だけ行う。`room_access.transfer_owner` はcommit=Trueの成功後だけ同期し、commit=Falseでは呼出し元のトランザクションを先取りしない。`user_manager.delete_user` と `transfer_ownership` も成功後に対象ルーム名と新所有者で同期する。commit失敗・rollbackでは表示用owner_idを更新しない。`routes/room.create_room` は作成者owner_idを含む状態をDB commit成功後にキャッシュへ登録する。次回の通常配信で表示に反映する。

# Part 8: サーバーダイス仕様（Plan 28 Phase 1.5 より統合・2026-07-11）

## 1. 目的

チャット欄からの `/roll` `/sroll` は、クライアント側で出目や投稿者名を作らず、Socketイベント `request_chat` を受けたサーバー側で処理する。
これにより、ログに残るダイス結果、投稿者名、秘匿フラグの正本をサーバーへ寄せる。

## 2. 入力仕様

対象イベント:

- `request_chat`
- 実装箇所: `events/socket_main.py::handle_chat`

コマンド判定:

- 投稿本文の先頭にある独立トークン `roll` / `/roll` / `sroll` / `/sroll` だけをコマンドとして扱う。
- コマンド以外の通常チャットでも、従来互換として本文に `XdY` 形式のダイス式があればサーバーでロールする。
- 1投稿に複数のコマンドを書いても分割実行しない。先頭コマンドを1回だけ解釈し、残りは1つの式または投稿本文として扱う。

公開範囲:

- `/roll` / `roll`: 常に通常公開ログ。クライアントpayloadに `secret: true` が含まれていても採用しない。
- `/sroll` / `sroll`: 常に秘匿ログ。
- コマンドなし通常チャットの `secret` は既存互換としてpayload値に従う。

投稿者名:

- `payload.user` は信用しない。
- `user_sids[request.sid].username` を投稿者名として使う。
- 在室していないSIDから別ルームへ送られた `request_chat` は無視する。

## 3. 出力仕様

ダイス式が実行された場合、`manager.dice_roller.roll_dice()` の結果を用いて次の形式で `broadcast_log` する。

```text
<式> → <details> = <total>
```

例:

```text
2d6+3 → (4+5)+3 = 12
```

ログ種別は `chat`。公開/秘匿は上記のコマンド仕様に従う。

## 4. 不正入力・境界条件

- コマンド後にダイス式がないが文字列が残る場合、コマンドだけを除いた本文を通常チャットとして送信する。
- コマンドだけで本文が空になる場合、ログは送信しない。
- ダイス式は `\d+d\d+` を含む場合にロール対象とする。
- 先頭コマンド以外に後続の `/roll` `/sroll` が含まれても、追加コマンドとしては実行しない。

## 5. 回帰テスト

主な検証:

- `tests/test_room_access_socket.py`
  - 非在室SIDから別ルームへのチャットを無視する。
  - チャット投稿者名はpayloadではなくサーバー側在室情報から確定する。
  - `/roll` はサーバーで `roll_dice()` を呼び、通常公開ログとして記録する。
  - `/roll` はpayloadの `secret` 値に影響されない。
  - `/sroll` はサーバーで `roll_dice()` を呼び、秘匿ログとして記録する。
  - ダイス式なし/不正な式は通常チャットまたは無視として扱う。
  - 複数コマンド混在時に分割実行しない。

# Part 9: アカウント紐づけキャラクター管理仕様（Plan 36 より統合・2026-07-12）

## 1. 目的

キャラクターは従来 `Room.data['characters']` にのみ存在しルームに従属していた（ルームをまたいだ再利用は手動JSON持ち回りのみ）。
本機能は、アカウント（`User`）に紐づく「持ちキャラ」を独立して保存・管理し、複数ルームへの投入とシナリオ後の成長を可能にする。
キャラ作成ツール（`CharaCreator/GEMDICEBOT_CharaCreator.html`）は Flask が `/chara_creator` で配信する。戦闘能力値の「速度範囲」は、敏捷・上下限の上書き・選択した「速度スタイル」に応じて更新する。キャラ作成時に標準・堅実・奔放から1つ選び、パラメータ「速度スタイル」として保存する。再編集では保存したスタイルと上下限を読み込み、保存したデータから旧「速度補正」がなくなる。ルームのキャラ詳細・成長画面・ユニット編集と同じ範囲計算用 JavaScript を、キャラ作成ツールは静的ファイルとして読み込む。

## 2. データモデル

`models.py::OwnedCharacter`（`owned_characters`テーブル）:

| カラム | 内容 |
|---|---|
| `id` | UUID文字列主キー（`str(uuid4())`、36文字。列の長さに収める） |
| `user_id` | 所有者（`users.id` FK） |
| `name` | 表示用。`data.name`のコピー |
| `data` | キャラJSON本体（CharaCreator出力の`data`部をそのまま格納。スキーマの細分化はしない） |
| `exp_total` | 蓄積経験値。**キャラ作成時点の経験＋シナリオ経験（＋選択した恩恵が出身7ならその補正）で初期化**され、以後は成果反映（Part 9-4）でのみ加算される |
| `growth_log` | 成長履歴（date・kindなど）。種別ごとに、成果反映・スキル等の成長・速度スタイル変更・ホロウの成果を記録する |
| `created_at` / `updated_at` / `deleted_at` | 論理削除（`RoomMember`と同じ流儀） |

`Room.data`と同じJSON列パターンを踏襲する。**重要な実装上の注意**: JSON列の内容を部分更新する場合、`dict(character.data)`のような浅いコピーでは`params`等のネスト辞書要素が元オブジェクトと共有されたままになる。これを場で書き換えてから再代入すると、SQLAlchemyの変更検知が「コミット前後で差分なし」と誤判定し、UPDATE文が発行されないままコミット後に値が元へ戻る。ネストした辞書・リストの要素は必ずコピーしてから変更すること（`routes/owned_characters.py::grow_owned_character`参照）。

## 3. CRUD API（`routes/owned_characters.py`）

すべて `session_required`（要ログイン）。所有者本人のみ参照・変更できる（`user_id`一致・`deleted_at IS NULL`で絞り込み、他人のキャラは404）。

| メソッド | パス | 内容 |
|---|---|---|
| GET | `/api/owned_characters` | 自分の持ちキャラ一覧。各要素に`used_exp`/`remaining_exp`/`skill_exp_budget`を付与（後述） |
| GET | `/api/owned_characters/<id>` | 単体取得 |
| POST | `/api/owned_characters` | 新規保存。1アカウントあたり20体のソフト上限（`OWNED_CHARACTER_LIMIT`） |
| PUT | `/api/owned_characters/<id>` | 上書き保存（CharaCreatorからの再編集）。`exp_total`は変更しない |
| DELETE | `/api/owned_characters/<id>` | 論理削除 |
| POST | `/api/owned_characters/<id>/growth` | 成長画面からの戦闘・輝化スキル追加。パラメータ上昇はAPIに残る不整合（Part 9-5） |
| PUT | `/api/owned_characters/<id>/speed_style` | 持ちキャラの速度スタイルを選び直す（経験値・通過点の消費なし） |
| PUT | `/api/owned_characters/<id>/portrait` | 持ちキャラの立ち絵を設定する。本文の `image`（戦闘用）と `imageOriginal`（元画像）を `data` に保存する。キャラ作成ツールの出力には画像が無いので、`PUT /api/owned_characters/<id>` は本文に `image` が無ければ設定済みの2つを引き継ぐ |

## 4. ルーム投入とセッション成果の反映

### 投入（Phase 3）

- クライアントは`GET /api/owned_characters`で取得した`data`を`{kind:"character", data:{...}}`へ包み、既存の`parseCharacterJsonToCharacterData`でルーム用キャラへ正規化した上で、`request_add_character`に**`ownedCharacterId`を追加**して送信する（`static/js/common/char_json.js::loadCharacterFromJSON`のoptions引数）。
- サーバー側（`events/socket_char.py::handle_add_character` → `_resolve_owned_character_tag`）は、session の `user_id` と `OwnedCharacter.user_id` が一致する場合のみ `char_data['owned_character_id']` をスタンプする。不一致・存在しないIDは**静かに無視**（キャラ追加自体は成功させ、タグだけ付けない）。これにより、他人の持ちキャラへ成果を誤って書き戻す事故を防ぐ。
- 投入はコピーであり、ルーム内キャラを書き換えても持ちキャラ本体（DB上の`OwnedCharacter.data`）には一切影響しない。

### 成果反映（Phase 4）: `request_reflect_session_results`

`events/socket_char.py::handle_reflect_session_results`。通常ルームのpayload: `{room, char_id, exp_gain, radiance_gain, items: {item_id: qty, ...}}`。`radiance_gain`は獲得通過点（省略時0）。0以上の整数だけを受理し、負値・不正値は`invalid_radiance_gain`で拒否して持ちキャラ・履歴・反映済みフラグを変更しない。

- **対象**: ルーム内キャラに`owned_character_id`があるもののみ（JSON貼り付け由来の従来キャラはスキップ、`reflect_session_results_result`イベントで`skipped:true, reason:'not_owned_character'`を返す）。
- **実行権限**: キャラ所有者本人（`char.owner_id == session.user_id`）または GM。それ以外は`reflect_session_results_result`の`skipped:true, reason:'forbidden'`で拒否し、成果反映の画面経路で理由を通知する。
- **所有者ID**: `char.owner_id`はユーザーUUIDを保持する。表示名を格納する`character_owners`から、読み取り・配信時に上書きしない。過去に表示名で破損保存されたIDの復元・データ移行は行わない。GMによる既存コピーの代理反映は可能。
- **冪等性**: `char['flags']['results_reflected']`が既に立っている場合はスキップ（`reason:'already_reflected'`）。1キャラ・1回のみ反映する。
- **ホロウ除外**: ホロウのキャラ詳細に「成果を反映」は表示せず、`request_reflect_session_results` は `hollow_automatic` で断る。
- **ホロウの初踏破**: クリア・撤退・全滅時に `exp_total` と `data.params` の「通過点」に反映し、初踏破の Tier ごとに `growth_log` へ `hollow_results`（部屋、ランID、Tier、経験、通過点）を記録する。持ちキャラ一覧 API の `cleared_hollow_tiers` はこの履歴から求める。キャラ作成ツールの上書き保存は履歴を保持する。
- 通常ルームでは通過点を`owned.data.params`の`通過点`へ加算し、`compute_radiance_limit`が見る予算を増やす。履歴と応答へ`radiance_gain`を記録する。通常スキルの経験予算とは別に扱う。
- 成功時は`owned.exp_total`に`exp_gain`を加算し、`items`（ホロウでない場合のみ）を`owned.data['inventory']`へマージ、`owned.growth_log`に`kind:'reflect_session_results'`のエントリを追加してコミットする。
- 成功時は`results_reflected`を保存予約し、ルーム状態を配信して、設定メニューの反映済み表示を同期する。経験値0・通過点0・アイテムなしも成功として履歴と反映済みフラグを記録し、そのコピーの1回を消費する。
- 検証（2026-10-18）：所有者UUIDを読み取り・配信で保持し、配信後にも本人が反映できる回帰テストを追加。関連53件・全件941 passed / 2 skipped、ビルド・文字検査を通過。ローカル通常ルームでPLブラウザの反映6→8、GMの正規Socketによる代理反映6→9、0点の成功と再反映拒否を別々の確認用コピーで確認した。各DB履歴は1件、反映済みフラグもtrue。専用に追加した3体は検証後に削除済み。アイテムとホロウは単体テストで検証し、今回の実機確認には含めない。

## 5. 軽量成長画面とコスト計算（Phase 5）

「マイキャラクター」の成長画面では、スキル習得欄と別に速度範囲と現在のスタイルを確認できる。選択を変えると変更後の範囲が表示され、「速度スタイルを保存」で選び直せる。経験値・通過点は使わず、次にルームへ投入するキャラに適用する。

本文の `speed_style` に「標準」「堅実」「奔放」のいずれかを指定する。所有者の持ちキャラのパラメータを更新し、`growth_log` に `kind: speed_style` の履歴を記録する。変更前後の値を `from` と `to` に持つ。同じ値が保存済みの場合はそのまま返す。

### CharaCreatorのコスト計算式のPython移植

`routes/owned_characters.py`に、CharaCreator（`GEMDICEBOT_CharaCreator.html::calculateStats()`）の予算計算をそのまま移植した関数群を持つ。

- `compute_exp_limit(data)`: `経験`＋`シナリオ経験`パラメータの合計（有効な恩恵が出身7＝ラグラゼシス非都市部なら+1）。**キャラ作成時の`exp_total`初期値**として使う。他国の恩恵を選ぶ出身1・2・12でも、保存・成長の上限／魔法スキル使用量／再編集の逆算は選択した恩恵に従う（D32、2026-10-21裁定）。
- `compute_used_exp(data)`: `data.commands`から`【スキルID 表示名】`パターンでスキルIDを抽出し（正規表現はCharaCreatorの`restoreFromCommands()`と同一）、スキルマスター（`extensions.all_skill_data`）の`取得コスト`フィールドを合算する。有効な恩恵が出身6（ラグラゼシス都市部）の場合、魔法カテゴリ（IDが`Ms`/`Mb`/`Mp`で始まる）スキルの先頭コスト1点分を割引く。
- `compute_param_growth_spent(growth_log)`: 既存APIのパラメータ上昇に使った経験値の累計（現行成長画面に入力欄はない）。パラメータ上昇は`commands`に現れないため、`growth_log`の`kind=='growth'`エントリの`param_increases`を合算して求める。
- `used_exp`（API応答）= `compute_used_exp(data)` + `compute_param_growth_spent(growth_log)`。`remaining_exp` = `exp_total - used_exp`。
- `skill_exp_budget`（API応答）= `exp_total - compute_param_growth_spent(growth_log)`。取得済みスキルのコストを含む上限であり、残り経験値ではない。再編集では保存済みの経験を維持し、シナリオ経験欄へ`skill_exp_budget - 経験 - 選択した恩恵が出身7なら上限補正1`を入れる。能力値成長分はskill_exp_budgetで控除済みなので二重に引かない。`remaining_exp`は取得済みコストも控除するため、この復元には使わない（D31修正）。

### `POST /api/owned_characters/<id>/growth`

payload: `{add_skill_ids: [...], add_radiance_ids: [...], param_increases: {"筋力": 1, ...}}`。

- スキル追加のコストは、追加前後の`compute_used_exp`の差分として算出する（`all_skill_data`の`チャットパレット`フィールドをそのまま`commands`へ追記するため、CharaCreatorが生成する行と同一形式になる）。
- **ルール方針（2026-09-16確定）**: 筋力・生命力・体格・精神力・敏捷を経験値で直接上げる成長は採用しない。現行UI（`owned_characters_modal.js`）は戦闘スキルと輝化スキルのみを送信する。
- **実装に残る不整合**: APIは引き続き`param_increases`を受理し、1ポイントあたり経験値1を消費する。対象ラベルの許可リスト・能力値上限・派生値再計算はない。これはルール上の許可を意味しない。拒否・廃止と既存データの扱いは別の実装修正で決める。本訂正でAPIや保存済みデータを変更していない。
- 消費合計が残り経験値を超える場合は400を返し、`data`・`growth_log`とも変更しない。
- 成功時は`data.params`の対象ラベルを更新（無ければ新規追加）し、`growth_log`に`kind:'growth'`のエントリを追加する。`exp_total`自体は変更しない（消費すれば`remaining_exp`が自動的に減るだけ、という設計）。

### 輝化スキルの成長（`add_radiance_ids`、通過点予算）

CharaCreatorの「通過点」（`data.params`の`通過点`ラベル、CharaCreator側フィールド名`radiance-points`）を、輝化スキル習得専用の予算として扱う。経験値予算（`exp_total`/`remaining_exp`）とは完全に独立しており、互いを侵食しない。

- `compute_radiance_limit(data)`: `通過点`パラメータの値をそのまま輝化予算の上限とする。
- `compute_radiance_used(data, radiance_skills)`: `data.SPassive`配列（輝化スキルIDと特殊パッシブIDが混在する）のうち、輝化スキル辞書（`manager.radiance.loader.radiance_loader.load_skills()`、`/api/get_radiance_data`と同一データ）に存在するIDだけコスト（`cost`フィールド）を合算する。パッシブ側のIDは輝化辞書に存在しないため自然に0コスト扱いとなり、成長エンドポイントの対象から除外される（特殊パッシブの習得は現状もCharaCreator側の再編集でのみ可能）。
- API応答に`radiance_limit`（通過点の総量）・`radiance_used`（消費済み）・`radiance_remaining`（残り）を追加する。
- `add_radiance_ids`で指定したIDは、未知ID・既に`SPassive`にある重複IDのいずれも400エラーで拒否する（`data`・`growth_log`とも変更しない）。コスト合計が`radiance_remaining`を超える場合も同様に400で拒否する。
- 成功時は`add_radiance_ids`を`data.SPassive`へ追記し（`commands`は変更しない）、`growth_log`のエントリに`added_radiance_ids`・`radiance_cost`を記録する。

### CharaCreator再編集時の予算連動

`?owned_id=<id>`付きで`/chara_creator`を開くと、`loadOwnedCharacterFromAccount()`が`GET /api/owned_characters/<id>`を取得し、元の経験と、成果反映分を含むシナリオ経験を別枠で復元する。シナリオ経験の計算結果が負なら、その負値を表示したまま読み込みメッセージで警告し、アカウント保存前にも確認を求める。黙って0へ補正しない。既存のPUTで保存するとき、経験とシナリオ経験はparamsへ記録し、exp_totalは変更しない。新規作成時の上限超過確認は維持する。CharaCreatorのHTMLは`app.py::serve_chara_creator`が直接配信し、バンドルの入力ではないため、このファイルだけの変更ではnpm run buildは不要。

## 6. 回帰テスト

- `tests/test_owned_characters_api.py`: CRUD・所有者以外からの隔離・論理削除・保存上限。
- `tests/test_chara_creator_route.py`: `/chara_creator`配信ルート。
- `tests/test_add_character_owned_character.py`: 投入時の`owned_character_id`タグ付け・他人のIDの無視・投入コピーの独立性。
- `tests/test_reflect_session_results.py`: 所有者/GMによる反映・非所有者非GMの拒否・二重反映防止・`owned_character_id`なしのスキップ・ホロウルームでのアイテム除外。
- `tests/test_owned_character_growth.py`: `compute_exp_limit`/`compute_used_exp`の同値性（出身6/7エッジケース含む）・成長エンドポイントの予算超過拒否・複数回呼び出しでの累積・`skill_exp_budget`の算出・輝化スキル成長（通過点予算内での習得成功・予算超過拒否・未知ID拒否・重複ID拒否・経験値予算との独立性・`growth_log`記録）。

# Part 11: ユニット資源の管理（計画61）

制作者とアプリ管理者は共通のユニット・編成・ステージ・分類を直接編集できる。公開範囲、廃止、履歴と使用中の参照は D01 Part 4 を参照。ユーザーを削除してもユニット資源は残る。

# Part 12: ユニット資源の環境間移送

ユニット資源はDBを正本とする。ローカル SQLite と本番 PostgreSQL は独立し、空DBにユニット資源を入れる場合は書き出したJSONを取り込む。環境間で移すときは制作者が分類または全件を書き出し、取り込み先で新規・上書きと参照の確認後に確定する。マスターデータの `--pull` の対象は従来の7種類。

旧プリセットの入ったDBでは初回起動で2表を削除する。本番反映前に [PostgreSQLバックアップ手順](../operations/postgres_backup_runbook.md) に従ってバックアップを取る。

# Part 13: ルームの一時退出・再入室（2026-08-16）

画面での退出・再入室は[A02 §2.5](A02_GM_Creator_Manual.md#25-報酬を反映して退出する)・[§3.4](A02_GM_Creator_Manual.md#34-再入室進行停止から戻る)を参照する。以下は通信・保存・認可上の契約として保持する。

画面の「ルーム一覧へ戻る」は、ルームmembershipからの脱退ではなくSocket上の一時退出である。退出後も`RoomMember`は維持されるため、同じアカウントで戻る際に参加コードを再入力する必要はない。参加コードが再び必要になるのは、membershipを明示的に脱退・削除された場合だけである。

一時退出時はクライアント指定のroom名を信用せず、サーバーが`user_sids[request.sid].room`から実際の退出先を決める。Socket.IO roomから外し、SIDの`room`を`None`へ変更し、非管理者の一時GM属性をPlayerへ戻してからackを返す。SID自体はロビー接続のため保持する。二重送信は成功として冪等に処理する。

クライアントは`leave_room`のackを受けてからロビーへ遷移する。応答がない場合は最大3回再送し、接続中のまま退出確認を得られなければ画面遷移を中止する。回線自体が切れた場合は`disconnect`処理が在室情報を除去し、再接続したSIDはロビー状態から始まる。

退出・切断後のSIDは旧room向けイベントを受信できず、戦闘イベントも`is_sid_in_room`境界で拒否される。進行役が退出した場合はResolve presentationを再配信し、残った参加者へ進行役不在を通知する。

再入室時は通常の`join_room`認証後、現在のルーム状態、戦闘状態、当該ラウンドのResolve trace snapshot、共有presentationを受け取る。再入室そのものは戦闘計算、演出進行、ラウンド終了、次ラウンド開始を発生させない。

### Socket入室の準備失敗（OPS-JOIN-LOAD-FAILURE）

`join_room` は認可判定・必要なmembership整備・ルーム状態の取得・初期参加者payloadの構築を、Socket roomへの参加、旧roomからの退出、`user_sids` とsessionのattribute更新より先に行う。準備の失敗時は当該SocketイベントのDB Sessionをrollbackし、汎用の `join_room_error` を要求SIDだけに返して終了する。ログには失敗段階と例外クラスを記録し、SQL・資格情報・内部エラー本文をクライアントへ渡さない。rollback自体が失敗した場合もログに残して入室を中止する。

ロビーからの初回入室では在室先を増やさず、別ルームへ移る途中の失敗では元の在室先を維持し、同じルームへの再入室失敗でも既存の在室情報と属性を保持する。入室ログ・ユーザー一覧更新・状態通知は準備失敗時に送らない。障害解消後は同じ入室要求を再送できる。membershipが既にcommit済みなら、その永続的な付与までは取り消さない。後続の再試行で既存の冪等処理を用いる。

成功時は従来どおり初期状態→戦闘同期→新規入室ログ→ユーザー一覧の順。同一SIDの同一room再入室では状態再送と一覧更新だけとし、二重join・入室ログを追加しない。準備成功後の通信障害や全並行操作を原子的にする保証は追加しない。エラーイベントは既存の `join_room_error` を使い、ブラウザの新しい自動再試行や通知UIは今回追加しない。

### 戦闘の区切りの後始末（2026-10-20 D25）

通常ルームの戦闘突入・終結では、荊棘重絡を含む状態異常を0にする。召喚体は突入では残し、終結で取り除く（2026-10-21 D25変更、C1）。戦闘中のバフ・デバフは初期効果へ戻し、期限のない付与を含む付与スキルを除く。通常キャラクターのHP・MP・FP・配置は保持する。B5の後始末のうち召喚体除去を終結だけに限定し、重絡0化とバフ初期化は両方で行う。召喚したラウンドは継続期間に数えない（2026-10-21 D25確定）。

### 登録時の復旧情報発行（D12・作業B9）

`POST /api/register` はアカウント作成と同じ保存処理で復旧コード・端末復旧トークンを一度だけ発行し、応答の `recovery_code` / `recovery_token` に返す。クライアントは認証成功処理でトークン保存・Socket初期化の後にコードを表示する。表示待ちでロビー接続を止めない。以後の `get_session_user` は再発行せず、コード/トークンはnullを返す。

### キャラクター所有権の譲渡（2026-10-21 C2）

譲渡は本人またはGMが行う。サーバーはnew_owner_idからUser.nameを取得し、画面のnew_owner_nameは信用しない。存在しないIDは状態変更せず拒否する。本体に加え、summoner_idが本体idと一致する召喚体のowner・owner_id・character_ownersを、配置の有無にかかわらず同じ持ち主へ更新する。別の召喚者の召喚体は変更しない。

「全ユーザーから選択」は管理者APIの応答 `{users: [...]}` のusersを表示する。同じルームの一覧APIは配列を直接返すため、その配列を表示する。全ユーザーAPIの管理者権限は従来どおり必要である。

### HP0と戦闘不能（2026-10-21 D08裁定）

HPが0になったキャラクターは戦闘不能になり、戦闘から離脱して、駒は盤面から取り除かれます。戦闘不能になったキャラクターの処理は、シナリオおよびGMの指示に従います。 アプリでは未配置（座標-1/-1）として扱います。

---

<a id="explainer-videos"></a>

# Part 14: 説明動画の制作（計画53）

## 方針と制作環境

| 項目 | 決定 |
| --- | --- |
| 道具 | egatari-studio（v0.4.5 のタグに固定。更新は内容を確かめてから） |
| 音声 | 読み上げは使わない。2026-10-25改訂で効果音を試用する。台本を字幕（`?captions=1`）と段階表示で見せる。台本は後から音声を足せる書き方にする |
| 置き場所 | このリポジトリの `typst_manual/動画/`。egatari 本体はリポジトリの外に clone する。ビルドした HTML はコミットせず Discord に置く |
| 長さと本数 | 題材ごとに3〜5分の短い動画を分ける |
| 戦闘のルール | できている動画の台本と作例は、複数ダイス（計画74）より前のルールで作ったもの。威力の式と解決の順が今と違うので、配り直す前に作り直す |
| 題材の順番 | 1ラウンドの流れ → マッチと一方攻撃 → 防御と回避 → 探索判定 → キャラクター作成 → 操作ガイドの宣言の操作 → 状態異常 |
| 本文フォント | egatari 既定の BIZ UDP ゴシック。本との統一は色・宝石・部品で行う |
| 画面構成 | 実際のアプリの見え方に寄せる（下記「画面構成」） |


## 画面構成


### 盤面とテロップ（2026-10-24改訂）

M2初回の左右2分割は、同じ数値が並び視線が定まらないため採用しない。ユーザー確認により、盤面を主役にし、必要なタイミングでテロップと本の札を重ねる構成へ変更する。

| 要素 | 配置・出すタイミング | 色 |
| --- | --- | --- |
| 盤面 | 横幅いっぱい。駒の位置を章内で保ち、説明対象へ視線を移す | アプリと同じ色（下記の参照元表） |
| テロップ | いま説明することを短く表示。話題が変わったら入れ替える | 章色と読みやすい背景 |
| 本の札 | 最大値や計算を説明するとき、その駒の近くに出す。説明後は退場する | 本の色（章色・味方 `#246589`・敵 `#a9493e`） |

スライド上部には章の宝石（Typst から書き出した SVG）と「第4章 戦闘の基本」を置き、章色は章番号と必ず組み合わせる。

本動画では固定の見取り図を外す。画面全体の配置を教える見取り図は、操作場所を説明する題材で使う。

#### 動きの方針

静止画の切り替えだけでなく、処理の順・対象・変化を動きで伝える。ルール上起きていない値の変化は演出しない。

- 題：駒が対峙する位置へ入り、作例の条件をテロップで順に見せる。
- 開始状態：HPバー、MPバー、FPの丸へ順に注目を移す。最大値を説明する場面で本の札が駒の近くへ現れ、引き継ぎの説明で駒へ戻る。
- 速度：ダイスから速度値へ数字が移り、スロットが駒の上に付く。出身の恩恵のFP変化は別の動きにする。
- 宣言・マッチ：宣言した順に対象へ矢印を引く。相互指定がそろったら成立したマッチの色・太さに変え、2つの攻撃をまとめる。
- 解決：出目から威力を組み立て、勝敗が出てからダメージ・HPバー・勝利FPの順で反映する。
- 終了：勝利FPと区別してスキル終了時のFPを増やし、その状態で次のラウンドへつなぐ。

動きはegatariの部品として段階・段階内の秒数から決め、巻き戻し・自動再生・動画書き出しで一致させる。全8枚をM3で実装済みです。

### CSS で再現し、スクリーンショットは補助にする

- アプリの層は CSS で再現する。理由は次のとおり。
  - 作例の出目（4と3、2と3、1と1）を通常のランダムな戦闘で保証できない。教材では本と同じ固定の数値を使う。
  - アプリの文字は13〜18pxで、1280×720に縮めると読めない。CSS なら部品ごとに拡大して、文字の下限を守れる。
  - アプリの見た目が変わったとき、CSS の値を直せば済む。
- 簡略化してよいもの: 説明に要らない部品（上部ヘッダー、サイドバーのボタン群、ログの絞り込み）。利用者に表示されないタイムラインは描かない（計画46・2026-10-17の決定に合わせる）。
- 簡略化しないもの: 立ち絵と足元の情報（名前、HP・MPの帯と現在値、FP）、頭上の速度の円、マッチの矢印の色、手札の札、技名の下のダイスと威力。
- スクリーンショットは、操作ガイドの動画で「画面のどこにあるか」を示すときにだけ使う。撮るときはローカルの開発サーバーとテスト用アカウントを使い、アカウント情報・参加コード・個人的なチャットを写さない（手引き§5）。
- 公開前に、ローカルで実際の戦闘画面を開き、再現した部品と見比べる（下記の実機比較）。

### 再現する部品と参照元

`app_mock.css` は 2026-10-24 時点の画面を写した物で、戦闘の画面はその後に全て作り直した（2026-12-25）。次に戦闘の動画を作る時は、下の参照元から部品を作り直す。動画では文字の下限に合わせて全体を約1.7倍に拡大する。

| 部品 | アプリでの見え方 | 参照元 |
| --- | --- | --- |
| 盤面・駒・速度の円・矢印・天幕 | [E01 §4.4](E01_Visual_Battle_Architecture.md) | `static/js/battle/board/`、`battle_board.css`、`visual_map.css` |
| 手札 | [E02 Part 4](E02_UI_Component_Specs.md) | `static/js/battle/board/hand.js`、`battle_hand.css` |
| 解決 | [E01 §8.3](E01_Visual_Battle_Architecture.md) | `static/js/battle/duel/` |

### 本と色が違う部品

アプリの HP バーは緑、本の HP 札は赤である。どちらも「HP」の文字を必ず添え、色だけで区別させない。動画ではそれぞれの層の色をそのまま使う（U1の採用案）。


## 最初の1本「1ラウンドの流れ」


根拠: 第4章「戦闘の基本」。8枚・37段階。字幕7字/秒に読む余裕を加え、約3分42秒。

台本は手引き§1・§3に従う。です・ます調、先回りの注釈なし。ナギの名前は最初の紹介と図の中だけで使い、本文と字幕では「作成したキャラクター」「自分のキャラクター」と書く。

### スライドの構成

| # | 題 | 盤面の動き | テロップ・本の部品 |
| --- | --- | --- | --- |
| 1 | 1ラウンドの流れ | 2つの駒（ナギ・敵）が対峙する位置へ動く | ルビーの宝石、「第4章 戦闘の基本」。作例の条件を順に入れ替える |
| 2 | ラウンドの流れ | 盤面は置かない | 4段階の流れ図を順につなぎ、最後に「スロットは1回分の行動枠」 |
| 3 | 戦闘に入る前の状態 | HP/MPバー、FPの丸へ順に注目（110・9・1／30・6・0） | 人物の札（HP 110／129など）が駒の近くに現れ、説明後に駒へ戻る |
| 4 | 速度値を決める | 計算結果が駒の上のスロット「6」「4」へ移る。FPの丸が1→2 | 範囲4〜7から6、範囲3〜6から4が出る |
| 5 | スキルと対象の選択 | 宣言パネル（基本の一太刀、威力レンジ 6~9）。対象へ矢印を引き、相互指定でマッチの色へ変える | 成立したときに「2つの攻撃を、1つのマッチとして解決」 |
| 6 | 威力の比較 | 解決パネルで6~9 → 9と6~8 → 6を順に表示し、勝敗へつなぐ | 4＋1d2＋1d〈物理補正〉をダイス2・3と1・1から組み立てる |
| 7 | ダメージとFP | ダメージ9の表示から敵のHPバー30→21へつなぎ、勝利FP2→3を別に反映 | 受けるダメージ9、勝利FPをそれぞれのタイミングで出す |
| 8 | ラウンド終了と次のラウンド | 終了時効果でFP3→5・0→2。その状態を次のラウンドへつなぐ | FPの内訳、ラウンドの終了と戦闘の終了は別 |

### 台本の正本（2026-10-25改訂）

<!-- explainer53:narration:start -->

```markdown
## 1ラウンドの流れ
[0]
基本ルールブック第4章の作例で、1ラウンドの流れを見ていきます。
第2章で作成したナギと、敵1人の戦闘です。
[1]
今回は、2人とも1スロットで「基本の一太刀」を使います。
状態異常や装備の追加効果、ダメージ補正はなく、敵に出身の恩恵はありません。

## ラウンドの流れ
[1]
ラウンド開始では、行動回数と同じ数のスロットを作り、それぞれの速度値を決めます。
[2]
選択フェーズでは、各スロットで使うスキルと対象を選び、宣言を確定します。
[3]
解決フェーズでは、全員の宣言がそろってからスキルを処理します。
[4]
ラウンド終了では、終了時の効果を処理して、次のラウンドへ進みます。
[concl]
スロットは1回分の行動枠です。1スロットなら、1ラウンドに1回行動します。

## 戦闘に入る前の状態
[1]
駒の下にHPとMPの現在値、左上の丸にFPが表示されます。{mark:nagi-fp|circle}
[2]
自分のキャラクターは、最大HP129・最大MP12です。前の場面で消費して、今はHP110・MP9・FP1です。
敵はHP30・MP6・FP0で始めます。
[3]
HP・MP・FPは、前の場面から引き継ぎます。

## 速度値を決める
[1]
アプリは各スロットの速度値を、敏捷で決まる範囲から振ります。最小値は「2＋敏捷÷6」、最大値は「5＋（敏捷＋3）÷6」です。割り算の端数は切り捨て、上下限の上書きと速度スタイルを適用します。
[2]
自分のキャラクターは敏捷13で、範囲4〜7から6を振ります。敵は敏捷6で、範囲3〜6から4を振ります。
加速・減速とステージ効果があれば出目に反映し、速度値の下限は1です。今回は補正が0なので、ログの内訳は「4〜7(6) = 6」「3〜6(4) = 4」です。
[3]
駒の上の丸がスロットです。中の数字は、そのスロットの速度値です。{mark:slot-ally|circle}
[4]
ラティウムの恩恵では、ラウンド開始時に50%の確率でFPを1得ます。
今回は成功し、自分のキャラクターのFPが1から2になります。{mark:nagi-fp|circle}

## スキルと対象の選択
[1]
2人とも「基本の一太刀」を選び、互いのスロットを対象にします。使用コストはありません。
[2]
互いを対象にした2つの攻撃は、1つのマッチとして解決します。{mark:match-arrow|spot}
[3]
全員の宣言が確定したら、解決フェーズへ進みます。
[4]
解決は、広域を先に、続いて単体を速度値順に処理します。
今回は広域がないので、速度値6のスロットから始めます。

## 威力の比較
[1]
「基本の一太刀」の威力は、4＋1d2＋1d〈物理補正〉です。
自分のキャラクターの物理補正は3なので、最後のダイスは1d3です。
[2]
出目は2と3です。4＋2＋3で、威力9になります。{mark:power-ally|circle}
[3]
敵の物理補正は2で、出目は1と1です。4＋1＋1で、威力6になります。{mark:power-enemy|circle}
[4]
威力9対6で、自分のキャラクターが勝ちます。

## ダメージとFP
[1]
勝者の威力9が、敵へのダメージになります。敵のHPは30から21に減ります。{mark:enemy-hp|circle}
[2]
自分のキャラクターはダメージを受けず、マッチ勝利でFPを1得ます。FPは2から3になります。{mark:nagi-fp|circle}
[3]
これで、両者のスロットは処理済みです。

## ラウンド終了と次のラウンド
[1]
すべての行動が終わったら、ラウンド終了時の効果を処理します。
「基本の一太刀」の効果で、2人ともFPを2得ます。
[2]
自分のキャラクターのFPは、開始時1、出身の恩恵で1、マッチ勝利で1、終了時の効果で2。合わせて5です。
[3]
使用コストがないので、MPは9のままです。ダメージも受けていないので、HPは110のままです。
[4]
敵はHP21・MP6・FP2です。この状態を引き継いで、次のラウンドを始めます。
[concl]
ラウンドは、戦闘が終わるまで繰り返します。戦闘を終える条件は、シナリオやGMの指定に従います。
```
<!-- explainer53:narration:end -->

最後のスライドの下部に、関連する参照として「基本ルールブック 第5章『戦闘の裁定』」と「セッション操作ガイド PL 3『探索と戦闘を操作する』」を置く。


## 制作・検証記録（2026-10-24）

- M1：v0.4.5の雛形生成、checkエラー0・警告0。Typstのルビー塗り・線画とダイス1〜6をSVGへ書き出し、埋め込みを確認。
- M2：第1枚・第3枚を試作。ユーザー確認で盤面中心へ改訂し、入場・HP/MP/FPへの注目・札の登場退場を実装。
- M3：残り6枚、宣言パネル、矢印、威力比較、HP/FPの変化、処理済みスロット、次ラウンドへの引き継ぎを実装。台本は元の§6と文字単位で一致し、変更していない。
- 最終check：エラー0・警告7。警告は第2〜8枚の段階0に台本がないこと。原文どおり段階1から字幕を出し、入場の1.2秒は無言とする。
- ブラウザ検証：台本・未加工ロゴ・数値・バー割合、全段階の字幕と図の重なり・欠け、矢印の成立前後、HP/FPの段階別変化、巻き戻し、実行エラーなし。sheetと途中時刻のPNGも目視確認。
- ローカル実機比較：127.0.0.1:5000のテスト専用アカウントとルームで、固定作例の状態を実アプリ部品に渡して比較した。サーバーで同じ出目を振った通し戦闘ではない。駒・バー・FPの形と色、宣言パネルの手順と案内文、威力6~9→9／6~8→6、解決パネルの配色・勝敗文言を照合。テストルームは終了時に削除。比較画像は無視対象の_localに限定し、配布物には含めない。
- U1：アプリHPは緑、本のHP札は赤を保持し、どちらにも「HP」を添える。札は説明時のみ出すため、固定の二重表示を避けられる。
- U2：実機の見出しは「ナギ 勝利 (攻撃側勝利)」。半角括弧を含めてこれに合わせた。
- U3：第2枚は盤面を置かず、4段階の流れ図に全面を使う。順に矢印でつなぐ構成を採用。
- HTMLと字幕付きMP4は生成物としてout/へ置く。音声なし。アプリ本体は変更しない。制作手順・版固定・部品の書き出し・ffmpeg選択は[動画README](../../typst_manual/動画/README.md)を参照。

### egatariの挙動と配置の決定

- SVGは作業フォルダ内のfigs/に配置する。外部ファイル拒否は公式docsどおり。Typst出力の末尾にはLFを補う。
- EGATARI_THEMESによる外部テーマ共有は実測で成功。同じテーマをデッキ内へ置いた場合と出力SHA-256が一致した。今回は指定どおりthemes/gemuria/へ収める。外部テーマを使って原稿を渡すならテーマ同梱または--portableを使う。
- 図の24px下限は.plot内で適用される。通常のdivは本文27px扱い。本文はBIZ UDPゴシック、実アプリの宣言パネルを再現する箇所は明朝。
- 音声なしでは台本の字数で自動再生時間は決まらず、既定holdは1.2秒。timeline.jsonに空白とmarkを除いた字数÷7＋1秒を設定。台本のない入場段階だけ1.2秒。
- ?mode=video&captions=1は音声なしの段階の字幕全文を表示する。通常モードは文のまとまりごとに送る。
- 独自タイマーを使わず、egatariの段階・段階内時刻から描く。巻き戻した同時刻の画素一致を確認。
- このPCのPATH先頭のAnaconda ffmpeg 4.2.2は-fps_mode未対応。レンダープロセス内だけffmpeg 9.0.1を優先する。v0.4.5のdocsと機能面の矛盾は見つからなかった。

今回の完了範囲は最初の1本のみ。表に挙げた後続題材は候補であり、制作には別の依頼と各章の確認を要する。


### 2026-10-25改訂：台本・効果音・敵の立ち絵

ユーザーの依頼により台本の改稿を許可された。第4章の数値・処理順を保ち、「ものとします」の繰り返し、作例の外の例外説明、同じ内容の言い直しを削る。前提は冒頭にまとめ、各段階は操作・計算・結果を直接説明する。書き方の手引き自体は変更しない。旧台本はGit履歴で参照できる。

効果音はKenneyのInterface Sounds／Impact Sounds（CC0）から選び、選定元と加工をデッキのsfx/README.mdへ記録する。説明用テロップの切替では鳴らさず、ダイス結果・スロット配置・宣言確定・マッチ成立・威力確定・被弾・FP獲得に短い音を付ける。BGMと読み上げは入れない。音量を抑え、HP減少とFP獲得は音でも区別する。

egatari v0.4.5の標準audio/manifest.jsonへ、段階の長さに無音を足した効果音トラックをimportedとして渡す。lead・pad_afterを0、durを明示して画面と同期させる。生成音声はGit対象外、素材とキュー表・生成スクリプトを管理する。配布HTMLは--embed-audioで単一ファイルにする。効果音付き10段階の字幕は、標準機能の1まとまりに収める。効果音トラックは台詞を含まない。

敵はユーザー指定のstatic/images/characters/人狼型シュラーカー.pngを未加工でデッキ内へコピーし、駒の上部に収める。名前は「敵」、能力値は第4章の作例のままで、シュラーカーの標準データを表すものではない。ナギの立ち絵は保留し、頭文字の仮表示を維持する。

改訂版は37段階・222.0秒。checkはエラー0・警告7（入場段階の台本なし）。音声10本のデコード・音量・開始時刻・長さと、自動再生での再生位置の進行を検証した。画像入りレイヤーの巻き戻しは全画素で1階調以内の一致を確認する。v0.4.5の動画出力は動きの後を最終画像にするため、効果音付き10段階の字幕が最初から最後まで1つのまとまりで表示されることを確認する。

### 残る4種類の配信と再読み込み（計画60 PR60-14）

`/api/get_item_data`・`/api/get_passive_data`・`/api/get_radiance_data`は既存形式を保ち、`/api/get_summon_data`を同じ認証なしの公開APIとして追加する。`--pull`はこの4つを加えた7種類の取得・検査を終えてから、7ファイルと公開DBを一括反映する。管理APIはkind=item/passive/radiance/summonを受け付け、既存の権限・下書き・承認を使う。管理画面もPR60-15で4種類に対応。召喚テンプレートだけJSON編集とする。

公開通知catalog_updatedは画面の種類別辞書も再取得する。取得失敗では直前の辞書を保ち、古い応答は捨てる。GOOGLE_CREDENTIALS_JSONはコードから参照しない。Renderに残っている環境変数自体の削除はユーザーが行う。

### 管理カタログの概要API（計画60 PR60-17）

`GET /api/catalog/overview` は既存の管理APIと同じセッション認証を使う。`counts` は7種類のkindをキーに公開中（published）・廃止（deprecated）の件数を返す。制作者・管理者には下書き（draft）・承認待ち（pending）・却下（rejected）も返す。`pending` は管理者にだけ返す種類横断の承認待ち下書きの配列で、既存の下書きJSONと同じ形。一般ユーザーに下書きの件数・中身を返さない。`marks` は印の対象種類 `kinds` と値ごとの表示名 `labels` を返す。

### スキルの威力の見込み API（PR60-21）

ログインした利用者は `POST /api/catalog/skill/power_preview` に `{payload, params:{物理補正, 魔法補正}}` を渡せる。`params` には敏捷・生命力も渡せ、分類に合う値だけを①の面数に足す（[B01 §6](B01_Skill_Logic_Core.md#6-威力計算レーンbasedicematch)）。値は0以上の整数で、省略時は0。応答は `{min, avg, max, dice, rules:[{text, apply_to, in_baseline}]}`。文にできないルールの `text` は null。入力やパレットの式を読めない場合は400と理由を返す。

計算は戦闘と同じ形のスキル（`to_memory`）で `calculate_skill_preview` を呼ぶ。基礎威力は項目から、ダイスはパレットから読む（戦闘と同じ）。相手を参照する上乗せは基準から外す。`min`・`avg`・`max` は最初の衝突の威力で、連撃の合計ではない。ルーム状態や保存データを読まず、保存・カタログ検査・通知を行わない。

#### 効果のリクエスト API

`GET /api/catalog/effect_requests` は新しい順に全件を返す。`POST` は `title`（80字まで）・`want`・`example`・`near_type` と任意の `draft_id` を受け付ける。対象はスキル・バフ・アイテム・特殊パッシブ・輝化スキル。ログイン済みの制作者・管理者に限り、`overview` に `open_requests`（受付・対応中の件数）も返す。

`PATCH /api/catalog/effect_requests/<id>` で入力の修正と `draft_id: null` による解除、`DELETE` で取り下げができる。受付の間に本人が行う。`POST /api/catalog/effect_requests/<id>/review` は管理者が `status`（`open`・`in_progress`・`done`・`declined`）と `memo` を更新する。下書き削除後は種類・ID・名前の写しを保持する。新規下書きの承認時は写しのIDを正式IDに更新する。
## マスターデータとの出会い（計画66 PR66-3）

`catalog_encounters` は `user_id`・`kind`・`entry_id` を複合主キーとし、`first_seen_at`（UTC）と `room_name` を保存する。種類は `unit`・`passive`・`skill`・`buff`・`item`。既に同じキーの行があれば最初の日時とルームを保つ。ルーム名は遭遇時の値を保持し、ルームを削除しても記録は残る。

敵の登場では配置元のユニット ID と `Pa-` の特殊パッシブ、敵の宣言確定や GM の手動公開ではスキル ID、戦闘でのバフ付与では陣営に関係なく解決できたバフ ID を記録する。配置プレビューと効果試算では記録しない。輝化の表示用効果は `buff_id` がなく、記録対象に含まれない。発生時点で同じルームに接続中のログインユーザーを対象とし、同一アカウントの複数接続はまとめる。書き込みは戦闘と別の処理にまとめて行う。起動時の `db.create_all()` で表を作成する。閲覧 API は計画66 PR66-4 で追加する。

## 図鑑の出会い（計画66 PR66-4）

CatalogEncounterの種類にitemを追加する。敵の登場時、そのキャラのinventoryにある正の個数のアイテムを接続中のログインユーザー全員へ記録する。初回だけを残す一意性・まとめ書き・戦闘を止めない保存は従来どおり。GET /api/encyclopediaは本人の種類・ID・first_seen_atと閲覧可能な敵ユニット、can_view_all・is_catalog_authorを返す。GMのルーム権限はこの画面の全件閲覧権限にしない。


## 演習場のマッチ見込み API（計画63 PR63-1）

ログイン必須の `POST /api/drill/match`。要求は `{actor, target, skill_id, target_skill_id?}`。actor/targetはルームと同じキャラクター辞書、target_skill_idの省略/nullは一方攻撃。敵スキルの閲覧制限はこのAPIでは掛けない。ルーム・DB・出会い・HPを変更しない。

返事は勝ち/引き分け/負けのprobabilities、win_rate（引き分け半分）、advantage（5段階）、power_distributions、damage_distributions（actor/targetの受ける量と勝敗別の条件付き分布）、has_excluded_effects・notice・excluded_effects。分布の各行はvalueとprobability。起こらない条件の分布は空配列。

入力は128KiB、各キャラでネスト8段・4096要素、各辞書/配列128要素・キー128字、文字列2048字、有限の数有限の数値の絶対値100000まで。スキルIDは80字まで。params/states/special_buffsは辞書の配列。技のダイスは64個まで、足し合わせる回数は30万回までに制限する。形・値・式・計算量が範囲外なら422と理由を返す。未ログインは401。計算できない式を0扱いで成功させない。


### 演習場用のキャラクター変換（PR63-2）

ログイン必須のPOST /api/drill/characterは{source:'owned'|'unit', id, side:'ally'|'enemy'}を受け、{character}を返す。ownedは本人の未削除の持ちキャラだけ。unitは図鑑の閲覧条件（public/staff、出会い/known、区分、allow_enemy、廃止）を共有し、その人が読める敵だけ。本人以外・未解禁・範囲外は404、要求の形やsideが不正なら422。制作者・アプリ管理者は図鑑と同じく全件閲覧できる。

持ちキャラはルームの入力パーサと同じ形に正規化し、共通のタグ方針・出身/パッシブ/輝化の準備を行う。敵ユニットはbuild_characterと配置時のパッシブ準備を使う。名前の連番、ルームへの追加、保存、出会いの記録は行わない。選んだ陣営の配置許可は一時コピー上で認め、元のデータは変えない。GET /api/encyclopediaと共通のサーバー部品で敵の公開範囲を判定する。

実アプリの確認は、写しを指定して起動した上で `python scripts/drill/check_app.py --db _local/agent_db/gemtrpg.db` を実行する。確認用アカウントとデータは写しだけに作り、遊ぶ人の練習用ルームの写真2枚を `_local/practice_room_shots/` に残す。

### 保存しない練習用のルーム（PR63-4）

POST /api/drill/practiceはログイン必須で、actor/targetに選択元(source・id、素の値ではname)を受ける。本人の持ちキャラと図鑑で読める敵ユニットだけからサーバーで組み直す。返すのはroom_nameと参加者用state。Socketのpractice_control（room・action・mode）は所有者かつ在室の人だけがreset・mode（manual/auto）を行う。クライアントのキャラ辞書は受け付けない。

PR63-5ではactor/targetに任意のskills（スキルIDの配列）を受ける。件数の上限は設けず、要求全体は1MiB、IDは1〜80字に制限する。省略は空配列。重複を除き、manager/encyclopedia.pyのskill_entriesで本人の図鑑の閲覧条件を検査する。存在しない・廃止・閲覧不可のIDは422でそのIDを返し、既存の練習ルームは置き換えない。元キャラの作成後、その写しのcommandsにマスターのパレットを加え、作成時の選択とリセット用の初期状態に含める。操作はE02「演習場と詳しい分布」を参照。

予約名__practice__:はメモリの登録簿だけで認可し、作った人をGMとして扱う。管理者を含む他人は入れない。Room・RoomMember・ログアーカイブ・CatalogEncounterに行を作らず、ロビーにも出さない。通常の保存経路、即時フラッシュ、DB保存の入口でも予約名を除く。退室と作り直しでは即時破棄、切断と未入室では60秒後に破棄し、再接続で猶予を解除する。タブには再接続用のルーム名だけをsessionStorageに保ち、状態の保存先にはしない。プロセスが止まると消える。

## 同梱画像の配信（計画64 第1段階）

既定素材の一覧、状態アイコン、練習用ルームの背景は `/static/images/…` を使う。WhiteNoise が `/static/` のファイルを配信し、有効期間は 1 日。保存済みの `images/…` を読む `/images/` は Flask が配信し、こちらも有効期間は 1 日。期限切れ後に ETag が一致すれば `304` を返す。`/dist/` のバンドルは内容ハッシュ付きの URL で配信し、有効期間は 1 年。

「暗い遺跡洞窟」の同梱素材は長辺 1920 px の WebP。本番でこの背景を選んでいたルームは、GM が既定素材から「暗い遺跡洞窟」を選び直す。

## 画像の送信と切り抜き（計画64 第2段階）

画像ピッカーは静止画を縦横比を保って縮め、キャラは長辺 1024 px、背景は 1920 px を上限として画質 80 相当の WebP にする。小さい画像の寸法と、GIF のファイルはそのまま。ブラウザーの中で WebP を作れない環境（Safari など）では静止画の送信と切り抜きが失敗する。これらは対応外とする（2026-11-22 ユーザー決定）。`/api/upload_image` は受信ファイルを Part 1-C の規則で検証し、Cloudinary へ追加の変換指定を付けずに送る。

キャラの切り抜きは 512×512 の WebP として同じ API に送る。`image_registry.type` の `crop` で区別し、`GET /api/images` の検索・種別指定からも除外する。選択結果の `url` と `croppedUrl` は切り抜きの URL、`originalUrl` は元画像の URL。切り抜きの読み込み・変換・送信が失敗した場合は通知し、元画像の URL を選ぶ。キャラを消しても切り抜き画像は消さない（ルームなどの写しが同じ URL を使っている）。

立ち絵の工房で作った画像は、選んだパーツの記録を `build` として同じ API に送り、`image_registry.build`（JSON）に保存する。形は工房の「編集データ」と同じ（`format` は `maker77`、4KB以内）。これに、後ろに重ねる背景の名前 `scene`（`sigil-<色>`・`ruins`・空）を足す。`image_registry.url` は印のない元の URL のまま持ち、選んだ時にブラウザが `#scene=` の印を付けて、キャラやユニットの画像の URL に入れる。サーバーは大きさと `format` だけを見て、合わなければ送信せずに断る。中身は工房が開くときに確かめる。作り直した画像は別の行として登録し、元の行は変えない。工房のファイルは `npm run build` が付ける版の印（`?v=`）で更新を区別する。

同梱の状態アイコン7種は透過 PNG のまま長辺 96 px で配信する。

## 画像の保存先の方針（計画64、2026-11-22 決定）

- **保存先**：Cloudinary のまま使い、ユーザー管理の使用量の札（Part 1-C §6）で見張る。月の使用量が無料枠（25 クレジット）の半分を超えたら、R2 などへの移行を考える。保存・削除・URL 作りを1つの部品に集めて保存先を設定で選べるようにする作りは、移すと決めたときに行う。新しい画像は預ける前に縮まり、配るときの加工にも頼らないので、後から移しやすい。
- **今ある画像は縮め直さない**：今使われている画像の多くは同梱の既定素材で、Cloudinary にない。同じ `public_id` への上書きは Strict Transformations が有効だと古い拡張子の URL が 404 になり得る。気になる画像は、アップロードし直せば縮んだ版になる。
- **片付けは作らない**：使われていない画像の一覧・削除は、保存量が問題になったら考える。URL が多くの所に写しで入っており、消すと見落としで画像が切れ得る。
- **サムネイルは作らない**：新しい画像はもう小さいので、ギャラリーは今のまま。
- **見積もり（2026-11-14）**：5人で1回遊ぶと約0.1クレジット。月8回で転送1クレジット弱、保存は300枚 × 0.5MB で0.15クレジットほど。大きく増えるのは、大きな画像をそのまま預けたとき、ギャラリーの画像が増えたとき、キャッシュが効かないとき。

移行先の候補（2026-11-14 調査）：

| 保存先 | 無料枠 | 加工 | 向き不向き |
|---|---|---|---|
| Cloudinary（今） | 月25クレジット（1クレジットは保存1GB・転送1GB・変換1000回のどれか） | 配るときに自由に加工 | 今のまま使える。溢れると有料 |
| Cloudflare R2 | 保存10GB、書き込み100万回、読み出し1000万回／月、転送は無料（[公式](https://developers.cloudflare.com/r2/platform/pricing/)） | 無し | 転送が増えても無料。公開には Cloudflare に置いた自分のドメインが要る（`r2.dev` は回数の制限があり本番向けでない） |
| 自前のディスク（VPS・ミニPC） | 機械の容量しだい | 無し | 前に Cloudflare の CDN を置けば速い。バックアップは自分で取る |

画像の URL が保存される場所（2026-11-22 調査。移行や片付けのときに棚卸しする）：

| 保存先 | 棚卸しする項目 |
| --- | --- |
| `image_registry` | `url`、`public_id`、`type`、`visibility`。ここに載らない直貼り URL や旧切り抜きもある。 |
| `owned_characters.data` | `image`、`imageOriginal`。過去に保存した `image` に切り抜きの data URL が入り得る。 |
| `rooms.data` | `characters[*].image`・`imageOriginal`、`exploration.backgroundImage`、`battle_map_data.background_image`、既存の `map_data.backgroundImage`。戦闘の再開用データ、待機列の入れ子、`stage_avatar_profile.icon` も走査する。稼働中は `active_room_states` が正本。 |
| `catalog_entries.payload`、`catalog_drafts.payload`、`catalog_history.payload` | ユニットの `image`、ステージの `background`（文字列または辞書の `background_image`、`backgroundImage`、`background_url`、`backgroundUrl`、`image_url`、`image`）と `stage_avatar.icon`。敵・味方の編成は原則 `unit_id` で参照する。 |
| 履歴・書き出し | `room_log_archives.payload` と JSON 書き出し（持ちキャラ・ユニット・ログ）は別枠で数える。履歴は資料として保持し、再取り込み対象のファイルは移行時に別途照合する。 |
