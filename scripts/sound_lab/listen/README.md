# 戦闘の音の試聴ページ

[E01 §8.8](../../../manuals/implemented/E01_Visual_Battle_Architecture.md#battle-sound) の、音の案を聴き比べる所。記録した1ラウンドを、本番の盤面・再生・音のコードで流す。DB にもアプリにもつながない。

```powershell
python scripts/sound_lab/listen/serve.py
```

`http://127.0.0.1:8774/` が開く。`static/js/` のソースを直接読むので、ビルドは要らない。

## 聴き方

- **ラウンド**　「始まり」は、ROUND N と速度の円、「解決開始」を押してから結果が届くまで（待ち1秒・2秒・なし）を続けて見せる（約16秒）。「残りの音」は、支援・広域・召喚の段だけを抜いた短い版（約17秒）。「駒の出入り」は、召喚と増援が盤面に出入りする所を見せる（約8秒）。「手元の操作」は、宣言の操作の例と「8回続けて宣言」を見せ、「自分で押して試す」で止まる（約30秒）。どこで止めても、手札と速度の円を自分で押せる。「節目」は、戦闘突入・宣言が揃う・勝利・敗北を続けて見せる（約17秒。「件」で選べ、繰り返しも効く）。4対3は攻撃の種類を1つずつ（遠隔の魔法・遠隔の物理・近接の強力・とどめと戦闘不能）、4対4は攻撃の種類・防御・回避・連撃・戦闘不能（42秒）、3対3は続く衝突・押し合い・吸収、4対10は宝石の加護・広域・支援・召喚（73秒）。
- **最初から再生**　「ROUND 1」の題字から始まり、解決の計算を1秒待ってから再生へ移る。下の帯で停止・前へ・次へ・スキップができる。
- **件**　選んだ所から流れる。「この件を繰り返す」で、同じ所を続けて聴ける。
- **案**　右上のボタンか数字キー（0 が本番の音）で、全部の音をまとめて切り替える。再生中でも、次に鳴る音から変わる。案にない音は、本番の音のまま。
- **聴く音**　1回の試聴で決める4音までの組。選ぶと、その組の音だけが案に替わり、ほかは本番のまま鳴る。音の表にも、その組だけが出る。組は `listen.js` の `TURNS` に書き、空の間は欄を出さない。
- **音の表**　1つの音だけを別の案や無音にできる。▶ はその音だけを鳴らす。何種類かある音は、押すたびに次の種類になる。回数はそのラウンドで鳴る数で、鳴った行が光る。灰色は素材のない音、左に金の線があるのは、選んだ案の音に替わっている音。
- **音量**　左のドックの効果音のボタン。本番と同じ窓。

## 案を足す

`_local/sound_lab/plans/<案の名前>/<音の名前>.wav`（mp3 も可）に置き、ページを読み直す。何種類かを鳴らし分ける音は、`set.wav`・`set-2.wav`・`set-3.wav` のように番号を付ける。音の名前は `static/js/battle/duel/sounds.js` の `LEVEL` にある物を使う。「仮の音」は `python scripts/sound_lab/board/build.py` で作り直せる。

## 記録を取り直す

戦闘の記録の形が変わった時だけ行う。空の DB でアプリを起動し、リポジトリの一番上で実行する。出目は毎回変わる。

```powershell
python app.py --db _local/agent_db/sound.db
python -m scripts.sound_lab.listen.record
```

## 検査

```powershell
python scripts/sound_lab/listen/check.py operate
python scripts/sound_lab/listen/check.py whole
python scripts/sound_lab/listen/check.py match
python scripts/sound_lab/listen/check.py starts
python scripts/sound_lab/listen/check.py moments
python scripts/sound_lab/listen/check.py desk
python scripts/sound_lab/listen/check.py rest
```

`operate` は案・件・繰り返し・停止・音量、`whole` は攻撃の種類、`match` は3対3のラウンドを、本番の音で等速のまま最後まで流し、予定の音が全て鳴るかを見る。`starts` は、押した瞬間に音が鳴り、待つ間は盤面が寄り、結果が届いたら戻るかを見る。`moments` は、節目の4場面で音が1回ずつ鳴るかを見る。`desk` は、手元の操作1回に音が1つずつ、押した瞬間に鳴るかを見る。`rest` は、支援・広域・登場と退場が鳴るかを見る。`operate` には「仮の音」が要る。聴いた感じは測らない。
