アプリの効果音
==============

dice-roll.mp3
  Springin’ Sound Stock のサイコロ・ダイス「モノラル大きいダブルダイス3」。
  https://www.springin.org/sound-stock/subcategory/dice/

dice-reroll.mp3
  dice-roll.mp3 の頭の無音を除き、290ミリ秒に短くした振り直しの音。
  下の build.py が reroll.wav に書き出す。

swing.mp3・blow.mp3（打撃）
  近接の打撃の標準音（通常の版）。48 kHz、ステレオ。
  Freesound の CC0 の録音を加工したもの。出典と設定は scripts/sound_lab/strike/。
  鳴らす時刻と大きさは static/js/battle/duel/sounds.js。
  python scripts/sound_lab/strike/restore.py    録音を取得
  python scripts/sound_lab/board/build.py       WAV へ書き出し
  ffmpeg -i <名前>.wav -c:a libmp3lame -b:a 160k <名前>.mp3

clash.mp3・clash-2.mp3・clash-3.mp3（武器の衝突）
flash.mp3（魔法の衝突）、guard.mp3（防御）、chip.mp3・shatter.mp3（ダイスが欠ける・砕ける）、evade.mp3（回避）、soak.mp3（全て吸収）
  ダイスとマッチの音（E01 §8.8）。48 kHz、ステレオ。-2・-3 は、続けて鳴る時に順に替わる種類。
  Freesound の CC0 の録音を加工したもの。出典は scripts/sound_lab/strike/sources.json。
  python scripts/sound_lab/strike/restore.py       録音を取得
  python scripts/sound_lab/match/make.py           mp3 へ書き出し

rise.mp3・cut.mp3・sweep.mp3・cutStrong.mp3（斬撃）、rush.mp3・thrust.mp3・thrustStrong.mp3（貫通）
  近接の斬撃と貫通（E01 §8.8）。Strong は強力な攻撃の、命中から抜けるまで。踏み込みは通常と同じ音。出典は上と同じ。
  python scripts/sound_lab/near/make.py            mp3 へ書き出し

blowStrong.mp3（打撃）
  近接の強力な打撃の、命中から抜けるまで（E01 §8.8）。踏み込みは通常と同じ音。出典は上と同じ。
  python scripts/sound_lab/attack/make.py          mp3 へ書き出し

circle.mp3（魔法陣）、bladeFly.mp3・bladeBolt.mp3（魔法の刃）、hammerFly.mp3・hammerBolt.mp3（魔法の槌）、needleFly.mp3・needleBolt.mp3（魔法の針）
slashFly.mp3・slashBolt.mp3（遠隔の斬撃）、strikeFly.mp3・strikeBolt.mp3（遠隔の打撃）、pierceFly.mp3・pierceBolt.mp3（遠隔の貫通）
charge.mp3・heavy.mp3（最後の打の溜めと重さ）、fall.mp3（倒れる）、run.mp3（走り寄り）
  Fly は飛ぶ音、Bolt は命中（E01 §8.8）。出典と書き出し方は上と同じ。

enter.mp3（戦闘突入）、round.mp3（ROUND N の題字）、speed.mp3・speed-2.mp3（速度の円が降りる・最後の1つ）、resolve.mp3（解決の始まり）
ready.mp3（全員の宣言が揃う）、victory.mp3（勝利）、defeat.mp3（敗北）
  節目の音（E01 §8.8）。出典は上と同じ。
  python scripts/sound_lab/moment/make.py          mp3 へ書き出し

pick.mp3（技を選ぶ）、aim.mp3（相手を決める）、commit.mp3（確定）、cancel.mp3（取り消し）、deny.mp3（使えない）
  手元の操作の音（E01 §8.8）。操作した本人の画面だけで鳴る。出典は上と同じ。
  python scripts/sound_lab/hand/make.py            mp3 へ書き出し

aid.mp3（支援）、wide.mp3（広域の始まり）、appear.mp3（駒の登場）、vanish.mp3（駒の退場）
  音のなかった場面の音（E01 §8.8）。出典は上と同じ。
  python scripts/sound_lab/rest/make.py            mp3 へ書き出し

gem-blessing.mp3
  scripts/sound_lab/presets.json の S3 から合成。48 kHz、ステレオ。
  リポジトリのルートで、NumPy・SciPy の入った Python と PATH 上の ffmpeg を使う。
  python scripts/sound_lab/chime.py --app-mp3
