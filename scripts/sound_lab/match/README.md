# ダイスとマッチの音

[計画55 §14.8](../../../manuals/planned/55_Battle_Sound_Effects_Plan.md#sound-stage2) の、ダイスとマッチの音を作る所。段階1で決まった方向「A 石と鋼」に揃える。「ROUND N」だけは、本のページをめくる録音から作る（§14.16）。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/match/make.py
python scripts/sound_lab/match/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、決まった音を `static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「本番」。`check.py` は、大きさ・長さ・打つ時刻・次の出来事までに静まるかなどを測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 「衝突（武器）」の1種類目は、[段階1](../direction/README.md)で選ばれた音をそのまま使う。`-2`・`-3` の付いた2・3種類目は、石の当たり方と刃の高さだけを変える。
- 組み立ての道具は [bench.py](../bench.py)。響きは乱数で作る。`Bench.skip` は、選ばれなかった音が使った分を飛ばし、決まった音を試聴した時と同じ波形に保つ。
- 同じ音は、種類の間で聞こえる大きさを揃える（`TARGET`）。場面の中での大きさは `static/js/battle/duel/sounds.js` の `LEVEL`。
