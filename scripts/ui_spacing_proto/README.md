# 間隔の段階の試作（UI 基盤計画 §7.7）

`node scripts/ui_spacing_proto/build.mjs` を実行し、`_local/ui_spacing_proto/index.html` をブラウザーで開く。アプリは起動しない。

ホロウの行商人の店を、本物の描画コード（`static/js/hollow/` の `shop.js`・`relics.js`・`pins.js`）とビルド済みの CSS で出し、間隔だけを差し替える。遺物・値段は見本。

- 1 現行：本番の CSS のまま。
- 2 8段階（`scale.css`）：2・4・6・8・12・16・24・32px の近い段階に合わせるだけ。
- 3 8段階＋強弱（`contrast.css`）：札の中の間隔に差を付け、行商人の絵を大きくして周りを空ける。

右上のボタンか数字キー 1〜3 で同じ位置のまま切り替える。「並列表示」は3つを横に並べる。`?v=contrast` でも切り替えられる。買う・売る・確認の窓も動く。
