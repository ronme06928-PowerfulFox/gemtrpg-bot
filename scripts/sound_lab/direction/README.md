# 音の方向を決める3音

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、「目が決まる」「衝突（武器）」「ROUND N」を3つの方向で作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/direction/render.py
python scripts/sound_lab/direction/check.py
```

1行目は、録音が手元にない時だけ。`render.py` は `_local/sound_lab/plans/` の「A 石と鋼」「B 宝石の響き」「C 静から強へ」に書き出す。聴くのは[試聴ページ](../listen/README.md)。`check.py` は、大きさ・長さ・打つ時刻・声の帯域に残る長さ・低音を除いた大きさを測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 部品（切り出し・重ね・残響）は `../strike/mix.py`、録音の出どころは `../strike/sources.json`。B の粒は、本番の宝石の加護の音から取る。
- 録音の番号は `cut` の第1引数。続けて、始まり・長さ（ミリ秒）・回転の速さ・残す高さの下と上。
- 同じ音は、3つの方向で聞こえる大きさを揃える（`LOUDEST`）。場面の中での大きさは `static/js/battle/duel/sounds.js` の `LEVEL`。
