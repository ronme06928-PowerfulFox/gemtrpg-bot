# 手元の操作の音

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、技を選ぶ・相手を決める・確定・取り消し・使えないの音を作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/hand/make.py
python scripts/sound_lab/hand/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、`static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「手元の操作」。`check.py` は、場面の中の大きさ・静まる時・高さの割合・声の帯域に残る長さを測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 札は、紙を裂く録音の頭の一瞬と、本を置く録音で作る。「確定」だけは、針と革帯の留め金で、短い当たりを2つ続ける。`Bench.skip` は、選ばれなかった音の分を飛ばして、試聴した時と同じ響きに保つ。
- 何度も鳴るので、節目より小さく、0.25秒以内に静まるようにする。`check.py` が確かめる。
- 組み立ての道具は [bench.py](../bench.py)。
