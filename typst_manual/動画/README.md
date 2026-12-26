# 説明動画の制作

台本・画面・間・音の決まりは[F01 Part 14](../../manuals/implemented/F01_Operations_Manual.md#explainer-videos)、次の回と題材は[計画54](../../manuals/planned/54_Explainer_Video_Series_Plan.md)にあります。

## 現在の動画

「1ラウンドの流れ」v4（4分23秒）。[確定台本](01_1ラウンドの流れ/narration-v4-dialogue.md)と[絵コンテ](01_1ラウンドの流れ/storyboard-v4.md)で制作し、2026-12-26にYouTubeの限定公開で公開しました（[題名と説明文](01_1ラウンドの流れ/youtube.md)）。HTMLは `_local/round/out/deck.html`、MP4は同じ場所の `1ラウンドの流れ.mp4` です（どちらもGit管理外）。投稿はユーザーが行います。

v3までの原稿・スクリプト・記録は、2026-12-26に外しました。必要な時はGitの `50ce8052` で見られます。

## 修正の進め方

- ルールは基本ルールブックの原稿、GMの操作は操作ガイドに従います。推測で補いません。
- 読み上げる文は、依頼に書かれたもの以外は変えません。決めたことは、どの回にも効くならF01 Part 14、シリーズの進め方なら計画54へ書いてから作業します。
- 直したら組み直し、直した場面と前後の境目を、ブラウザで時刻を指定して撮って確かめます。品質チェックはエラー0にします。
- ふだんの確認は音声入りのHTMLで行い、MP4は公開の前に1回だけ書き出します。
- アプリ本体（`static/`・`app.py`）は、動画のために変えません。pushと投稿は、ユーザーの指示があるまでしません。

### 片付け

確認用の出力は原稿から作り直せるので、ためずに消します（2026-10-27決定）。残すのは、最新のHTMLとMP4、声のキャッシュ（`voice/cache/`）、効果音の元ファイル（`sfx/imported/`）です。声と効果音の元ファイルはGitに入らないので、作業フォルダを消す前に、残すフォルダへ写します。新しい回を作る予定がなくなったら、VOICEVOX（約3.8GB）も消してかまいません。

## v4の作り方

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
| `scripts/export-round.mjs` | 組んだHTMLをMP4に書き出す |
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

### MP4の書き出し

```powershell
node typst_manual/動画/scripts/export-round.mjs
```

1920×1080・30コマ/秒で、数分かかります。後ろに秒を2つ付けると（`110 118` など）、その間だけを `part.mp4` に出します。egatariの書き出しは全部のコマを撮り直すため、この動画では1時間を超えます。`export-round.mjs` は、部品が返す `look`（画面を決める値の全部）が前のコマと同じなら撮影を省き、4つに分けて進めます。画面に新しい要素を足す時は、`look` にも足します。

## 版と環境

- Windows 11、Node 24.22.1、Microsoft EdgeかChrome。Pythonは `C:/Users/yharu/anaconda3/python.exe`。ffmpeg 9.0.1（wingetのGyan.FFmpeg）をPATHに通します。
- egatari-studioはアプリのリポジトリの外に置き、`v0.7.0`（コミット `f84408ebd3b553fcff64eab58f2a09e0b0ea9ec7`）に固定します。プラグインでは入れません。[README](https://github.com/egatari/egatari-studio/blob/v0.7.0/README.ja.md)・[リファレンス](https://github.com/egatari/egatari-studio/blob/v0.7.0/docs/reference.ja.md)

初回だけ：

```powershell
git clone --branch v0.7.0 --depth 1 https://github.com/egatari/egatari-studio.git C:/Users/yharu/tools/egatari-studio-0.7.0
```

```powershell
npm --prefix C:/Users/yharu/tools/egatari-studio-0.7.0 ci --ignore-scripts
```

声を作る時だけ、固定版のVOICEVOX ENGINE 0.26.0を別のPowerShellで起動します。

```powershell
& C:/Users/yharu/tools/voicevox-engine-0.26.0/windows-cpu/run.exe --host 127.0.0.1 --port 50021 --no-use_gpu --cpu_num_threads 4 --disable_mutable_api
```

## 置き場所

- `01_1ラウンドの流れ/`：台本・絵コンテ・記録・声の設定・効果音・テーマ・図。
- `common/`：動画で共用する物（盤面・題・クレジット・字体・背景）。[説明](common/README.md)。`common/assets/ruins-battle.png` は本の図でも使います。
- `scripts/`：上の表のほか、題・クレジット・音のテスト（`node --test`）と、共通部品の見本（S1）。
- `01_1ラウンドの流れ_R1/`：最初の試作の記録。
- `parts/assets.typ`：本の宝石・ダイスを書き出すTypstソース。

## 宝石とダイスの書き出し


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
