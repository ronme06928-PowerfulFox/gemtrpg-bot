// 計画76 段階B。代表頁で試す図と手順の部品（下書き）。決まったら共通テーマへ移す。
#import "../../manual_theme.typ" as theme
#import "../../manual_theme.typ": ally, enemy, die, ink, muted, readable
#let rule-c = rgb("c9d2d9")
#let head(body, color: ink) = text(size: 9pt, weight: "bold", fill: readable(color), body)

// 図の外側。alt は代替テキストで、省くと組版が止まる。中にはルビを振らない。
#let described(alt: none, body) = {
  assert(type(alt) == str and alt.len() > 0, message: "図には代替テキスト alt が必要です")
  theme.with-ruby-mode("off", figure(alt: alt, kind: "described", supplement: none, body))
}

// 頁番号と下線を付けた参照。参照先が無い単独の組版では、名前だけを出す。
#let page-ref(target, body) = context {
  let found = query(target)
  if found.len() != 1 { body } else {
    link(target, text(fill: ally, underline(offset: 1.6pt, stroke: 0.4pt, [#body #found.first().location().page()])))
  }
}

// B1 要点の帯。使う場面・決まり・参照先の3行。
#let digest(scene, rule, refs) = context {
  let g = theme.book-gem-of(theme.book-current-key())
  block(width: 100%, above: 2mm, below: 5mm, stroke: (y: 0.8pt + g.main), inset: (y: 2.6mm), {
    set text(size: 10.5pt)
    set par(leading: 0.7em, justify: false)
    grid(columns: (17mm, 1fr), row-gutter: 2.6mm, column-gutter: 3mm,
      ..(([使う場面], scene), ([決まり], rule), ([参照先], refs)).map(((k, v)) => (head(k, color: g.ink), v)).flatten())
  })
}

// 壊れたダイス。×印を残す。
#let gone = box(width: 6mm, height: 6mm, baseline: 25%, {
  place(rect(width: 6mm, height: 6mm, radius: 1.2mm, fill: rgb("eef1f4"), stroke: (paint: muted, thickness: 0.7pt, dash: "dashed")))
  place(center + horizon, text(size: 11pt, weight: "bold", fill: muted)[✕])
})
// 番号付きのダイス。n が none なら壊れたダイス。
#let d(no, n, color) = box[#text(size: 9pt, fill: muted, no)#h(0.5mm)#if n == none { gone } else { die(n, color: color) }]
#let cmp(sign) = align(center, text(size: 13pt, weight: "bold", sign))

// B2 記録表。左から、回・味方・比較・敵・起きること。marked は薄い地を敷く行（見出しを0行目と数える）。
#let record(alt: none, title, columns: (17mm, 50mm, 9mm, 38mm, 1fr), marked: (), ..cells) = context {
  theme.book-fig-counter.step()
  let mark = theme.book-current-mark()
  let g = theme.book-gem-of(theme.book-current-key())
  block(breakable: false, above: 5mm, below: 5mm, width: 100%, {
    set align(left)
    set par(leading: 0.6em, justify: false)
    block(below: 2mm, text(size: 9.5pt)[#text(weight: "bold", fill: g.ink)[図#mark.num\-#context theme.book-fig-counter.display()]　#title])
    described(alt: alt, block(width: 100%, stroke: (y: 0.8pt + g.main), {
      set align(left)
      set text(size: 10.5pt)
      table(columns: columns, align: horizon + left, inset: (x: 2mm, y: 2.1mm),
        stroke: (x, y) => if y > 0 { (top: 0.5pt + rule-c) },
        fill: (x, y) => if y in marked { g.light }, ..cells)
    }))
  })
}

// B3 手順の行。番号・文・画面全体の縮図・押す物。
#let mini(at-area) = box(width: 34mm, height: 20mm, fill: white, stroke: 0.7pt + rule-c, radius: 2pt, context {
  let g = theme.guide-part-of(theme.guide-current-mark())
  let area(on, x, y, w, h, body) = place(top + left, dx: x, dy: y, rect(width: w, height: h, radius: 1pt, inset: 0pt,
    fill: if on { g.ink } else { rgb("e6eaee") }, stroke: if on { 0.8pt + white } else { none },
    align(center + horizon, text(size: 7pt, weight: "bold", fill: if on { white } else { muted }, body))))
  area(false, 1mm, 1mm, 32mm, 3.4mm, [])
  area(false, 1mm, 5.4mm, 22mm, 13.6mm, if at-area == "header" [盤面])
  area(false, 24mm, 5.4mm, 9mm, 13.6mm, if at-area == "header" [ログ])
  if at-area == "header" { area(true, 24mm, 1mm, 9mm, 3.4mm, [上部]) }
  if at-area == "window" { area(true, 8mm, 3.6mm, 18mm, 13.6mm, [ルーム情報]) }
  if at-area == "dialog" { place(top + left, dx: 8mm, dy: 3.6mm, rect(width: 18mm, height: 13.6mm, radius: 1pt, fill: white, stroke: 0.7pt + muted)); area(true, 10mm, 7.2mm, 14mm, 6.4mm, [参加コード]) }
})
#let step-row(n, title, body, where: none, press) = context {
  let g = theme.guide-part-of(theme.guide-current-mark())
  block(breakable: false, width: 100%, above: 0mm, below: 0mm, inset: (y: 3mm), stroke: (bottom: 0.6pt + rgb("dce3e8")),
    grid(columns: (8mm, 1fr, 34mm, 36mm), column-gutter: 3mm,
      box(width: 6.4mm, height: 6.4mm, circle(radius: 3.2mm, inset: 0pt, fill: g.ink, align(center + horizon, text(size: 10pt, weight: "bold", fill: white, str(n))))),
      { set par(leading: 0.8em, spacing: 0.9em, justify: false); text(weight: "bold", title); parbreak(); text(size: 10.5pt, body) },
      // 縮図と押す物は左の文と同じ内容なので、読み上げの対象から外す
      pdf.artifact(mini(where)),
      pdf.artifact(box(width: 100%, height: 20mm, align(center + horizon, press)))))
}
// 前提・完了と全部の行を、同じ頁に置く。
#let steps(start: none, done: none, ..rows) = block(breakable: false, width: 100%, {
  block(above: 3mm, below: 3mm, text(size: 10.5pt, { set par(justify: false); [*始められるとき*　#start \ *終わったとき*　#done] }))
  block(above: 0mm, below: 0mm, line(length: 100%, stroke: 0.6pt + rgb("dce3e8")))
  rows.pos().join()
})
