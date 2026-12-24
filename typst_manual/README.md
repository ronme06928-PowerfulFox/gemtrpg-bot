# ルール本・出版物の管理

## Gitで管理するもの

- 各冊子のTypst原稿、共通テーマ、原稿内で描く図、編集方針。原稿の書き方は[書き方の手引き](WRITING_GUIDE.md)に従う。
- 本のPDF。`全体マニュアル/main.typ`・`main.pdf`は第0〜7章と巻末を統合した基本ルールブック（第3.1版・62頁）。第8章は保留。旧本文・旧PDFは`全体マニュアル/旧版/旧ルール本.typ`・`旧ルール本.pdf`に保持する。
- レビュー用に作成した試作PDF（`../output/pdf/46_*.pdf`）。操作ガイドは `操作ガイド/main.typ`・`main.pdf`（第3.1版・41頁）、レビュー用は `../output/pdf/46_operation_guide.pdf`。

## ローカルだけで管理するもの

素材画像、画面キャプチャ、採用前の候補、PDFを画像にした表示確認用ファイルは `_local/` に保存する。このディレクトリ全体を `.gitignore` で除外する。

```text
typst_manual/
  README.md
  全体マニュアル/          章原稿・統合入口・刊行前の確認版PDF（Git管理）
    旧版/                  旧ルール本.typ・旧ルール本.pdf（Git管理）
  試作/                    図解などの試作原稿（Git管理）
  figures/                 本に載せる場面の絵とアプリの画面。スクリプトで作る（Git管理）
  操作ガイド/              セッション操作ガイドの原稿（Git管理）
  _local/                  以下はすべてローカル専用
    materials/             イラスト・背景・加工済み素材
      <冊子名>/
    screenshots/           アプリ画面のキャプチャ
      <冊子名>/
    previews/              PDFの表示確認画像
      <試作名・冊子名>/
    work/                  加工途中・生成途中のファイル
      <試作名・冊子名>/
output/pdf/                レビュー用の試作PDF（Git管理）
```

新しい環境では必要なローカルディレクトリを作成する。空フォルダや素材そのものはGitから復元されない。

原稿でローカル素材を使う場合は、各冊子のREADMEに参照先の相対パス、用途、入手元・利用条件を記録する。素材は別途コピーまたはバックアップから戻す。ローカル素材が必要な本は、Gitの取得だけでは再生成できない。

アプリ本体の `static/` にある画像はこの方針の対象外。拡張子で画像を一括除外せず、書籍用ローカルディレクトリの範囲で除外する。すでにGit管理されている素材を移す際は、参照箇所と追跡状態を確認する。

PDF確認ツールが `tmp/pdfs/` に出力する場合もGit対象外とする。残しておきたい確認画像は `_local/previews/<試作名・冊子名>/` にまとめる。

2026-10-21：冊子全体の空白調整を完了（基本本65→53頁、操作ガイド37→35頁）。本文サイズ・余白・段落設定はC案のまま。全88頁と章別レビュー8本を確認し、組版警告0件。原因・改ページの削除・残る余白は[台帳§19.34](../manuals/planned/46_Publication_Source_Inventory.md#1934-冊子全体の空白調整2026-10-21)。

2026-10-22：戦闘裁定5件を反映（D06・D17、攻撃対防御／回避の同値、合算参加側のコスト・勝利FP、個別同速候補）。基本本53頁・操作ガイド35頁を維持。2冊と章別レビュー8本は組版警告0件。全件1204 passed / 2 skipped。反映箇所・修正前の失敗・残るGM確認は[台帳§19.35](../manuals/planned/46_Publication_Source_Inventory.md#1935-戦闘裁定5件の反映2026-10-22)。

2026-10-22（読みやすさ・版CとD39）：2冊の全章に用語・式・核心の強調、例外・作例・関連参照の整理を適用。第5章の再回避／強硬攻撃の節と勝敗／不発の表を分割し、D39を反映。基本本53→53頁・操作ガイド35→36頁、全件1214 passed / 2 skipped、組版警告0件。全89頁を画像で確認。変更点・確認中の文の保持・残る余白は[台帳§19.36](../manuals/planned/46_Publication_Source_Inventory.md#1936-版cの読みやすさとd392026-10-22)。

2026-10-22（段階6）：段階6の刊行準備を完了。基本本54頁・操作ガイド37頁（第1版・刊行前の確認版）。版情報・奥付・改訂履歴・Discord配布案内を整備し、冊子内参照72か所を追加リンク化。全91頁、2層しおり、リンク、フォントと警告を検査。受け入れ条件と残件は台帳§19.37。段階7の読者通読・発行日決定・公開は未実施。第8章は保留。アプリ変更・pushなし。 新しい2冊はジェムリアのDiscordサーバーでPDFを配布します。発行日は段階7で決めます。過去の日付の頁数・状態は当時の記録です。

2026-12-06（第2版）：計画69でアプリの今の画面と仕様に合わせ、2冊を第2版にした。基本ルールブック57頁（戦闘開始時・戦闘終了時の意味、解決の順番、広域-合算のダメージ倍率、戦闘突入時と途中参加）、操作ガイド45頁（アクションドックをボタンの名前で案内、メインメニュー・図鑑・演習場・ホロウの部屋・図鑑と出会い・再接続・戦況予測・伏せたパッシブ）。全102頁を画像で確認し、ルビの空きと文字の検査を通した。

2026-12-23（第3版・刊行前の確認版）：計画74の複数ダイスのルールに合わせ、2冊を第3版にした。基本ルールブック60頁（第4〜6章と巻末を書き直し、能力補正・マッチの進め方と攻撃・一方攻撃への対応と再回避を新しい節にした）、操作ガイド45頁（威力レンジと解決の表示の作例）。組版の警告0件。

2026-12-23（第3.1版）：[計画76](../manuals/planned/76_Manual_UI_Refinement_Plan.md)の段階Aで、2冊の紙面を直した。2冊の索引を見出し・症状の行から自動で作り、頁番号のずれをなくした。行間・段落間・図の前後を広げ、薄い字を白地で4.5:1以上にし、操作ガイドの章番号を「PL 1」「GM 1」に改めた。基本ルールブック62頁、操作ガイド41頁。

## 刊行情報と再生成

新しい2冊の配布場所はジェムリアのDiscordサーバーです。Discordには、常に最新版を返す次の2つのURLを案内します（2026-10-23）。本の版を上げて push すると、URLはそのままで中身が新しい版に変わります。`output/release/` の名前付きPDFは、ファイルとして渡したいときに使います。PDFの中にはURLを載せません。

- 基本ルールブック：`https://gemtrpg-diceapp.onrender.com/manuals/rulebook.pdf`
- セッション操作ガイド：`https://gemtrpg-diceapp.onrender.com/manuals/guide.pdf`

現在は2冊とも第3.1版（発行日2026年12月23日）です。複数ダイスへの切り替え（計画74）と同じ時に発行した第3版の、索引と紙面を直した版です。書名・版・発行日・改訂履歴は `publication_info.typ` で管理します。`release-date` を `none` にすると「刊行前の確認版」の表示に戻ります。各冊子の版は独立して更新でき、関連冊子の版も追従します。履歴は版ごとに、変更したルール・操作と節名を数行で記録します。

### 組版環境・フォント

検証環境は **Typst 0.15.0 (3ae52774)**。本文・余白・段落は版Cを維持します。使用フォントは次のとおりです。

| フォント | 用途 | 必要なファイル |
| --- | --- | --- |
| Noto Sans JP | 2冊の本文・見出し・柱 | `NotoSansJP-VF.ttf`（可変） |
| Noto Serif JP | 基本本表紙の標章・副題 | `NotoSerifJP-VF.ttf`（可変） |
| DejaVu Sans Mono | 操作ガイドの英字装飾・図番号・頁番号 | Typst 0.15.0内蔵（通常・太字） |
| Segoe UI Emoji | 操作ガイドの🏠・📦・🎒など | `seguiemj.ttf`（Windowsのフォント） |
| Segoe UI Symbol | 操作ガイドの記号 | `seguisym.ttf`（Windowsのフォント） |

Windowsのフォントを利用可能な環境で、外部フォント4ファイルを `typst_manual/_local/fonts/` に用意します。フォントそのものはGit管理・Discord配布に含めません。別PCでも同じフォントファイルとTypst版を使い、システムの自動代替を避けるため次のコマンドで組版します（リポジトリ直下から実行）。PDFの日時・文書IDによるバイト列の差はあり得ます。

```powershell
typst compile --ignore-system-fonts --font-path typst_manual/_local/fonts --root typst_manual typst_manual/全体マニュアル/main.typ typst_manual/全体マニュアル/main.pdf
typst compile --ignore-system-fonts --font-path typst_manual/_local/fonts --root typst_manual typst_manual/操作ガイド/main.typ typst_manual/操作ガイド/main.pdf
```

2冊の組版と、配布用のPDFの作成は、次の1行でまとめて行えます。各冊子の `main.pdf` を作り直したうえで、`output/release/` に「ジェムリアTRPG_<書名>_<版>.pdf」の名前で2冊をコピーします。Discordにはこのファイルを置きます。書名と版は `publication_info.typ` から読みます。`output/release/` はGit管理しません。

```powershell
python scripts/build_publications.py
```

検証に使用した外部フォントのSHA-256（同名の別版を見分けるため）：

```text
NotoSansJP-VF.ttf  5113756f8a3b5d01b2211025e267c50121e3b36f465b7bbaf3cdaf4c3430bfd0
NotoSerifJP-VF.ttf b7e0d299a21bd2009eff27aca5e9508c75ab494de222f96bd0bbe355a8d8ced5
seguiemj.ttf       451df9bb5546055af625ff86aa72695df43e8e170b4c6c1316fe44e9c7a22f7c
seguisym.ttf       a4a35dcc62cd30e1a6c97b695ecef83e59d2b149e3af834f6a49f11851d56b37
```

組版時の標準エラー出力が空であることを確認します。検査にはPopplerの `pdftoppm`（例：`pdftoppm -png -scale-to 1500 入力.pdf 出力接頭辞`）と、Pythonのpypdf・pdfplumber・Pillowを使いました。文字コード検査は `python scripts/check_text_encoding.py`、`python scripts/check_mojibake_markers.py --include-manuals`、`git diff --check` です。

## 見た目と言い回しの点検（2026-12-09）

紙面のデザインを磨くときや、言い回しを直すときは、「直す → 組む → 頁を画像で見る → 検査を通す」を繰り返します。決まりの正本は[書き方の手引き](WRITING_GUIDE.md)で、今の路線から外れる変更は先に手引きを直してから本文に入ります。見た目の部品は `manual_theme.typ` にまとまっているので、章ごとに手で直すより共通テーマで直します。

### 頁を画像で見る

```powershell
python scripts/render_manual_pages.py
python scripts/render_manual_pages.py --compare HEAD
```

- 1行目は、今の原稿の2冊を頁ごとのPNGと、12頁ずつ並べた一覧の画像にします。章末の余白・頁送り・表の切れ目は一覧で見て、気になる頁だけ頁ごとの画像を開きます。
- `--compare <Gitの版>` を付けると、その版の原稿も同じように組み、中身が変わった頁だけを「左が前・右が今」で並べた画像を作ります。変わった範囲は赤い枠で囲み、頁数の増減と変わった頁の番号を表示します。途中で頁がずれると、それ以降の頁はすべて「変わった」と出ます。版をまたいで比べると、柱の版の表示が変わるので全頁が出ます（変わった範囲は柱と本文で別の枠になります）。比べる相手は Git の版で、手元のまだコミットしていない原稿の変更も「今」に含みます。意図しない頁で崩れていないかを確かめるのに使います。
- `--book book` または `--book guide` で1冊だけ、`--ppi` で解像度を変えられます（既定60）。
- 出力は `typst_manual/_local/pages/`（Git管理外）です。実行のたびに作り直すので、確認が済んだら消してかまいません。

デザインの候補を見比べたいときは、本物の原稿を直す前に `_local` で候補を組みます。前例は `scripts/build_publication_comparison.py`（版A〜Cの比較）です。行間や余白を変えたら、ルビが罫線や上の行に近づくので `python scripts/check_ruby_clearance.py` も必ず通します。

### 言い回しを確かめる

```powershell
python scripts/check_manual_wording.py
```

- 2冊の本文（各 `main.typ` が読み込む章と、`publication_info.typ`・`publication_endmatter.typ`）から、使わない言葉と表記を探します。見つかれば場所と代わりの言葉を表示して失敗します。`//` で始まる行は見ません。
- 一覧は `typst_manual/wording_rules.txt` です。1行に「探す言葉・代わり・理由」をタブで区切って書きます。探す言葉を `re:` で始めると正規表現になります。手引きの文体・用語の決まりのうち、機械で見つけられるものと、アプリの古い呼び方を載せます。決まりを足したら、ここにも足します。
- テスト（`tests/test_manual_wording.py`）でも同じ検査をするので、本文に一覧の言葉が入ると `pytest` が失敗します。

機械で見つけられない引っかかりは、次の方法で探します。

- ボタン名や表示の文言は、アプリのソース（`static/js`・`static/*.html`）を検索して一致を確かめます。ルールの記述は、仕様書（B01・D01・E02 など）とコードを先に見ます。
- 文章の推敲には `ja-prose-polish`（clean）や `japanese-scientific-writing` のスキルが使えます。どちらも論文向けなので、全文を書き換えさせず「直す候補の一覧」を出させて1件ずつ選びます。手引きの文体の決まりと食い違う提案は採りません。
- 前提を知らない読み手（初めて遊ぶPL・初めてのGM）として頁の画像を読ませ、引っかかった所を挙げてもらいます。最後は PDF で通読します。

### 索引・字の色・頁の空きを確かめる

```powershell
python scripts/check_manual_pages.py
```

- 2冊の `main.pdf` を読み、索引の頁番号が指す頁に、その用語の節や症状の行があるかを照合します。違えば一覧を表示して失敗します。
- 字と地の濃さの比が4.5:1（18pt以上は3:1）に届かない所も、一覧を表示して失敗します。章扉の飾りの英字は対象外です。
- 使っている高さが4割に届かない頁は、番号を表示するだけで失敗にはしません。章末なら問題ありません。章の途中なら、表や図の送りを見直します。

### 絵と画面を作り直す

```powershell
python scripts/manual_figures/scenes.py
python scripts/manual_figures/screens.py
```

- `scenes.py` は、基本ルールブックの場面の絵を `figures/` に作ります。作例の数値を変えたら、同じファイルの `SCENES` を直して動かします。名前を付けると、その絵だけを作ります（例：`scenes.py guard_win`）。
- `screens.py` は、空のDBで本物のアプリを動かし、操作ガイドの画面と、枠と番号の位置（`figures/marks.json`）を作ります。アプリの画面が変わったら動かします。`screens.py data` のように組の名前を付けると、その組だけを撮り直します（`session` は卓の画面、`data` はユニット管理の画面）。5000番が空いている必要があります。
- どちらも Playwright と Google Chrome を使います。画面のルーム名・参加コード・ユーザー名は撮影用に作ったものです。

### 仕上げの検査

`python scripts/build_publications.py`（組版の警告0件）、`python scripts/check_manual_pages.py`、`python scripts/check_ruby_clearance.py`、`python scripts/check_manual_wording.py`、`python scripts/check_text_encoding.py`、`python scripts/check_mojibake_markers.py --include-manuals`、`git diff --check`。
