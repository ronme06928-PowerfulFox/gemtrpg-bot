# セッション演出の試作（計画75）

提案の内容と判断待ちの点は [計画75](../../manuals/planned/75_Session_Presentation_Plan.md)。本番のバンドルには入らない。

```powershell
node scripts/session_feel_proto/build.mjs
```

`_local/session_feel_proto/index.html` をブラウザで開く。

## 検査

```powershell
node --test "scripts/session_feel_proto/*.test.mjs"
```

```powershell
python scripts/session_feel_proto/check.py
```

`check.py` は Playwright と Chrome を使い、巻き戻し・軽め・4つの幅・操作の通し・連打・描画時間を並行に調べる。

## 作り

- `core.mjs` 計算、`story.mjs` 台本と人物、`clips.mjs`・`hollow.mjs` 場面ごとの動き、`stage.mjs`・`art.mjs` 描画、`main.mjs` 操作。
- 1つの動きは `{ dur, pose, world, over, apply, log }`。`pose` はその時刻の見え方だけを変え、終わると `apply` が状態を1つ進める。通し再生は同じ部品を先頭から畳んで作る。
