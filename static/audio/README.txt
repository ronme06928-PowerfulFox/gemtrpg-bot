アプリの効果音
==============

dice-roll.mp3
  Springin’ Sound Stock のサイコロ・ダイス「モノラル大きいダブルダイス3」。
  https://www.springin.org/sound-stock/subcategory/dice/

dice-reroll.mp3
  dice-roll.mp3 の頭の無音を除き、290ミリ秒に短くした振り直しの音。
  下の build.py が reroll.wav に書き出す。

rise.mp3・cut.mp3・sweep.mp3（斬撃）、swing.mp3・blow.mp3（打撃）、rush.mp3・thrust.mp3（貫通）
  近接の攻撃の標準音（計画55 §12 の斬撃C・打撃B・貫通A、通常の版）。48 kHz、ステレオ。
  Freesound の CC0 の録音を加工したもの。出典と設定は scripts/sound_lab/strike/。
  鳴らす時刻と大きさは static/js/battle/duel/sounds.js。
  python scripts/sound_lab/strike/restore.py    録音を取得
  python scripts/sound_lab/board/build.py       WAV へ書き出し
  ffmpeg -i <名前>.wav -c:a libmp3lame -b:a 160k <名前>.mp3

gem-blessing.mp3
  scripts/sound_lab/presets.json の S3 から合成。48 kHz、ステレオ。
  リポジトリのルートで、NumPy・SciPy の入った Python と PATH 上の ffmpeg を使う。
  python scripts/sound_lab/chime.py --app-mp3
