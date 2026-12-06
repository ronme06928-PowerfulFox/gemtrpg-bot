// 刊行情報の単一の管理元。公開時に release-date を日付へ変更する。
// 例: #let release-date = datetime(year: 2026, month: 10, day: 22)
#let release-date = datetime(year: 2026, month: 12, day: 6)
#let publisher = "創作ゆる大地"
#let publications = (
  book: (
    title: "基本ルールブック",
    edition: "第2版",
    history: (
      (edition: "第1版", summary: "最初の版（2026年10月22日）"),
      (edition: "第2版", summary: "戦闘開始時・戦闘終了時の意味、解決の順番、広域-合算のダメージ倍率、戦闘突入時の効果と途中参加を追記（2026年12月6日）"),
    ),
  ),
  guide: (
    title: "セッション操作ガイド",
    edition: "第2版",
    history: (
      (edition: "第1版", summary: "最初の版（2026年10月22日）"),
      (edition: "第2版", summary: "アクションドックをボタンの名前で案内。メインメニュー・図鑑・演習場・ホロウの部屋・図鑑と出会い・再接続・戦況予測・伏せたパッシブを追加（2026年12月6日）"),
    ),
  ),
)
#let publication-status(key) = {
  let info = publications.at(key)
  if release-date == none { [#info.edition　刊行前の確認版] } else { [#info.edition] }
}
#let publication-date = if release-date == none { none } else { release-date.display("[year]年[month]月[day]日") }
