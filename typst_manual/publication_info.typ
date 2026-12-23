// 刊行情報の単一の管理元。公開時に release-date を日付へ変更する。
// 例: #let release-date = datetime(year: 2026, month: 10, day: 22)
#let release-date = datetime(year: 2026, month: 12, day: 23)
#let publisher = "創作ゆる大地"
#let publications = (
  book: (
    title: "基本ルールブック",
    edition: "第3.1版",
    history: (
      (edition: "第1版", summary: "最初の版（2026年10月22日）"),
      (edition: "第2版", summary: "戦闘開始時・戦闘終了時の意味、解決の順番、広域-合算のダメージ倍率、戦闘突入時の効果と途中参加を追記（2026年12月6日）"),
      (edition: "第3版", summary: "戦闘を複数ダイスのルールに変更。能力補正、マッチの進め方と攻撃、バリア、一方攻撃への対応と再回避、強硬と牽制、広域、戦慄、荊棘、ダメージの増減を書き直し（2026年12月23日）"),
      (edition: "第3.1版", summary: "用語索引にページ番号を追加。行間と文字の色を読みやすく調整。ルールの変更なし（2026年12月23日）"),
    ),
  ),
  guide: (
    title: "セッション操作ガイド",
    edition: "第3.1版",
    history: (
      (edition: "第1版", summary: "最初の版（2026年10月22日）"),
      (edition: "第2版", summary: "アクションドックをボタンの名前で案内。メインメニュー・図鑑・演習場・ホロウの部屋・図鑑と出会い・再接続・戦況予測・伏せたパッシブを追加（2026年12月6日）"),
      (edition: "第3版", summary: "戦闘のルールの変更に合わせて、威力レンジと解決の表示を更新（2026年12月23日）"),
      (edition: "第3.1版", summary: "「困ったときの索引」のページ番号と、「攻撃の宣言」の図の式を修正。行間・文字の色・章の番号を見やすく調整（2026年12月23日）"),
    ),
  ),
)
#let publication-status(key) = {
  let info = publications.at(key)
  if release-date == none { [#info.edition　刊行前の確認版] } else { [#info.edition] }
}
#let publication-date = if release-date == none { none } else { release-date.display("[year]年[month]月[day]日") }
