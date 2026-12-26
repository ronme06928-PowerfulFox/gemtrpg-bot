# 説明動画の制作

## 現在の動画

「1ラウンドの流れ」v4を、[確定台本](01_1ラウンドの流れ/narration-v4-dialogue.md)と[絵コンテ](01_1ラウンドの流れ/storyboard-v4.md)で制作し、ユーザーの通し確認を待っています（計画54 §8 のN4）。確認用は `_local/round/out/deck.html`（Git管理外、4分23秒、約6MB）です。作り方は下の「v4の作り方」にあります。

v3は今のルール・画面と食い違うため公開しません。通し確認が済んだら、v3の原稿・スクリプト・egatari 0.6.3をまとめて外します（それまでの記録はGitの履歴に残ります）。`narration.md`・`round.json`・`voice/config.json` はv4の物に替わったので、v3はもう組み直せません。以下の3段落はv3の記録です。

計画54 R3の「1ラウンドの流れ」v3を、[確定台本](01_1ラウンドの流れ/narration-v3-dialogue.md)と[承認済みの16カット](01_1ラウンドの流れ/storyboard-v3.md)で制作しました。今のルール・画面と食い違うため公開せず、v4として作り直します（計画54 §8）。以下はv3の記録です。最新は `01_1ラウンドの流れ/out/deck-v3-latest.html`（Git管理外）、通常の再生ボタン付き表示・字幕Aが初期ONです。252.24秒、10MB未満。指定された2枚は `_local/round-v3/` にあります。MP4・公開・pushは行いません。

味方HP100・MP10・FP0／敵HP30・MP6・FP0、速度6／4、最終威力9対6、敵HP21、勝利FP1、終了時FP3／2を保ちます。本物のパネルの名前0.5秒・威力1.2秒・攻撃0.7秒・勝敗2.2秒は等倍で、説明は段階末尾に置きます。最後のクレジットは5秒です。

R2.5の声キャッシュを本編 `voice/cache/` へ移し、試作・旧v2確認出力・置き換えた台本変更案を片付けました。再生成用の原音・音声・フォント・R1の記録は残します。F01への統合と計画53の完了処理は通し確認後です。

## 修正の進め方

修正の依頼は「動画READMEの修正の進め方で、次を直して」と、直す点だけを書きます。次の前提と確認の手順は毎回共通で、依頼文には繰り返しません（2026-10-27決定、計画54§3）。

### 毎回の前提

- 正本は[計画54](../../manuals/planned/54_Explainer_Video_Series_Plan.md)。決定は§3、台本の合意は[計画53](../../manuals/planned/53_Explainer_Video_Plan.md)§5と計画54§3にあります。
- ルールは基本ルールブックの原稿、GMの操作は操作ガイドに従います。推測で補いません。
- 読み上げる文は、依頼に書かれたもの以外は変えません。依頼に決定が含まれるときは、計画54§3へ1行で記録してから作業します。
- 声は変わった段階だけを作り直し、ほかはキャッシュを使います。SE＋6dB、ダイス確定音4回、共通クレジット5秒を保ちます。
- 軽い確認・通し確認は音声入りHTMLで行います。MP4は書き出さず、出すかは公開段階で決めます。以下の過去のMP4制作記録より、この方針を優先します。
- アプリ本体（`static/`・`app.py`）は変更しません。pushとDiscordへの投稿はしません。F01への統合と計画53の完了処理は、ユーザーの通し確認の後に行います。
- 段階ごとにローカルコミットします。コミット前に、指定のPythonで文字コード検査2本を通します。

### 軽い確認（ふだんの修正）

- 最新原稿を `--embed-audio` で音声入り単一HTMLへビルドします。部分動画も本編MP4も書き出しません。
- `npm run check` がエラー0で、`node --test` のテストが通ることを確かめます。
- ブラウザでHTMLの時刻を指定し、直した場面を0.25秒ごとに撮影します。直した点と前後の境目を確認し、境目の細かい確認が必要なときは0.1秒刻みで撮影します。MP4からのコマ抽出は行いません。
- 報告は数行にまとめます：最新の音声入りHTML、比較画像1枚、何をどう直したか、作り直した声の段階。
- 計画54§11の制作記録には、何を直したかを数行で書きます。測定値の細目は書きません。

### 仕上げの確認（公開の直前に1回）

ユーザーが通し確認に入る前、または公開の直前に1回だけ行います。

- 「S2-2の音声生成・HTMLビルド・確認」の手順で最新の音声入りHTMLを作ります。公開用にMP4を出すかは、この段階で別途判断し、自動では書き出しません。
- HTMLを最後まで再生し、声・字幕・SEの同期、クリップがないこと、最後の5秒を確かめます。すべての境目の前後1秒はブラウザで時刻を指定して0.1秒ごとに撮影します。
- 巻き戻しと途中への移動、HTMLのオフライン再生、ルールの数値（速度・威力・HP・FP）、GMの吹き出しと操作ガイドの手順、文字の大きさ、ロゴを確かめます。
- 結果は計画54§11と、このREADMEの検証結果の節に残します。

### 片付け

確認用の出力は原稿から作り直せるので、ためずに消します（2026-10-27決定）。

- `out/` には最新の確認用だけを置きます。新しく書き出す前に、前の確認用の出力（HTML・MP4・コマの画像）を消します。比較のために前の版を残すのは、その修正の確認が終わるまでです。
- `_local/` の確認デッキの出力（`s1-components/out/`・`s2-storyboard/out/` など）と `media-temp/` も同じ扱いです。作業用スクリプト・ダウンロードした素材の元ファイル・ログは消しません。
- 声のキャッシュ（`voice/cache/`）と `audio/` は小さく、VOICEVOXを起動せずに同じ声で作り直せるので残します。
- シリーズが一区切りしたら、公開したHTML（MP4を出したならそれも）だけを `out/` の外の決まった場所へ移し、`out/` を空にします。新しい回を作る予定がなくなったら、VOICEVOX（約3.8GB）も消してかまいません。版と起動の手順は「S2-2の音声生成・HTMLビルド・確認」にあり、同じ版を入れ直せます。

### ブラウザでのコマ確認

フォントと画像の読み込み完了後、egatariの `DECK.seek(i, k, t)` で場面・段階・その段階の秒数を指定します。境目の段階0では、直前の場面を最終状態で描いてから移ります。描画を2フレーム待ってPNGを撮り、別の時刻へ移動して戻っても同じ見え方になることを確認します。既存の `verify-sync-timing.mjs` と `verify-round-boundaries.mjs` がこの方法でHTMLを検査・撮影します。MP4用の検証スクリプトは今後の通常確認では実行しません。

### 語りと字幕の整理（2026-10-27）

タイトル画面で今回の内容を紹介し、導入ではスキルの固有名を先に出しません。スロットの丸の用語説明を速度決定より前へ置き、結果の語りは速度値・最終威力だけにします。複数文は文ごとに語りの段階を分け、字幕と音声を同時に切り替えます。長い一文は無理に分けません。字幕のかぎ括弧は残し、VOICEVOXへ渡す読みだけから「」を除いて、括弧の終わりの不自然な間を避けます。効果枠は終了時に1回だけ広げ、次の段階でも広がった状態を保ちます。変更した文・区切り・読みの原音だけを再生成します。

今回のHTMLは12カット・45段階、176.85秒。23原音を生成し21原音をキャッシュから再利用しました。内訳は `out/voice-narration-review.json`。品質エラー0・警告13、12テスト通過。`verify-narration-review.mjs` がブラウザで時刻を指定し、253枚の0.25秒刻みPNGと往復状態を確認します。一覧は `out/narration-review/overview.png`、詳細は同フォルダの `browser-report.json`。MP4は作成しません。

## 過去の制作記録

以下のMP4生成・抽出手順は当時の記録です。今後の確認には使わず、上のHTMLによる手順を適用します。

### C07と境目の修正方針（2026-10-27）

C07は段階1をダイスだけの2.6秒、段階2を従来の語りにし、式は段階1で確定させます。比較札は段階2の文末markの後に表示します。読み上げる文字と4回の確定音は維持します。C04の白さは、マッチ矢印のspotが周囲を白く覆うことが原因なので、白い覆いのないcircleへ変えます。修正場面は--onlyで生成し、境目は全11か所の前後1秒を0.1秒刻みの短い確認映像で調べます。本編全体は書き出しません。

再現は通常のprepare（--voice）とbuild（--embed-audio）の後、出力HTMLを `out/deck-v2-enemy-boundaries.html` へコピーします。`verify-round-boundaries.mjs` がC07と全境目を検査し、231枚のPNGを保存します。rendererの--onlyには `s-selection:2,s-resolve:0,s-resolve:1,s-power-enemy:0,s-power-enemy:1,s-power-enemy:2`、--outには `out/v2-enemy-boundaries/render` を指定します。未選択の29段階がないという通知は部分生成のためで、全編へは連結しません。指定Pythonで `scripts/verify-round-boundaries-video.py`（この動画フォルダ内）を実行すると、選択した6クリップの入力を照合し、`revised-scenes.mp4`・`all-boundaries.mp4`・`comparison.png`・`all-boundaries.png` と実コマの照合記録を作ります。境目用MP4は0.1秒ごとの画像を10fpsで並べた確認用の無音動画です。

確認結果：品質エラー0・警告13（語りなしのダイス段階が1件追加）、10テスト通過。全11境目の231コマと巻き戻し、実MP4との画素照合、C07の語り中21コマで出目・＝6・文末の比較表示を確認しました。比較画像と境目一覧も目視確認済みです。声の再生成は0、35原音すべてキャッシュを使い、確定音は合計4回のままです。修正場面の動画は約21.3秒、全境目の確認動画は23.1秒で、両方とも最後までデコードできました。

### 最新本編の書き出し（2026-10-27、軽い確認）

直前の依頼で音声入りHTMLを `out/deck-v2-latest.html` へ書き出しました。前回確認したC07・C04修正版とSHA-256が一致し、24音声を埋め込み、声・SE・台本・動きの変更や声の再生成はありません。品質検査はエラー0・警告13、10テスト通過。

本編MP4は3群で生成し、正規rendererが35段階の入力と最終・中間PNGを照合して連結しました。HTMLのみで確認する方針への変更後に状態を確認した時点ですでに生成済みだったため、`out/v2-latest/full.mp4` に当時の成果物として保存しています。追加のMP4確認・コマ抽出は行っていません。以後の確認ではHTMLを使い、MP4を出すかは公開段階で判断します。

## 版と環境


- Windows 11、Node 24.22.1（上流の対応範囲は ^22.23.4 / ^24.22.1 / >=26.12.1）、Typst 0.15、Microsoft Edgeを使います。
- Pythonが必要なときは `C:/Users/yharu/anaconda3/python.exe` を使います。
- egatari-studioはアプリのリポジトリの外に置き、版を固定します。v4からはタグ `v0.7.0`
  （コミット `f84408ebd3b553fcff64eab58f2a09e0b0ea9ec7`）を使います。
- v3までの手順とスクリプトは `v0.6.3`（コミット `bfb9a41b56d5998bf09db378c3eb21fef60ef42f`）のままです。v3を片付けるN4で、一緒に外します。
- [公式README（v0.7.0）](https://github.com/egatari/egatari-studio/blob/v0.7.0/README.ja.md) と
  [リファレンス（v0.7.0）](https://github.com/egatari/egatari-studio/blob/v0.7.0/docs/reference.ja.md) を参照します。

PowerShellで初回だけ実行します。

```powershell
git clone --branch v0.7.0 --depth 1 https://github.com/egatari/egatari-studio.git C:/Users/yharu/tools/egatari-studio-0.7.0
npm --prefix C:/Users/yharu/tools/egatari-studio-0.7.0 ci --ignore-scripts
```

`git clone` は注釈付きタグを経由してdetached HEADにします。タグのコミットを使うため、そのままにします。
アプリ本体の `package.json`・依存関係・`static/` は変更しません。

### N2の比較（2026-12-26）

v3の同じ原稿を0.6.3・0.6.26・0.7.0で組み、全64段階を3時点ずつ、192枚で比べました。時間割（252.24秒）と埋め込み音声は同じです。0.6.3との違いは字の輪郭だけで、配置・折り返し・色は同じに見えます。0.6.26と0.7.0は158枚が完全に一致し、残りの34枚も1階調の差でした。HTMLは6.77MBから5.38MBに減ります。

品質チェックは3版ともエラー0、警告は29・37・47です。増えた分は、古い書き方の部品（`DECK.define`）と、本文枠の移動の知らせです。v4の部品は `egatariParts.define` で書きます。プラグインでは入れず、これまでどおり版を固定した複製を使います。

### v4の作り方（N3・N4、2026-12-26）

アプリの盤面を写さず、本番のコードをそのまま動画の中で動かします。画面は時刻だけで決まるので、止める・戻す・飛ばすが自由にできます。

| ファイル | 役割 |
| --- | --- |
| `scripts/record-round.py` | 空のDBでアプリを起動し、出目を固定して1ラウンドを戦わせ、`01_1ラウンドの流れ/round.json` へ記録する。台本の数値（速度6・4、威力9・6、敵HP21、FP3・2）と違えば止まる |
| `common/board/host.js` | iframeの中身。記録から場面（ROUND 1・宣言・マッチ・解決開始・対決・終了・ROUND 2など）を作り、`Board.draw({ scene, t, … })` で描く。本番が鳴らす音と、要素の場所も返す |
| `scripts/build-board-host.mjs` | 本番のJS・CSSと絵・字体を、外に何も頼らない1枚のHTML（約1.5MB）にまとめる。実時間で動く塵と、操作の道具は出さない |
| `common/components/battle-board/` | そのiframeを開き、時間割どおりに場面・カメラ・札・赤枠・字幕を動かす部品 |
| `scripts/round-scenes.mjs` | 時間割。絵コンテの順に、画面の動き・台詞・間・効果音を上から並べて書く。間やカメラを直す時はここ |
| `scripts/voice.mjs`・`scripts/sound-mix.mjs` | 声を作る（読みは `voice/config.json`）・音を1本に重ねる |
| `scripts/prepare-round.mjs` | 全部を `_local/round/` に集めて、1本のHTMLに組む。札の文字もここ |
| `01_1ラウンドの流れ/narration.md`・`round.css` | 台本（`{cue}` は画面を動かす所）・札と字幕の見た目 |

```powershell
C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/record-round.py
```

```powershell
node typst_manual/動画/scripts/prepare-round.mjs
```

2つ目は約30秒です。新しい台詞や読みがある時だけ、先にVOICEVOXを起動します。アプリの盤面のコードやCSSが変わったら、組み直すだけで動画にも入ります。スキルや戦闘の計算が変わった時は、記録も取り直します。

作る時の注意：

- 盤面の用意には1〜2秒かかります。デッキの先頭で `DECK.ready` を盤面の用意に合わせ、再生・検査・MP4の書き出しを待たせます（`prepare-round.mjs` の `WAIT`）。
- 盤面は1枚のスライドに1つだけ置き、場面を段で進めます。題とクレジットも、同じスライドの上に重ねます。
- 9→4→9の数え直しは174〜197コマです。172で止めて198へつなぐと、駒の位置もほぼ動きません。
- 題字と解決開始は、本番のアニメーションを止めて時刻を指定します。CSSの動きと切り替えは全て切るので、増減した数字の光のように「動きが終わったら外す」印は、`host.js` で外します。
- 字幕は部品が時間割どおりに出します。egatariの字幕は、無言の間がある段で切り替えの時刻がずれるため使いません。
- 「勝利」が字幕に隠れるので、対決の間は盤面を34px上へずらし、空いた下端は床の映り込みで埋めます。
- アプリの効果音は、声と並べても聞こえるよう、アプリの音量を最大にした時の大きさで鳴らします（アプリの初めの値のままだと、題字の音が声より約20dB小さい）。

確認したこと（2026-12-26）：品質チェックはエラー0（警告2件は、声のない題とクレジットの段）。別々に開いた2枚で73の時刻をばらばらの順に描いて比べ、差は1枚だけ26階調（手札の見出しの縁）、ほかは2階調以内。通し再生は、頭・105秒・157秒からの各40秒で、時刻の逆戻りはなし。MP4の書き出しはまだ試していません。

### R0の比較（2026-11-04）

[CHANGELOG（0.4.6〜0.6.3）](https://github.com/egatari/egatari-studio/blob/v0.6.3/CHANGELOG.md)と[移行手順](https://github.com/egatari/egatari-studio/blob/v0.6.3/docs/migrating-0.x.ja.md)を確認しました。既存原稿は全スライドにidがあり、台本の鍵も対応するため、ids・unpackや台本の書き換えは不要です。v0.6.4のタグも存在しますが、R0の依頼で指定されたv0.6.3を使います。R0では旧版を残して比較し、比較後の削除は下記に記録しています。

原稿・台本・部品の見た目を維持し、gemuriaのtokens.cssへ `--emph-hue: 27` と `--muted: #6e6e6e` を追加しました。継承元defaultで変わった強調色（旧oklch(0.52 0.21 27)→#BE3012）と灰色（#6e6e6e→#5C5853）を元へ戻します。盤面内の強調色#ad2840・控えめな字#4a4a4aと、GMの札#a8457fは部品側の指定を保ちます。

品質チェックはエラー0・警告22。既存のnarrMissing 13件（入場11、無言のダイス1、クレジット1）に、新設されたtextContrast 9件が加わりました。対象はC01〜C07・C09・C11のFP数字（白字／オレンジ地、2.16:1）。R0では色を維持し、警告を隠さず検査の期待値を合わせます。`verify-s2-quality.mjs --main` は件数と警告の種類を検査し、非表示の長い見出しを拒否する負例も残します。

声は44原音すべてキャッシュ、再生成0。SE＋6dB、ダイス確定音4回、末尾5秒を維持します。12カット・45段階・176.85秒と埋め込み音声34本も同じです。字幕の折り返しは全45段階の代表時刻、11境目の前後1秒（0.25秒刻み）、末尾5秒、mark表示中の計186組で変更0件でした（変更箇所の一覧は空）。段階表示・GM・markの実際の色も一致。動画モードではツールバーと表示用ハンドルが出ず、見出しは非表示のままです。13テスト、111状態の巻き戻しと34音声のオフライン再生・デコードも通過しました。

容量はHTML内のdata URI（base64の文字を含む）を種類ごとに数え、残りのscriptを部品／プレーヤーへ分けました。その他は本文・CSS・JSON・マークアップです。

| 内訳（byte） | v0.4.5 | v0.6.3 |
| --- | ---: | ---: |
| 音声 | 1,727,044 | 1,727,044 |
| 画像 | 47,193,262 | 47,193,262 |
| フォント | 1,826,698 | 1,826,698 |
| 部品JS | 15,324 | 15,324 |
| プレーヤー等JS | 177,584 | 306,007 |
| その他 | 234,937 | 246,923 |
| 合計 | 51,174,849 | 51,315,258 |

増分は140,409 byte（約0.27%）。画像が新HTMLの約92%を占め、音声・画像・フォント・部品JSの容量は同じです。R0では容量を減らすための素材や構造の変更は行いません。

画像の大半は、背景（data URIで3.81MB）と立ち絵2枚が、それぞれ11回ずつ埋め込まれていることによります。減らし方は計画54の「再開の段階」で扱います。

旧版の `C:/Users/yharu/tools/egatari-studio`（v0.4.5）は、比較を終えた2026-11-04に削除しました。必要になったら、タグ `v0.4.5` から入れ直せます。`01_1ラウンドの流れ_R1/README.md` の手順にある旧版のフォルダは、R1を作った当時の記録です。

比較を再実行するときは、切替前のHTMLを一時的に `out/deck-v2-before.html` として残し、新版を通常手順で `out/deck.html` へ組んでから実行します。確認が済んだら旧HTML・個別PNG・比較JSONを削除し、新HTMLを `deck-v2-latest.html` へ移して一覧PNGだけを残します。声キャッシュと再生成に必要なaudioは残します。

```powershell
node typst_manual/動画/scripts/verify-r0-upgrade.mjs C:/Users/yharu/tools/egatari-studio-0.6.3 deck-v2-before.html deck.html
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/summarize-r0-upgrade.py deck-v2-before.html deck.html
node typst_manual/動画/scripts/verify-s2-quality.mjs --main
```

### R0.5の軽量化（2026-11-04）

egatari v0.6.3の `inlineExternal` は、同じパスでもimg srcやCSS urlの出現ごとにdata URIへ置き換えます（`kit/core/build-core.mjs`）。背景・味方・敵のimgを11場面で作っていたため、同じ3画像が11回ずつ入っていました。v2生成時に画像を共有CSSの変数へ1回ずつ定義し、各場面から参照する形へ変更しました。冒頭とクレジットのロゴも共有し、元PNGを加工せず1回だけ埋め込みます。実HTMLの画像data URIは重複なしの4個です。再生中にURLを差し替える処理はありません。

背景は元の1672×941pxのまま、WebP品質95・method 6を採用しました。PNG・可逆WebP・品質95/90/85を並べ、空・階段・石畳の細部を確認して選びました。背景は非可逆圧縮なので画素差はありますが、720pの画面で見え方を維持します。立ち絵は可逆WebP・quality 100・method 6・exact指定で、透明部分を含むRGBA画素が元PNGと完全一致することを検査しました。

| 素材（byte） | 元PNG | 採用WebP |
| --- | ---: | ---: |
| 背景 | 2,857,390 | 577,622 |
| 味方 | 167,353 | 134,598 |
| 敵 | 183,096 | 138,950 |

背景の候補は可逆2,026,714 byte、品質90が409,366 byte、品質85が309,544 byte。品質95を細部と容量のバランスで選びました。変換済みWebPをGitに置き、通常のprepareはコピーと元画像／変換結果のhash照合だけを行います。原稿・台本・音声・部品の動きは変更しません。

| HTMLの内訳（byte、base64込み） | 軽量化前 | 軽量化後 |
| --- | ---: | ---: |
| 音声 | 1,727,044 | 1,727,044 |
| 画像 | 47,193,262 | 1,207,051 |
| フォント | 1,826,698 | 1,826,698 |
| 部品JS | 15,324 | 15,324 |
| プレーヤー等JS | 306,007 | 306,007 |
| その他（本文・CSS・JSON等） | 246,923 | 249,826 |
| 合計 | 51,315,258 | 5,331,950 |

約89.6%削減、10,000,000 byte未満です。品質エラー0・警告22（語りなし13、FPのコントラスト9）を維持。16テスト、111状態の巻き戻しと途中8地点のPNG往復、34音声のオフライン再生・デコードを確認しました。声は44原音すべてキャッシュ、再生成0。変更前後の186組（代表・11境目の前後・タイトル・末尾5秒・mark表示中）で字幕の改行・色・タイムラインと埋め込み音声が一致し、画像の欠けやちらつきは見つかりませんでした。一覧の末尾に背景の画質候補もまとめています。R1へ進む前の新たな判断事項はありません。

```powershell
# 素材・変換設定を更新するときだけ実行（PillowのWebP対応が必要）
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/prepare-video-images.py --compare
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/prepare-video-images.py
# 通常のprepareと--embed-audioビルド後、旧HTMLと比較する
node typst_manual/動画/scripts/verify-r0-upgrade.mjs C:/Users/yharu/tools/egatari-studio-0.6.3 deck-r05-before.html deck.html --r05
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/summarize-r0-upgrade.py deck-r05-before.html deck.html --r05
```

確認後は、旧HTML・個別PNG・画質候補のWebP・比較JSONと一時圧縮キャッシュを削除し、最新HTMLと `r05-comparison-overview.png` だけを残します。元PNG・採用したWebP・声キャッシュとaudioは残します。

## 置き場所

- `parts/assets.typ`：本の宝石・ダイスを書き出すTypstソース。
- `01_1ラウンドの流れ/`：全編のHTML・台本・CSS・テーマ・画像・SVG・SE・声の設定。
- 同デッキの `components/round-cut/index.js`：カットごとの(k,t)と音声cueを共通部品へ配線します。独自タイマー・乱数・CSSアニメーションは使いません。
- 同デッキの `voice/config.json`：固定版・声・読み・話速等。`voice/events.json`：SEの同期点。`timeline.json` は声の長さから再生成します。
- `common/`：動画間で共用するクレジットの生成関数・CSS・作品名と発行元。タイトルと使用素材は各デッキの `credits.json`。
- `common/assets/ruins-battle.png`：未加工の背景。立ち絵の元PNGはデッキの `images/` に残します。
- `common/assets/video/`：変換済みの背景・立ち絵WebPと、元画像／変換後のSHA-256を記録した `manifest.json`。Git管理し、通常ビルドでは変換しません。同じ変換結果を使い、ビルドにPythonを必要としないためです。素材や設定を更新したときだけ、指定Pythonで `scripts/prepare-video-images.py` を実行します。
- `common/shared-images.mjs`：画像名と共有CSSの生成。prepareがデッキ内へWebPをコピーし、`shared-images.css` のCSS変数へURLを1回ずつ書きます。各場面は `data-video-image="ruins"` などで参照し、URLを書きません。背景はcoverと元の位置・倍率、立ち絵とロゴはcontainを保ち、画像の説明はroleとaria-labelに残します。
- R1の解決パネルの画像も、元画像を共通素材またはデッキの `images/`、変換済みを `common/assets/video/` に置き、同じ表と共有CSSへ追加します。パネル側は `data-video-image` と寸法・配置だけを持たせ、場面ごとのimg src・CSS urlで同じ画像を繰り返し埋め込みません。アプリ本体からの取り出しはR1で扱います。
- `scripts/prepare-round-v3.mjs`：共通クレジットをデッキ内へ配置し、全編の声とSEを生成します。
- 同スクリプトはアプリの `static/audio/dice-roll.mp3` を読み取り、`sfx/imported/` へコピーします。この素材コピーはGit管理外です。出典・動画利用条件は[SEの記録](01_1ラウンドの流れ/sfx/README.md)を参照してください。
- `scripts/prepare-voice.mjs`：R1とv2が使う音声生成処理。WAV処理は `r1-audio.mjs` を共有します。
- `scripts/verify-round-v2.mjs`：全編の数値・巻き戻し・字幕・音声・ロゴ・効果枠・クレジット・自動再生をブラウザで確認します。
- `out/`：単一HTML・PNG・MP4。`audio/`：生成WAVとmanifest。`voice/cache/`：原音WAVとVOICEVOX query。これらの生成物はGit管理外です。
- `_local/`：ローカル確認用。共通クレジット単体の見本は[専用手順](common/README.md)で再生成します。

## R1 解決パネルの試作（2026-11-04）

2026-12-25：アプリの解決パネルと演出一覧の `panel_css.mjs` は、盤面の再生に替わってなくなりました（計画73）。このため `prepare-r1-resolve.mjs` と `prepare-round-v3.mjs` は今のソースでは動きません。旧い動画を作り直す時は、計画73より前のコミット（`8cabbb19`）を別の作業フォルダに出して使います。以下は当時の記録です。

本編とは別の `_local/r1-resolve/` に、計画53§6の基本の一太刀どうし（威力9対6、敵HP30→21、味方FP0→1）だけを音声なしで組みます。最新は `out/r1-resolve-latest.html`、比較一覧は `out/r1-resolve-comparison.png`。[Q10の全小文字・Q11・容量・判断事項](r1-resolve-review.md)を確認してからR2へ進みます。今回R2・v3本編には入っていません。

`scripts/prepare-r1-resolve.mjs` は、本番JSの依存グラフとパネルCSSを作業フォルダへ同じ内容で写し、その写しからegatari部品をbundleします。CSSの抽出は演出一覧の `extractResolvePanelCss` を再利用。`r1-resolve-native.mjs` に本番の非公開描画APIとの接続を集め、アプリ専用の時計・Socket・SE・自動進行は動かしません。画像はR0.5の共有CSS参照です。名前→威力→攻撃→勝敗の中は本番と同じ速さで、末尾の姿を1秒保持します。HTMLでは左右キーで段階を見比べ、Aキーで通し再生できます。

```powershell
node --test typst_manual/動画/scripts/test-r1-resolve.mjs
node typst_manual/動画/scripts/prepare-r1-resolve.mjs
node typst_manual/動画/scripts/verify-r1-resolve.mjs
$r1Dir = Join-Path (Get-Location) 'typst_manual/動画/_local/r1-resolve'
node C:/Users/yharu/tools/egatari-studio-0.6.3/kit/check.mjs "$r1Dir/deck.html" --json > "$r1Dir/out/quality.json"
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/summarize-r1-resolve.py
```

検証は、段階途中・末尾・境界の63時刻と、本番ソースを直接組む参照、演出一覧の同作例3時刻を通常GPUで比較します。本番参照51時刻・一覧3時刻は全画素一致。往復は62時刻が完全一致、勝敗0.25秒の29画素に1階調の差が残り、厳密なPNG一致は未達です。Egatari標準のPNG比較と微小差の上限検査で記録します。品質はエラー0・警告7（音声なし6段階、アプリ指定フォントの未埋め込み）。小文字は品質チェックだけでは拾えないため、実測一覧も残します。本番ソースのコピーとSHA-256記録の照合、必須依存のbundleテストがQ11の検査です。

確認後は、最新HTML・比較一覧と `logs/` の測定記録だけを残します。個別PNG・比較専用HTML・写した本番ソース・生成途中のCSSやbundleは片付けます。prepareから再生成でき、アプリ本体と本編の原稿は変更しません。

## R3 v3の通し確認用HTML（2026-11-05）

2026-11-06「効果音版の通し確認」：長い気づく間・話題移動・場面間は字幕の箱を消し、次の発話で出す。短い会話の間は残す。印の描画／保持で段を延長せず、egatariの印の描画器へ次の文末までの持ち越し予定を渡す。「出目の値」を含む1部分だけ再合成し、ほかの50部分は再利用した。効果音ラボの決定ボタン34・パンチの素振り3・ページめくり2へ差し替え、同じ基準から6dB上げた。元ファイルのページ・名前・SHA-256は `sfx/README.md`。共通クレジットを中央揃えの声1組・効果音1行・本への参照・小さな発行元へ整理し、クレジットの段は5秒にした。全体252.24秒、画像は `_local/round-v3/slots-before-question.png` と `credits-final.png`。


2026-11-06「間の設計の通し確認・効果音」：共通の間の規則は保ち、空スロットと矢印を尋ねる前だけ表示完了から1.5秒を確保した。C04は説明役の台詞後に味方の灰色破線を0.5秒で伸ばし、完了から1秒おいて敵を伸ばす。灰色を変えず太い線と暗い縁を加え、囲みの対象を2本の矢印のグループへ狭めた。追加SEは既存Kenney CC0と自作3音のみで、音源・音量は `sfx/README.md`。同時のスロット／GMのポンッは1回とし、囲みには鳴らさない。51部分の声を再利用し生成0、全体258.47秒。今回の2枚は `_local/round-v3/ally-arrow-only.png` と `arrow-mark-complete.png`。


2026-11-06「間の設計」：`scripts/round-v3-flow.mjs` に見せる動きの予定と一拍の共通規則をまとめた。画面の動き→落ち着き0.4秒→発話とcue／markの動き→余韻の順で、段の長さは発話と動きの遅い方に余韻を足す。会話0.6秒、同じ盤面の話題移動1.2秒、場面のフェード前後1秒を使い、囲みの描画0.5秒と保持1秒も計算に含める。部品の実時間（ダイス2.4秒、FP1.4秒、パネル各段など）は動きとして宣言し、段別のfadeLead・波形先頭の継ぎ足しを削除した。ビルドと描画は同じ `flow.json` を参照する。声の全文と読み・設定はそのまま、51部分をキャッシュから使い、生成0。最新は255.48秒、今回の画像は `_local/round-v3/slot-mark-complete.png` と `target-arrow-step-end.png`。


2026-11-06の修正：題から盤面0.8秒、盤面と解決パネルの間0.5秒、札・数字・箱0.3秒、最後のクレジットへ0.8秒のフェードを追加した。声と台本を変えず、`prepare-round-v3.mjs --cache-only` で51部分の原音を再利用（生成0）。入る物は発話前の無音で出し、消える物は発話後の無音で消す。速度の数字は説明前の無音で確定させ、ダイス音も同じ時刻へ移した。最後はフェード0.8秒の後に従来の5秒を保つ。全体225.11秒、途中の2枚は `_local/round-v3/fade-title-board.png` と `fade-board-panel.png`。


通し確認の修正：指定の2文・2か所の読みだけ4部分を再合成し、47部分はキャッシュを再利用した。読みはC03「そのあたいが」、C12「エフピーをいちえられるんです」。字幕の字は変更していない。C04は0.4秒で味方の灰色破線、1.6秒で敵の灰色破線を出し、聞き手の質問と対象の説明では灰色を保ち、マッチの説明でオレンジへ変える。技名の札は駒の間へ移した。話者交替0.6秒・同話者0.35秒・場面前0.8秒を目安に、原音の前後の無音も含めて間を調整した。本物の演出は等倍で、終端を保持して場面前の間を取る。最新は203.91秒、確認画像は `_local/round-v3/c04-pending-arrows.png`・`c04-match-arrows.png`・`c04-skill-fp.png`。


R2の威力説明(b)とR2.5の字幕A・声を本編へ取り込みました。試作の独立したフォルダとスクリプトは削除し、作りは `scripts/prepare-round-v3.mjs`・`prepare-round-v3-support.mjs`・`resolve-panel-runtime.mjs` に移しました。本番の依存をビルド前に `_local/round-v3/vendor/` へ写してbundleし、本編の `components/resolve-panel/` から使います。盤面は既存部品と `components/round-cut/index.js`。字幕とGMの重なりを避けて盤面を30px上げ、GMを中央へ移しました。

声はVOICEVOX 0.26.0、説明役は冥鳴ひまり・ノーマル14（速さ1.1、音高0、抑揚1.03）、聞き手は春日部つむぎ・ノーマル8（速さ1.08、音高0、抑揚1.0）。前後0.08／0.10秒、24kHzモノラル、音量I=-20／TP=-3、区切り0.12秒はR2.5のままです。10の原音を再利用し、新規は41の変更部分。以降の再ビルドは51部分がキャッシュです。スロット・宣言・FPのSEはv2を引き継ぎ、威力の音はR2.5と同じ1回です。

CinzelとZen AntiqueはGoogle Fontsの正本から取得し、使う文字だけWOFF2にしました。双方SIL Open Font License 1.1で、埋め込み・再配布可能です。`common/fonts/` に元字体・サブセットと著作権／OFL全文、HTMLの `font-licenses` に両方の著作権／OFL全文を残します。Yu Gothic UIは配布用CSSでBIZ UDPGothicへ置換します。Cinzelを読み込んだロール前後で9が下がらないことを目視確認しました。

再生成（固定版VOICEVOXを起動してから、リポジトリ直下）：

```powershell
$egatariDir = 'C:/Users/yharu/tools/egatari-studio-0.6.3'
$deckDir = 'typst_manual/動画/01_1ラウンドの流れ'
node typst_manual/動画/scripts/prepare-round-v3.mjs
& C:/Users/yharu/anaconda3/python.exe typst_manual/動画/scripts/prepare-video-fonts.py
node "$egatariDir/kit/build.mjs" "$deckDir/deck.html" --embed-audio
Move-Item -LiteralPath "$deckDir/out/deck.html" -Destination "$deckDir/out/deck-v3-latest.html" -Force
node "$egatariDir/kit/check.mjs" "$deckDir/deck.html" --json
node --test typst_manual/動画/scripts/test-*.mjs
```

字体の正本：[Cinzel OFL](https://github.com/google/fonts/blob/main/ofl/cinzel/OFL.txt)、[Zen Antique OFL](https://github.com/google/fonts/blob/main/ofl/zenantique/OFL.txt)。品質チェックはエラー0・警告28（無言の入場・演出20、既存盤面の白字FPのコントラスト8）、既存テスト19件が通過しました。今回の確認は品質チェック・既存テスト・指定6時点の目視だけです。巻き戻し・画素比較・MP4は行っていません。ユーザーの通し確認後に仕上げの確認を行います。

## 部品の書き出し


リポジトリのルートから実行します。`manual_theme.typ` の `gem-shape` と `die` を直接呼びます。
ルビーの色も `gems.at("4")` から取得し、輪郭やダイスの目を描き直しません。
SVGはegatariの作業フォルダ内に置きます。作業フォルダの外への参照はegatariに拒否されます。

```powershell
$videoDir = Join-Path (Get-Location) 'typst_manual/動画'
$figDir = Join-Path $videoDir '01_1ラウンドの流れ/figs'
New-Item -ItemType Directory -Force -Path $figDir | Out-Null
$videoAssets = @('ruby-fill', 'ruby-wire', 'die-1', 'die-2', 'die-3', 'die-4', 'die-5', 'die-6')
foreach ($videoAsset in $videoAssets) {
  typst compile --root . --format svg --input "asset=$videoAsset" "$videoDir/parts/assets.typ" "$figDir/$videoAsset.svg"
  if ($LASTEXITCODE -ne 0) { throw "SVG export failed: $videoAsset" }
  $svgPath = Join-Path $figDir "$videoAsset.svg"
  $svgText = [System.IO.File]::ReadAllText($svgPath, [System.Text.Encoding]::UTF8)
  [System.IO.File]::WriteAllText($svgPath, $svgText.TrimEnd() + "`n", [System.Text.UTF8Encoding]::new($false))
}
```

HTMLでは `{{FIG:ruby-fill}}` のように埋め込みます。図のコンテナに `aria-label` を付け、
幅と高さをCSSで指定します（egatariは埋め込み時にSVGのwidth・heightを外します）。

## 雛形の初回確認

リポジトリのルートから実行します。`new` は空でないフォルダに書かないため、初回だけ使います。

```powershell
$egatariDir = 'C:/Users/yharu/tools/egatari-studio-0.6.3'
$smokeDir = Join-Path (Get-Location) 'typst_manual/動画/_local/m1-smoke'
npm --prefix $egatariDir run new -- $smokeDir --theme default --title 'M1 環境と部品の確認'
npm --prefix $egatariDir run check -- "$smokeDir/deck.html"
```

## S2-2の音声生成・HTMLビルド・確認

固定版VOICEVOX ENGINEを別のPowerShellで起動します。

```powershell
& C:/Users/yharu/tools/voicevox-engine-0.26.0/windows-cpu/run.exe --host 127.0.0.1 --port 50021 --no-use_gpu --cpu_num_threads 4 --disable_mutable_api --output_log_utf8
```

リポジトリのルートから実行します。

```powershell
$egatariDir = 'C:/Users/yharu/tools/egatari-studio-0.6.3'
$deckDir = Join-Path (Get-Location) 'typst_manual/動画/01_1ラウンドの流れ'
$ffmpegDir = 'C:/Users/yharu/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.1-full_build/bin'
$env:PATH = "$ffmpegDir;$env:PATH"
$videoTemp = Join-Path (Get-Location) 'typst_manual/動画/_local/media-temp'
New-Item -ItemType Directory -Force -Path $videoTemp | Out-Null
$env:TEMP = $videoTemp
$env:TMP = $videoTemp
node --test typst_manual/動画/scripts/test-r1-audio.mjs typst_manual/動画/scripts/test-credits.mjs typst_manual/動画/scripts/test-round-v2.mjs typst_manual/動画/scripts/test-opening.mjs typst_manual/動画/scripts/test-cue-effects.mjs typst_manual/動画/scripts/test-r0-theme.mjs typst_manual/動画/scripts/test-shared-images.mjs
node typst_manual/動画/scripts/prepare-round-v2.mjs $egatariDir --voice
npm --prefix $egatariDir run build -- "$deckDir/deck.html" --embed-audio
Copy-Item -LiteralPath "$deckDir/out/deck.html" -Destination "$deckDir/out/deck-v2-latest.html"
npm --prefix $egatariDir run check -- "$deckDir/deck.html"
node typst_manual/動画/scripts/verify-round-v2.mjs $egatariDir
node typst_manual/動画/scripts/verify-sync-timing.mjs deck-v2-latest.html
node typst_manual/動画/scripts/verify-round-boundaries.mjs deck-v2-latest.html
npm --prefix $egatariDir run sheet -- $deckDir --tiles --cols 3 --width 426
```

- HTMLは通信不要。字幕は開いたときからONで、操作バーの少し上（下端54px）に固定します。Aキーで声付き自動再生、Sキーで字幕の表示切替、左右で段階移動。クレジットは声の終了後5秒です。配布には通常の `--embed-audio` を使い、編集用portableは使いません。字幕本文は台本から埋め込み、初期表示はround-cutがdeck:ready時に有効にします。
- 生成入力の共通部品・motion.css・背景画像はprepareが写し、Git管理から除外します。共通部品を直接直し、写しを手編集しません。12カット固有の配線だけがcomponents/round-cutにあります。
- 原音のhashは声の識別・読み上げ文・音声設定から作ります。S2-2初版ではC02の同期用5原音とC11追加2文を生成し、20原音は再利用。今回の冒頭改訂はスロット説明だけ1原音を生成し、残り26原音を再利用しました。タイトル用チャイムはPCM合成です。
- 初回の内訳は `out/s2-voice-first-generation.json`、通常の音声・cue・SE・ピークは `out/audio-report-plus6.json`。古い台本の流用や欠損音声の無音置換は行いません。
- `out/v2-sync-review/browser-report.json` は途中・巻き戻し・オフライン音声・コントラストの検証記録、`out/v2-sync/video-report.json` は実MP4の測定記録です。
- 静止絵コンテの221秒は見積もりでした。実際の声からタイムラインを作り、尺合わせの静止は足しません。

## S2-2初版の検証結果（2026-10-27、冒頭改訂前）

- 実MP4は174.398209秒（2分54.398秒）、4185フレーム、1280×720・24fps、H.264＋AAC。全編デコードを通過し、最大ピーク-7.5dBFS。末尾5秒は120フレームの共通クレジットです。
- npm run checkはエラー0・警告12（無言の入場段階11か所とクレジットのみ）。非表示の長すぎる見出しをR-titleが検出する負例も確認しました。ユニットテスト6件、S1の65時刻の回帰検査も通過。
- 巻き戻し78状態のDOMが一致し、途中8か所のPNGは画素一致。本文27px・図24px以上、行動済みのコントラスト12.63:1。声・字幕・数値・段階・GM・SEの同期点と作例のルールを照合しました。
- 単一HTMLの22音声を全デコードし、通信を遮断して再生を確認。外部アセット参照・個人のファイルパスはなく、ロゴ・立ち絵のPNGは元のSHA-256と一致します。
- 今回は--onlyで3群を並列生成し、正規rendererの--fullで全34入力と最終／中間PNGを再照合して連結しました。部分生成の終了コード2は未選択クリップが未生成であるという通知で、最終timeline.out.jsonはcomplete=true。上の通常の一括手順でも再生成できます。
- 実MP4の12か所のフレーム変化と、締め・最後のクレジットを確認。詳細はout/v2/video-report.json、画像は同フォルダのmotion-*.png・ending-caption.png・credits-end.pngです。ユーザーの通し確認を待ち、F01統合と計画53の完了処理は保留します。

## 冒頭改訂（2026-10-27）

スロットの語りをユーザー指定の2文へ差し替え、冒頭は2.6秒のタイトルカード＋自作3音チャイムを表示します。声は冥鳴ひまりのまま、C02[2]だけ生成し、ほか21段階の26原音はキャッシュを使いました。本文の見出しは非表示を維持します。

common/opening.mjs・opening.cssが共通の題名とSEを作り、C01の段階0へ配置します。タイトル中は語りを入れず、段階1から盤面と既存の冒頭の語りに切り替えます。最初のフレームと巻き戻しで同じタイトルへ戻ります。SEの由来はsfx/README.md。

確認HTMLはout/deck-v2-opening.html、MP4はout/v2-opening/full.mp4、冒頭とスロット説明だけの見本は同フォルダのopening-and-slots.mp4、タイトルPNGはopening.png。旧out/deck-v2.html・out/v2/full.mp4は比較用に保存します。声の生成記録はout/voice-opening-revision.json。

改訂版の実MP4は179.648209秒・4311フレーム・1280×720/24fps。全編デコードを通過し、最大ピーク-7.5dBFS、タイトルSEの実MP4内ピーク-19dBFS、最後は5秒です。冒頭から声への自動再生・78状態の巻き戻し・23音声のオフライン再生を確認。品質エラー0・警告12、単体テスト8件通過。タイトル・新説明の字幕・末尾は実MP4から抽出して確認しました。

## 同期と動きの改訂（2026-10-27）

C01[2]・C03[1]・C06[1]へcueを追加し、読み上げる文字は変更していません。3段階の11原音だけを生成し、他19段階の24原音はキャッシュ。生成時の記録はout/voice-sync-revision.jsonです。

C03は前段でダイスを振り終え、結果の文に入る前に6／4をスロットへ入れます。箱は出目が確定した行と同時に表示。確定音は転がり始めから1.1秒後の出目停止位置で両陣営各1回。C06は説明中の式4＋1d2＋1d3の各項を順に縁取り、その後ダイスを式へ入れます。等号と合計は出目が入ってから表示します。

cueは前の原音の末尾なので、語の開始はpartGap 0.12秒＋prePhonemeLength 0.10秒後です。この0.22秒をJSONのwordLeadとして渡します。各部品を時刻から描き直し、強調のclassも毎回リセットします。新しい部品は追加しません。

確認用HTMLはout/deck-v2-sync.html、本編はout/v2-sync/full.mp4、C01・C03・C06だけの短い動画は同フォルダのsync-scenes.mp4です。verify-sync-timing.mjsが0.25秒刻みの期待状態・位置と比較時刻をquarter-reference.jsonへ保存し、verify-sync-video.pyが実MP4の同じコマを抽出して赤い縁取り・空の箱・速度値を照合します。quarter-frames/へ全PNG、sync-comparison.pngへ代表コマ、quarter-video-report.jsonへ結果を保存します。

修正前との比較には保存済みのout/deck-v2-opening.html・out/v2-opening/full.mp4とout/sync-before.jsonを使います。比較用出力を削除した場合は、改訂前のコミット8f36e8eの原稿から再生成します。初版v2とr3-v2もそのまま保存します。

同期改訂版の実測は181.064875秒・4345フレーム、1280×720・24fps、最大ピーク−5.4dBFSです。全編デコード、14か所の動き、末尾120フレーム（5秒）が通過しました。短い確認動画は61.439887秒です。0.25秒刻み247状態の巻き戻しと、実MP4の247コマ・853か所の縁取り照合が通過しました。修正前の空の箱6コマを負例として検出し、修正後は0コマです。味方6の表示確認／語り開始は50.75／46.64秒から40.17／47.39秒へ、敵4は55.00／50.83秒から40.42／51.58秒へ変わりました（表示確認は抽出コマの時刻）。

品質検査はエラー0・警告12、原稿一致を含む10テスト、全編78状態と途中PNG8か所の往復一致、23音声のオフライン再生・デコードを確認しました。C01[2]・C03[1]・C06[1]の11原音だけ生成し、他19段階の24原音はキャッシュを使いました。最初の生成結果はout/voice-sync-revision.jsonに保存しています。速度・威力・HP・FP・GM操作の数値と内容は維持しています。F01統合と計画53完了は通し確認まで保留します。

## テーマの共有


`_local/m2-shared-theme/` にテーマを持たない同じ原稿を置き、次の環境変数でビルドできることを確認しました。

```powershell
$env:EGATARI_THEMES = Join-Path (Get-Location) 'typst_manual/動画/01_1ラウンドの流れ/themes'
```

この状態で別デッキをビルドすると、`gemuria` の色とロゴが埋め込まれ、デッキ内テーマでの出力とSHA-256が一致しました。
設定は確認用プロセスだけに適用し、ユーザー環境には保存していません。
共有は可能ですが、今回の原稿は指定どおりデッキ内 `themes/gemuria/` に置きます。
将来の動画でもこのthemesフォルダを環境変数で参照できます。外部テーマだけを使うデッキを移動する場合は、テーマも渡すか `--portable` で含めます。

## 検証結果（2026-10-26、R3修正版）

- checkはエラー0・警告8。本文7枚の短い入場段階0と、無言のクレジット段階に口述原稿がない警告です。19の音声段階にはすべて声があります。
- テスト5件通過。実ブラウザでHP100・MP10、敵HP30→21、味方FP0→1→3、敵FP0→2、両者の行動済み、巻き戻しを確認しました。
- 赤枠をタイミングから効果全体へ広げ、カードが両者のFPへ重ならないことを確認しました。画像とロゴは元PNGと一致します。
- 音声段階の先頭・中間・末尾で字幕の欠けと盤面との重なりを検証し、全19本の埋め込みAACをデコードしました。自動再生で実際に再生位置が進むことも確認しました。
- `talk`・`lecture`・`video`で表示できる共通クレジットを採用。字幕OFFでも文字が残り、0・2.5・4.99秒の画面が一致します。
- v0.4.5では最初のスライドの段階0のアニメーション長が0になるため、表紙の読み上げを段階1から始めます。各音声段階は字幕の途中切替も含めて全長を描き、後半を静止画像で埋めません。
- 実MP4はH.264＋AAC、1280×720・24fps・3903フレーム、162.648秒です。全編のデコード検査を通過し、最大ピークは-7.5dBFSでクリップなし。`out/r3-v2/video-report.json`へ測定値を保存しました。段階ごとのフレーム丸めを含み、タイムラインとの差は0.202秒です。
- 実動画から取り出した `out/r3-ending-caption.png`、`out/r3-credit-frame.png` で締めの字幕とクレジットを確認しました。矢印・赤枠・FPは全編ブラウザ検証でも確認しています。
- R3ではVOICEVOX queryのモーラ列で、スキル名を含む3か所の「ヒトタチ」を確認しました。アプリ既存音とデッキ内コピーのSHA-256一致、速度・威力で各2回のダイス音が結果の確定時にだけ鳴り、別の確定tickを重ねないことを検証します。Springin’ Sound Stockの出典を追加した4行のクレジットも画面内に収まります。
- Anacondaのffmpeg 4.2.2は `-fps_mode` に非対応です。上記手順で9.0.1をプロセス内だけ優先します。AAC圧縮キャッシュのrenameが制限される場合はTEMP/TMPを上記のローカル作業領域へ置きます。

コミット前に実行します。

```powershell
& C:/Users/yharu/anaconda3/python.exe scripts/check_text_encoding.py
& C:/Users/yharu/anaconda3/python.exe scripts/check_mojibake_markers.py
```
