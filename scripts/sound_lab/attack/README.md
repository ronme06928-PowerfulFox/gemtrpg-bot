# 攻撃の音

[計画55 §14.9](../../../manuals/planned/55_Battle_Sound_Effects_Plan.md#sound-stage3) の、遠隔6種・近接の強力な打撃・とどめ・倒れる・走り寄りの音を作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/attack/make.py
python scripts/sound_lab/attack/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、決まった音を `static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「4対3　攻撃の種類」。`check.py` は、踏み込み・魔法陣・飛ぶ音・命中を盤面の時刻に並べ、大きさ・飛ぶ音と命中の差・高さの割合などを測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 近接の強力な打撃は、[試写室](../strike/README.md)で採用した打撃Bの強力。斬撃と貫通は [near](../near/README.md) で作る。止まる長さだけを、盤面の10コマに合わせる（`STOP`）。
- 魔法陣だけは、試写室の3回目の版をそのまま使う。
- 飛ぶ音の長さは、盤面の飛ぶ時間に合わせる（`FLY`）。
- 響きは乱数で作る。`Bench.skip` と使わない `sweep` は、選ばれなかった音の分を飛ばして、試聴した時と同じ響きに保つための物。
- 1つの攻撃は、飛ぶ音と命中を通した大きさで揃える。間の強弱は変えない。遠隔の斬撃だけは、命中を後から作り直した（§14.14）ので別々に揃える。
