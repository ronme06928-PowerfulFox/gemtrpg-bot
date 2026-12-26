# 節目の音

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、戦闘突入・ROUND N・速度の円・解決の始まり・全員の宣言が揃う・勝利・敗北の音を作る所。

```powershell
python scripts/sound_lab/strike/restore.py
python scripts/sound_lab/moment/make.py
python scripts/sound_lab/moment/check.py
```

1行目は、録音が手元にない時だけ。`make.py` は、決まった音を `static/audio/` に mp3 で書き出す。聴くのは[試聴ページ](../listen/README.md)の「始まり」と「節目」。`check.py` は、大きさ・いちばん強い時・静まる時・高さの割合を測る。後ろに画像の名前を付けると、高さの分布の図も出す（matplotlib が要る）。

- 戦闘突入・解決の始まり・敗北は大太鼓と石、ROUND N は風と衣、速度の円は石の駒、宣言が揃う時と勝利は鐘と宝石の粒。
- 組み立ての道具は [bench.py](../bench.py)。`Bench.skip` は、選ばれなかった音の分を飛ばして、試聴した時と同じ響きに保つ。
- 戦闘突入の山は、題字が見え切る0.43秒（`TITLE`）に合わせる。約2秒後に「ROUND 1」の音が続くので、それまでに弱める。ROUND N の山も同じ時刻に合わせる。
- 解決の始まりは、低い風を長く引いて、計算を待つ約2秒の間を埋める。
- `speed` は1回に何度も続けて鳴るので、小さく短くする。`speed-2` は最後の1つに使う。
