# 録音と、音を組み立てる部品

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の音は、全てここの録音と部品から作る。

```powershell
python scripts/sound_lab/strike/restore.py
```

- [sources.json](sources.json)　録音ごとの配布ページ・題名と作者・条件・取得先・大きさ・照合値。`use` が true の物だけを、`restore.py` が取得して照合し、`_local/sound_sources/strike/` に置く。録音は全て Freesound の CC0 の公開試聴用 MP3。Git には入れない。
- [mix.py](mix.py)　録音の切り出し（`texture`）・高さの範囲（`band`）・低音（`weight`）・重ねと響き（`Layer`）・聞こえる大きさ（`measure`、LUFS-M）。`design` は近接の打撃。
- [edges.py](edges.py)　風（`sweep`）と、試聴ページの「仮の音」に使う斬撃と貫通。
- [magic.py](magic.py)　結晶の響き（`crystal`）・魔法陣と、「仮の音」に使う遠隔魔法3種。

響きは種を決めた乱数で作るので、同じ値からは同じ音ができる。
