// 操作ガイドの章ファイルで共通に使う部品。
#import "../manual_theme.typ" as theme
#let publication-header = theme.publication-header
#let callout = theme.guide-callout
#let compact = theme.compact

// 本文と索引の参照先は、リンクと実際のページ番号を併記する。
#let section-ref = theme.section-ref
#let guide-ref(target, body) = {
  let prefix = theme.heading-text(body).match(regex("^(PL [0-9]+|GM [0-9]+|共通)"))
  theme.section-ref(target, body, prefix: if prefix == none { "" } else { prefix.text },
    named: prefix != none, page: true)
}

// 章扉・図番号は本番の共通テーマで管理する。
#let chapter = theme.guide-chapter
#let fig = theme.guide-fig

#let blue = theme.blue
#let red = theme.red
#let muted = theme.muted
#let line-c = rgb("c9d2d9")

// 症状と確かめることの表（各章末の「困ったとき」）。症状を1か所で探せるよう、頁の途中で割らない。
// 症状には目印を付け、巻末の「困ったときの索引」がここから頁番号付きの一覧を作る。
#let trouble(..rows) = context block(breakable: false, compact(table(
  columns: (34%, 66%), stroke: 0.6pt + line-c,
  publication-header(theme.guide-current-mark().part, guide: true, [症状], [確かめること]),
  ..rows.pos().map(((symptom, answer)) => ([#metadata(symptom) <trouble-row>#symptom], answer)).flatten(),
)))

// 簡略図の部品（試作「1ラウンドの流れ」と同じ見た目）
#let at(x, y, body) = place(top + left, dx: x, dy: y, body)
#let arrow(w: 10mm, color: blue) = box(width: w, height: 6mm)[
  #place(left + horizon, line(length: w - 2mm, stroke: 1.5pt + color))
  #place(right + horizon, text(fill: color, size: 15pt)[▶])
]
#let tag(body, color: blue) = box(fill: color.lighten(90%), radius: 3pt, inset: (x: 6pt, y: 3pt), text(fill: color, size: 9pt, weight: "bold", body))
#let button(body, active: false, color: blue) = box(
  fill: if active { color } else { white },
  stroke: 0.8pt + color, radius: 3pt, inset: (x: 5pt, y: 3pt),
  text(size: 9pt, weight: "bold", fill: if active { white } else { color }, body),
)
#let screen(w, h, title, body) = box(width: w, height: h, fill: white, stroke: 0.8pt + line-c, radius: 3pt)[
  #at(3mm, 2mm, text(size: 8.5pt, weight: "bold", fill: muted, title))
  #body
]
#let field(w, body) = box(width: w, stroke: 0.6pt + line-c, radius: 2pt, inset: 3pt, text(size: 8.5pt, fill: muted, body))
#let piece(name, color) = circle(radius: 6mm, inset: 0pt, fill: color.lighten(90%), stroke: 1.2pt + color)[#align(center + horizon, text(size: 10pt, weight: "bold", fill: color, name))]

// 操作ガイドは編の色で用語を示す。
#let readable = theme.readable
#let term(body, target: none) = theme.term(body, target: target, guide: true)
#let formula = theme.formula
#let except = theme.except
#let related = theme.related

#let points = theme.points.with(guide: true)

// 実際の画面と手順。画面と枠の位置（marks.json）は scripts/manual_figures/screens.py で作る。
#let marks = json("../figures/marks.json")
#let badge(n, color, size: 6mm) = box(width: size, height: size, baseline: 25%, circle(radius: size / 2, inset: 0pt, fill: color, stroke: 1pt + white,
  align(center + horizon, text(size: size * 0.55, weight: "bold", fill: white, str(n)))))

// 画面に枠と番号を重ねる。labels は撮影時の対象と同じ順で、番号を付けない所は none。
#let shot(name, width, alt, labels: ()) = context {
  let g = theme.guide-part-of(theme.guide-current-mark())
  let (w, h) = marks.at(name).size
  let height = width * h / w
  box(width: width, height: height, {
    place(box(clip: true, radius: 1.8mm, image("../figures/" + name + ".jpg", width: width, alt: alt)))
    for (i, label) in labels.enumerate() {
      let (x, y, bw, bh) = marks.at(name).at.at(i)
      let gap = 0.8mm
      place(dx: x * width - gap, dy: y * height - gap,
        rect(width: bw * width + 2 * gap, height: bh * height + 2 * gap, radius: 1.2mm, stroke: 1.4pt + g.ink))
      if label != none { place(dx: x * width - 5.5mm, dy: y * height - 5mm, badge(label, g.ink)) }
    }
  })
}

// 手順1つ。side なら文の右、そうでなければ文の下に画面を置く。画面が要らない手順は none。
#let step(n, title, body, picture, side: false) = context {
  let g = theme.guide-part-of(theme.guide-current-mark())
  let words = { block(above: 1.6mm, below: 3.5mm, text(size: 12pt, weight: "bold", title)); body }
  let view = theme.with-ruby-mode("off", picture)
  block(breakable: false, width: 100%, above: 6mm, below: 8mm,
    if side { grid(columns: (9mm, 1fr, auto), column-gutter: (3mm, 6mm), badge(n, g.ink, size: 9mm), words, view) }
    else { grid(columns: (9mm, 1fr), column-gutter: 3mm, badge(n, g.ink, size: 9mm), words); if picture != none { v(1.5mm); view } })
}
#let next-arrow = text(size: 16pt, fill: muted)[▶]
