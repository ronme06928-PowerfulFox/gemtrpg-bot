# 支援・広域・登場・退場の音

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、音のなかった場面の音を作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/rest/make.py
python scripts/sound_lab/rest/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、`static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「残りの音」と「駒の出入り」。`check.py` は、大きさ・いちばん強い時・声の帯域に残る長さを測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 「A 石と鋼」と同じ、風と石。退場だけは、石の代わりに砂を使う。
- 支援は光が届く0.4秒後（`REACH`）、広域は当たる0.9秒後（`HIT`）を、いちばん強くする。
