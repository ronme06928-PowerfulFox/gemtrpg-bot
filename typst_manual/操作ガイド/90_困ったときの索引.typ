#import "parts.typ": *

#chapter("index", "0", [困ったときの索引], [
  *症状を探し、右の数字のページを開いてください。*PDFでは、症状を押すとその行へ移動します。
], target: <help-index>)

// 各章末の「困ったとき」の表（parts.typ の trouble）から作る。症状と頁番号をここへ書き写さない。
#context {
  let rows = query(<trouble-row>)
  let marks = query(<guide-mark>)
  set text(size: 10pt)
  set par(leading: 0.6em, justify: false)
  columns(2, gutter: 9mm, for (i, mark) in marks.enumerate() {
    let start = mark.location().page()
    let end = if i + 1 < marks.len() { marks.at(i + 1).location().page() } else { calc.inf }
    let found = rows.filter(row => start <= row.location().page() and row.location().page() < end)
    if found.len() > 0 {
      let g = theme.guide-parts.at(mark.value.part)
      block(breakable: false, above: 0mm, below: 6mm, {
        block(width: 100%, below: 2.6mm, inset: (bottom: 1.4mm), stroke: (bottom: 0.8pt + g.main),
          text(weight: "bold", fill: g.ink)[#theme.guide-chapter-name(mark.value)　#mark.value.title])
        for row in found {
          block(width: 100%, above: 0mm, below: 2.5mm, link(row.location(), text(fill: theme.ink, grid(columns: (1fr, 7mm),
            column-gutter: 2mm, row.value, align(right, strong(str(row.location().page())))))))
        }
      })
    }
  })
}
