# 近接の斬撃と貫通

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、近接の斬撃と貫通の音（通常と強力）を作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/near/make.py
python scripts/sound_lab/near/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、決まった音を `static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「4対3　攻撃の種類」。`check.py` は、踏み込みから抜けるまでを盤面の時刻に並べて測る。

- 風と鞘走りが主役で、金属は薄く残す。余韻の「キン」は使わない。
- 耳に刺さる2〜6kHzの強さと、こもり（250〜800Hzが1.2kHz以上より何dB強いか）の両方に上限を置く。片方だけを下げると、もう片方が悪くなる。
- 仕上げで、500Hz前後を引き、3.2kHzから上をなだらかに丸める（`finishing`）。
