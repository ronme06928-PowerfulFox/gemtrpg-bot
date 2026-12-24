#import "publication_info.typ": publications, publication-status
#import "readings.typ": readings, country-kanji

#let ink = rgb("253345")
#let muted = rgb("596474")

// 色 c を、地の色 on とのコントラスト比が 4.5:1 になるまで暗くする。文字か、白い字を置く地に使う。
#let readable(c, on: white) = {
  let lum(c) = {
    let (r, g, b, _) = c.rgb().components().map(v => v / 100%)
    let f(x) = if x <= 0.03928 { x / 12.92 } else { calc.pow((x + 0.055) / 1.055, 2.4) }
    0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  let out = c
  while (lum(on) + 0.05) / (lum(out) + 0.05) < 4.5 { out = out.darken(3%) }
  out
}

// ── ルビ（計画51） ──
// 言葉の上に小さく読みを置く。行の高さは変えない。
// 表の中では少し小さくして文字に近づけ、マスの上の余白（6.5pt）に収めて罫線に重ねない。
#let ruby-in-table = state("ruby-in-table", false)
#let ruby(base, reading, compact: false) = box({
  base
  place(top + center, dy: if compact { -0.5em } else { -0.56em },
    text(size: if compact { 0.38em } else { 0.45em }, weight: "regular", reading))
})
// "auto"：各章で最初に出たときだけ振る。"always"：毎回振る（節見出し・索引・早見表）。"off"：振らない。
// 切り替えは入れ子にできるよう、積み重ねて最後の値を使う。
#let ruby-mode = state("ruby-mode", ("auto",))
#let ruby-push(mode) = ruby-mode.update(modes => modes + (mode,))
#let ruby-pop() = ruby-mode.update(modes => modes.slice(0, -1))
#let ruby-seen = state("ruby-seen", (:))
#let country-seen = state("country-seen", (:))
#let with-ruby-mode(mode, body) = [#ruby-push(mode)#body#ruby-pop()]
#let ruby-pattern = readings.keys().sorted(key: k => -k.len()).join("|")
#let country-pattern = country-kanji.keys().join("|")
#let ruby-rules(doc) = {
  show regex(ruby-pattern): it => context {
    let marks = query(selector(<chapter-mark>).or(<guide-mark>).before(here()))
    let mode = ruby-mode.get().last()
    // 表紙・目次（章の目印より前）では振らない
    if marks.len() == 0 or mode == "off" { return it }
    let word = it.text
    let compact = ruby-in-table.get()
    let mark = marks.last().value
    // 基本ルールブックは章ごと（key）、操作ガイドは編と章の番号ごと（part＋code）に数える
    let chapter = if "key" in mark { mark.key } else { mark.part + "-" + mark.code }
    let key = chapter + "/" + word
    // 節見出しで振った言葉も「振った」と数え、直後の本文で重ねて振らない
    if mode != "always" and ruby-seen.get().at(key, default: false) { return it }
    [#ruby(it, readings.at(word), compact: compact)#ruby-seen.update(seen => { seen.insert(key, true); seen })]
  }
  show regex(country-pattern): it => context {
    let marks = query(selector(<chapter-mark>).or(<guide-mark>).before(here()))
    if marks.len() == 0 or ruby-mode.get().last() == "off" { return it }
    let word = it.text
    if country-seen.get().at(word, default: false) { return it }
    [#ruby(country-kanji.at(word), word, compact: ruby-in-table.get())#country-seen.update(seen => { seen.insert(word, true); seen })]
  }
  doc
}

// manual_theme.typ — ジェムリアTRPG マニュアル共通テーマ
// 使い方:  #import "manual_theme.typ": *   →  #show: manual-conf

#let hr() = line(length: 100%, stroke: 0.8pt + luma(75%))

#let manual-box(body, title: none, kind: "rule") = {
  let (stroke_col, fill_col, label) = (
    if kind == "warn" { (luma(55%), luma(93%), "注意") }
    else if kind == "def" { (luma(60%), luma(96%), "定義") }
    else if kind == "ex"  { (luma(60%), luma(96%), "例") }
    else { (luma(55%), luma(97%), "ルール") }
  )
  let head = if title != none { title } else { label }
  block(inset: (x: 10pt, y: 8pt), radius: 6pt, stroke: 0.9pt + stroke_col, fill: fill_col)[
    #stack(spacing: 4pt, [*#head*], body)
  ]
}
#let rule_box(body, title: none) = manual-box(body, title: title, kind: "rule")
#let warn_box(body, title: none) = manual-box(body, title: title, kind: "warn")
#let def_box(body, title: none)  = manual-box(body, title: title, kind: "def")
#let ex_box(body, title: none)   = manual-box(body, title: title, kind: "ex")
#let note(body) = warn_box(body, title: "注記")

#let steps(body, title: "手順") = block(
  inset: (x: 10pt, y: 8pt), radius: 6pt, stroke: 0.9pt + luma(55%), fill: luma(97%))[
  #stack(spacing: 4pt, [*#title*], body)
]

#let terms_table(items) = {
  let cells = ()
  for pair in items { cells.push([*#pair.at(0)*]); cells.push([#pair.at(1)]) }
  block(inset: (x: 10pt, y: 8pt), radius: 6pt, stroke: 0.8pt + luma(70%), fill: luma(98%))[
    #table(columns: (33%, 67%), stroke: 0.6pt + luma(82%),
      table.header(table.cell(fill: luma(94%))[*用語*], table.cell(fill: luma(94%))[*説明*]),
      ..cells)
  ]
}

// 計画46・4CのC案（2026-10-18採用）。本文・図の文字は縮小しない。
#let publication-figure(n, caption, body) = block(
  breakable: false, above: 5mm, below: 5mm,
)[
  #rect(fill: rgb("f7f9fa"), stroke: 0.5pt + rgb("dce3e8"), radius: 4pt,
    inset: (x: 0pt, y: 3mm), body)
  #v(1mm)
  #text(size: 9pt, fill: muted)[図#n　#caption]
]

#let publication-conf(doc, header-label: none, footer-label: none) = {
  set page(paper: "a4", binding: left,
    margin: (inside: 24mm, outside: 20mm, top: 23mm, bottom: 23mm),
    // 柱は、そのページで始まる章、なければ直前の章を示す。
    // ヘッダーは本文より先に評価されるため、stateではなく見出しを検索する。
    header: context text(size: 8pt, fill: muted)[
      #if header-label != none { header-label } else {
        let chapters = query(heading.where(level: 1))
        let starting = chapters.filter(h => h.location().page() == here().page())
        let started = chapters.filter(h => h.location().page() < here().page())
        if starting.len() > 0 { starting.first().body }
        else if started.len() > 0 { started.last().body }
      }
    ],
    footer: context align(right, text(size: 8pt, fill: muted)[
      #if footer-label != none [#footer-label　]#counter(page).display()
    ]))
  set text(font: "Noto Sans JP", size: 11pt, lang: "ja", fill: rgb("253345"))
  set par(leading: 0.97em, spacing: 1.5em, justify: true)
  set enum(spacing: 1.25em)
  set heading(numbering: none, outlined: true)
  show heading.where(level: 1): set text(size: 23pt)
  show heading.where(level: 2): set text(size: 14pt, fill: rgb("246589"))
  show heading.where(level: 2): set block(above: 3.5mm, below: 1.5mm)
  // 目次・しおりの見出し文字列には装飾を含めない。
  show heading.where(level: 2): it => block(sticky: true, grid(
    columns: (1.8mm, 1fr), column-gutter: 2.2mm, align: horizon,
    circle(radius: 0.9mm, fill: rgb("246589"), stroke: none),
    it.body,
  ))
  show link: it => text(fill: rgb("246589"))[#underline(stroke: 0.6pt + rgb("246589"))[#it]]
  doc
}

#let manual-conf = publication-conf

// 2026-10-21確定の本番テーマ。見本ファイルには依存しない。
// 計画46・デザイン見本（2026-10-21）。章ごとに宝石の色を割り当てる案。
// 本文サイズ・余白・段落間隔は4CのC案を維持し、色・見出し・図の部品だけを変える。

// 宝石の色に、文字と、白い字を置く地に使う濃さ（ink）を足す。main は帯・線・宝石の絵に使う。
#let with-ink(groups) = groups.pairs().map(((key, g)) => (key, g + (ink: readable(g.main, on: g.light)))).to-dict()

// 章の色。名前は章扉に表示する。
#let gems = with-ink((
  "0": (shape: "quartz", name: "水晶", main: rgb("4f6d84"), light: rgb("edf2f6")),
  "1": (shape: "diamond", name: "ダイヤモンド", main: rgb("6c8aa3"), light: rgb("eef3f7")),
  "2": (shape: "topaz", name: "トパーズ", main: rgb("b06a17"), light: rgb("fbf1e4")),
  "3": (shape: "emerald", name: "エメラルド", main: rgb("1b7a54"), light: rgb("e6f3ed")),
  "4": (shape: "ruby", name: "ルビー", main: rgb("ad2840"), light: rgb("fbeaed")),
  "5": (shape: "sapphire", name: "サファイア", main: rgb("1f4fa3"), light: rgb("e8eef9")),
  "6": (shape: "amethyst", name: "アメジスト", main: rgb("71479e"), light: rgb("f1ebf8")),
  "7": (shape: "citrine", name: "シトリン", main: rgb("97760a"), light: rgb("faf4dd")),
  "A": (shape: "onyx", name: "オニキス", main: rgb("2c2f36"), light: rgb("eceef1")),
))
// 選べる宝石の一覧。章や編への割り当ては、この中から選ぶ。
#let stones = (
  quartz: (name: "水晶", main: rgb("4f6d84")),
  diamond: (name: "ダイヤモンド", main: rgb("6c8aa3")),
  topaz: (name: "トパーズ", main: rgb("b06a17")),
  amber: (name: "琥珀", main: rgb("c2700f")),
  citrine: (name: "シトリン", main: rgb("97760a")),
  emerald: (name: "エメラルド", main: rgb("1b7a54")),
  tourmaline: (name: "トルマリン", main: rgb("9a8a00")),
  ruby: (name: "ルビー", main: rgb("ad2840")),
  morganite: (name: "モルガナイト", main: rgb("c06a72")),
  amethyst: (name: "アメジスト", main: rgb("71479e")),
  sapphire: (name: "サファイア", main: rgb("1f4fa3")),
  aquamarine: (name: "アクアマリン", main: rgb("1f86a0")),
  onyx: (name: "オニキス", main: rgb("2c2f36")),
  opal: (name: "オパール", main: rgb("a8457f")),
  iolite: (name: "アイオライト", main: rgb("4b4fb0")),
  redberyl: (name: "レッドベリル", main: rgb("b3245a")),
  rough: (name: "原石", main: rgb("5b6876")),
)
#let book-tab-order = ("0", "1", "2", "3", "4", "5", "6", "7", "A")

// そのページで有効な章（章扉の目印から求める）。
#let book-current-key() = {
  let marks = query(<chapter-mark>).filter(m => m.location().page() <= here().page())
  if marks.len() > 0 { marks.last().value.key } else { none }
}
#let book-current-mark() = {
  let marks = query(<chapter-mark>).filter(m => m.location().page() <= here().page())
  if marks.len() > 0 { marks.last().value } else { none }
}
#let book-gem-of(key) = gems.at(if key == none { "0" } else { key })

// ロゴの宝石に合わせた菱形。縦横の線を入れ、上を明るくする。
// size は高さ。幅は高さの半分。
#let gem(size, color, outline: auto) = box(width: size * 0.5, height: size, baseline: 18%, {
  let w = size * 0.5
  let edge = if outline == auto { color.darken(40%) } else { outline }
  place(polygon(fill: gradient.linear(color.lighten(45%), color, angle: 90deg),
    stroke: (paint: edge, thickness: size * 0.06, join: "miter"),
    (w / 2, 0pt), (w, size / 2), (w / 2, size), (0pt, size / 2)))
  place(line(start: (w / 2, 0pt), end: (w / 2, size), stroke: size * 0.025 + edge))
  place(line(start: (0pt, size / 2), end: (w, size / 2), stroke: size * 0.025 + edge))
})

// 章の宝石を、その石らしいカットや結晶の形で描く。size は高さ。
//   水晶：先のとがった六角柱　トパーズ：ペアシェイプ　エメラルド：エメラルドカット
//   ルビー：オーバル　アメジスト：結晶の群れ　シトリン：ラウンドブリリアント　原石：不定形
// wire: true で線画（操作ガイド用）にする。
#let gem-shape(shape, size, color, outline: auto, wire: false) = {
  let u = size
  let edge = if wire { color } else if outline == auto { color.darken(40%) } else { outline }
  // 石ごとの塗り。水晶・ダイヤモンドは白に近い透明感、淡い石は明るめ、琥珀は内側が光る、
  // オニキスは黒、トルマリンは黄から黄緑にする。
  let clear = shape in ("quartz", "diamond")
  let body-fill = if wire { color.transparentize(88%) }
    else if clear { gradient.linear(white, color.lighten(78%), color.lighten(45%), angle: 70deg) }
    else if shape in ("aquamarine", "morganite") { gradient.linear(white, color.lighten(55%), color.lighten(5%), angle: 70deg) }
    else if shape == "amber" { gradient.radial(rgb("ffe08a"), color.lighten(10%), color.darken(35%), center: (38%, 32%)) }
    else if shape == "onyx" { gradient.linear(rgb("6a6e78"), rgb("1c1d22"), rgb("0c0c0f"), angle: 70deg) }
    else if shape == "opal" { gradient.linear(rgb("f4f8ff"), rgb("d3e4f6"), rgb("ddd3f1"), angle: 60deg) }
    else if shape == "iolite" { gradient.linear(color.lighten(45%), color, rgb("5d7fa8"), angle: 120deg) }
    else if shape == "tourmaline" { gradient.linear(rgb("fffbc2"), rgb("f4e04a"), rgb("d8bf16"), rgb("a8a21a"), angle: 90deg) }
    else { gradient.linear(color.lighten(50%), color, color.darken(15%), angle: 90deg) }
  if clear and not wire and outline == auto { edge = color.lighten(15%) }
  if shape == "onyx" and not wire and outline == auto { edge = rgb("08080a") }
  let rim = (paint: edge, thickness: u * (if clear { 0.04 } else { 0.055 }), join: "round")
  let facet = u * (if clear { 0.018 } else { 0.025 }) + edge.transparentize(if clear { 30% } else { 0% })
  let pt(x, y) = (x * u, y * u)
  // 左上から差す光沢を、同じ形に重ねる。
  let gloss = gradient.linear((white.transparentize(30%), 0%), (white.transparentize(75%), 30%), (white.transparentize(100%), 55%), (white.transparentize(100%), 100%), angle: 40deg)
  let poly(..pts) = {
    let p = pts.pos().map(((x, y)) => pt(x, y))
    place(polygon(fill: body-fill, stroke: rim, ..p))
    if not wire { place(polygon(fill: gloss, stroke: none, ..p)) }
  }
  let seg(a, b) = place(line(start: pt(..a), end: pt(..b), stroke: facet))
  let ring(cx, cy, rx, ry, n, rot: 0deg) = range(n).map(i => {
    let t = rot + 360deg * i / n
    (cx + rx * calc.sin(t), cy - ry * calc.cos(t))
  })
  let (w, draw) = if shape == "quartz" {
    (0.56, {
      poly((0.04, 0.4), (0.28, 0.02), (0.52, 0.4), (0.52, 0.98), (0.04, 0.98))
      seg((0.28, 0.02), (0.18, 0.44)); seg((0.28, 0.02), (0.38, 0.44))
      seg((0.04, 0.4), (0.18, 0.44)); seg((0.18, 0.44), (0.38, 0.44)); seg((0.38, 0.44), (0.52, 0.4))
      seg((0.18, 0.44), (0.18, 0.98)); seg((0.38, 0.44), (0.38, 0.98))
    })
  } else if shape == "topaz" {
    // ペアシェイプ：上がとがり、下が丸い
    let outer = range(24).map(i => {
      let t = 360deg * i / 24
      (0.4 + 0.36 * calc.sin(t) * calc.pow(calc.abs(calc.sin(t / 2)), 0.9), 0.52 - 0.47 * calc.cos(t))
    })
    let inner = outer.map(((x, y)) => (0.4 + (x - 0.4) * 0.48, 0.6 + (y - 0.52) * 0.48))
    (0.8, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..inner.map(((x, y)) => pt(x, y))))
      for i in range(0, 24, step: 4) { seg(outer.at(i), inner.at(i)) }
    })
  } else if shape == "emerald" {
    let oct(x0, y0, x1, y1, c) = ((x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c))
    let o = oct(0.03, 0.03, 0.73, 0.97, 0.16)
    let m = oct(0.13, 0.13, 0.63, 0.87, 0.11)
    let t = oct(0.23, 0.23, 0.53, 0.77, 0.06)
    (0.76, {
      poly(..o)
      place(polygon(fill: none, stroke: facet, ..m.map(((x, y)) => pt(x, y))))
      place(polygon(fill: none, stroke: facet, ..t.map(((x, y)) => pt(x, y))))
      for i in range(8) { seg(o.at(i), t.at(i)) }
    })
  } else if shape == "ruby" {
    let outer = ring(0.38, 0.5, 0.35, 0.47, 16)
    let table = ring(0.38, 0.5, 0.17, 0.23, 8)
    (0.76, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..table.map(((x, y)) => pt(x, y))))
      for i in range(8) { seg(table.at(i), outer.at(2 * i)) }
    })
  } else if shape == "amethyst" {
    (0.86, {
      poly((0.02, 0.98), (0.02, 0.52), (0.14, 0.34), (0.26, 0.52), (0.26, 0.98))
      poly((0.58, 0.98), (0.58, 0.46), (0.71, 0.27), (0.84, 0.46), (0.84, 0.98))
      poly((0.22, 0.98), (0.22, 0.3), (0.42, 0.02), (0.62, 0.3), (0.62, 0.98))
      seg((0.42, 0.02), (0.42, 0.98)); seg((0.22, 0.3), (0.62, 0.3))
    })
  } else if shape == "citrine" {
    let outer = ring(0.49, 0.5, 0.47, 0.47, 16)
    let table = ring(0.49, 0.5, 0.22, 0.22, 8, rot: 22.5deg)
    (0.98, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..table.map(((x, y)) => pt(x, y))))
      for i in range(8) {
        seg(table.at(i), outer.at(calc.rem(2 * i + 1, 16)))
        seg(table.at(i), outer.at(calc.rem(2 * i + 2, 16)))
      }
    })
  } else if shape == "tourmaline" {
    // 長い柱状の結晶。縦の筋が入る
    (0.52, {
      poly((0.06, 0.1), (0.17, 0.02), (0.35, 0.02), (0.46, 0.1), (0.46, 0.98), (0.06, 0.98))
      seg((0.06, 0.1), (0.46, 0.1))
      seg((0.17, 0.02), (0.17, 0.1)); seg((0.35, 0.02), (0.35, 0.1))
      seg((0.19, 0.1), (0.19, 0.98)); seg((0.33, 0.1), (0.33, 0.98))
    })
  } else if shape == "diamond" {
    // ブリリアントカットを横から見た形
    (1.0, {
      poly((0.2, 0.12), (0.8, 0.12), (0.98, 0.36), (0.5, 0.98), (0.02, 0.36))
      seg((0.02, 0.36), (0.98, 0.36))
      seg((0.2, 0.12), (0.26, 0.36)); seg((0.26, 0.36), (0.5, 0.12)); seg((0.5, 0.12), (0.74, 0.36)); seg((0.74, 0.36), (0.8, 0.12))
      seg((0.26, 0.36), (0.5, 0.98)); seg((0.5, 0.36), (0.5, 0.98)); seg((0.74, 0.36), (0.5, 0.98))
    })
  } else if shape == "amber" {
    // 琥珀：カットのない丸みのある塊。中に小さな粒
    let outer = range(30).map(i => {
      let t = 360deg * i / 30
      let r = 1 + 0.07 * calc.sin(3 * t) + 0.04 * calc.cos(5 * t)
      (0.46 + 0.42 * r * calc.sin(t), 0.52 - 0.44 * r * calc.cos(t))
    })
    (0.94, {
      poly(..outer)
      place(circle(radius: u * 0.035, fill: color.darken(45%).transparentize(30%), stroke: none), dx: u * 0.56, dy: u * 0.58)
      place(circle(radius: u * 0.022, fill: color.darken(45%).transparentize(40%), stroke: none), dx: u * 0.4, dy: u * 0.7)
    })
  } else if shape == "morganite" {
    // ハートシェイプ
    let heart = range(32).map(i => {
      let t = 360deg * i / 32
      let x = 16 * calc.pow(calc.sin(t), 3)
      let y = 13 * calc.cos(t) - 5 * calc.cos(2 * t) - 2 * calc.cos(3 * t) - calc.cos(4 * t)
      (0.48 + x * 0.028, 0.44 - y * 0.028)
    })
    let inner = heart.map(((x, y)) => (0.48 + (x - 0.48) * 0.45, 0.5 + (y - 0.44) * 0.45))
    (0.96, {
      poly(..heart)
      place(polygon(fill: none, stroke: facet, ..inner.map(((x, y)) => pt(x, y))))
      for i in range(0, 32, step: 4) { seg(heart.at(i), inner.at(i)) }
    })
  } else if shape == "sapphire" {
    // クッションカット：角の丸い四角
    let outer = range(28).map(i => {
      let t = 360deg * i / 28
      let sx = calc.sin(t); let cy = calc.cos(t)
      let k(v) = if v >= 0 { calc.pow(v, 0.55) } else { -calc.pow(-v, 0.55) }
      (0.43 + 0.4 * k(sx), 0.5 - 0.46 * k(cy))
    })
    let table = ring(0.43, 0.5, 0.18, 0.21, 8, rot: 22.5deg)
    (0.86, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..table.map(((x, y)) => pt(x, y))))
      for i in range(8) { seg(table.at(i), outer.at(calc.rem(int(calc.round(i * 3.5 + 2)), 28))) }
    })
  } else if shape == "aquamarine" {
    // マーキースカット：上下がとがった舟形
    let outer = range(28).map(i => {
      let t = 360deg * i / 28
      let sx = calc.sin(t)
      let k = if sx >= 0 { calc.pow(sx, 1.4) } else { -calc.pow(-sx, 1.4) }
      (0.32 + 0.3 * k, 0.5 - 0.48 * calc.cos(t))
    })
    let inner = outer.map(((x, y)) => (0.32 + (x - 0.32) * 0.45, 0.5 + (y - 0.5) * 0.55))
    (0.64, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..inner.map(((x, y)) => pt(x, y))))
      seg(outer.at(0), inner.at(0)); seg(outer.at(14), inner.at(14))
      for i in (4, 10, 18, 24) { seg(outer.at(i), inner.at(i)) }
    })
  } else if shape == "opal" {
    // オパール：丸いカボション。中に虹色の斑が浮かぶ
    let outer = ring(0.42, 0.5, 0.4, 0.47, 28)
    let patch(c, ..pts) = place(polygon(fill: c.transparentize(if wire { 70% } else { 40% }), stroke: none, ..pts.pos().map(((x, y)) => pt(x, y))))
    (0.84, {
      poly(..outer)
      patch(rgb("ff6fa8"), (0.2, 0.36), (0.34, 0.27), (0.4, 0.4), (0.27, 0.48))
      patch(rgb("3fd08a"), (0.46, 0.54), (0.62, 0.46), (0.68, 0.64), (0.52, 0.7))
      patch(rgb("3d8cff"), (0.26, 0.6), (0.4, 0.58), (0.4, 0.78), (0.28, 0.75))
      patch(rgb("ffd23f"), (0.48, 0.22), (0.62, 0.27), (0.58, 0.4), (0.47, 0.35))
      patch(rgb("a86bff"), (0.6, 0.72), (0.7, 0.7), (0.66, 0.84), (0.56, 0.82))
    })
  } else if shape == "iolite" {
    // アイオライト：辺がふくらんだ三角形（トリリアントカット）。見る向きで紫と青が変わる
    let corners = ((0.5, 0.05), (0.96, 0.88), (0.04, 0.88))
    let (gx, gy) = (0.5, 0.6)
    let outer = ()
    for i in range(3) {
      let (ax, ay) = corners.at(i)
      let (bx, by) = corners.at(calc.rem(i + 1, 3))
      for j in range(6) {
        let t = j / 6
        let (mx, my) = (ax + (bx - ax) * t, ay + (by - ay) * t)
        let (nx, ny) = (mx - gx, my - gy)
        let len = calc.sqrt(nx * nx + ny * ny)
        let bulge = 0.05 * calc.sin(180deg * t)
        outer.push((mx + nx / len * bulge, my + ny / len * bulge))
      }
    }
    let table = corners.map(((x, y)) => (gx + (x - gx) * 0.38, gy + (y - gy) * 0.38))
    (1.0, {
      poly(..outer)
      place(polygon(fill: none, stroke: facet, ..table.map(((x, y)) => pt(x, y))))
      for i in range(3) { seg(table.at(i), outer.at(i * 6)); seg(table.at(i), outer.at(i * 6 + 3)); seg(table.at(i), outer.at(calc.rem(i * 6 + 15, 18))) }
    })
  } else if shape == "redberyl" {
    // レッドベリル：平たい六角柱の結晶を斜め上から見た形
    let top = ring(0.5, 0.36, 0.44, 0.3, 6, rot: 30deg)
    (1.0, {
      poly(top.at(1), top.at(2), (top.at(2).at(0), top.at(2).at(1) + 0.32), (top.at(3).at(0), top.at(3).at(1) + 0.32), (top.at(4).at(0), top.at(4).at(1) + 0.32), top.at(4), top.at(3))
      poly(..top)
      seg(top.at(3), (top.at(3).at(0), top.at(3).at(1) + 0.32))
      let inner = ring(0.5, 0.36, 0.22, 0.15, 6, rot: 30deg)
      place(polygon(fill: none, stroke: facet, ..inner.map(((x, y)) => pt(x, y))))
    })
  } else if shape == "onyx" {
    // 磨いた楕円の石。白い縞が1本入る
    let outer = ring(0.4, 0.5, 0.37, 0.47, 28)
    let band = range(9).map(i => {
      let x = 0.07 + 0.66 * i / 8
      (x, 0.62 - 0.1 * calc.sin(180deg * i / 8))
    })
    (0.8, {
      poly(..outer)
      for i in range(8) { place(line(start: pt(..band.at(i)), end: pt(..band.at(i + 1)), stroke: u * 0.03 + white.transparentize(45%))) }
    })
  } else {
    // 原石：角の不ぞろいな塊
    (0.9, {
      poly((0.06, 0.55), (0.2, 0.18), (0.55, 0.04), (0.84, 0.24), (0.88, 0.66), (0.6, 0.96), (0.22, 0.9))
      seg((0.2, 0.18), (0.45, 0.5)); seg((0.45, 0.5), (0.84, 0.24)); seg((0.45, 0.5), (0.6, 0.96))
    })
  }
  // 小さな四つ星のきらめき。大きく描くときだけ置く。
  let sparkle(cx, cy, r) = place(polygon(fill: white, stroke: none,
    ..range(8).map(i => {
      let t = 45deg * i
      let rr = if calc.even(i) { r } else { r * 0.22 }
      (cx + rr * calc.sin(t), cy - rr * calc.cos(t))
    })))
  box(width: w * u, height: u, baseline: 18%, {
    draw
    if not wire and size >= 8mm {
      sparkle(w * u * 0.3, u * 0.2, u * 0.12)
      sparkle(w * u * 0.72, u * 0.62, u * 0.06)
    }
  })
}

#let book-fig-counter = counter("book-figure")

// 章扉。章の色の帯・章番号・リード文・この章の節を置く。
// 章・編の扉と自動目次は、同じ見出しからリンク・ページ番号を作る。
#let chapter-sections(marker, g, wire: false) = context {
  let next = query(selector(marker).after(here(), inclusive: false))
  let sel = selector(heading.where(level: 2)).after(here())
  if next.len() > 0 { sel = sel.before(next.first().location()) }
  let items = query(sel)
  // 節が2つまでの短い章では、一覧を置かずに本文を1頁へ収める
  if items.len() > 2 {
    let half = calc.ceil(items.len() / 2)
    let entry(hd) = link(hd.location(), box(width: 100%, inset: (y: 0.8mm),
      [#gem-shape(g.shape, 3.4mm, g.main, wire: wire)#h(1.6mm)#text(size: 9.5pt, hd.body)#box(width: 1fr)#text(size: 8.5pt, fill: muted, str(hd.location().page()))]))
    with-ruby-mode("off", block(width: 100%, fill: g.light, radius: 2mm, inset: (x: 5mm, y: 4mm), below: 7mm, {
      block(below: 3mm, text(size: 8.5pt, weight: "bold", fill: g.ink)[この章で扱うこと])
      grid(columns: (1fr, 1fr), column-gutter: 8mm,
        stack(..items.slice(0, half).map(entry)), stack(..items.slice(half).map(entry)))
    }))
  }
}


#let book-chapter(key, num, title, lead, target: none) = {
  pagebreak(weak: true)
  book-fig-counter.update(0)
  let g = gems.at(key)
  [#metadata((key: key, num: num, title: title)) <chapter-mark>]
  block(width: 100%, fill: g.main, radius: 3mm, inset: (x: 8mm, y: 6mm), below: 5mm, clip: true, {
    place(right + horizon, dx: -4mm, gem-shape(g.shape, 30mm, white.transparentize(78%), outline: white.transparentize(50%)))
    let appendix = key == "A"
    grid(columns: (auto, 1fr), column-gutter: if appendix { 0mm } else { 7mm }, align: horizon,
      if appendix { [] } else { text(size: 46pt, weight: "bold", fill: white, num) },
      {
        text(size: 8.5pt, fill: white.transparentize(15%), tracking: 0.12em)[#if appendix [APPENDIX] else [CHAPTER #num　#g.name]]
        v(1.5mm)
        {
          show heading: it => text(size: 23pt, fill: white, title)
          [#heading(level: 1, if key == "A" { title } else { [#num　#title] }) #target]
        }
      },
    )
  })
  block(width: 100%, below: 4mm, text(size: 11pt, lead))
  chapter-sections(<chapter-mark>, g)
}

// 小見出し（===）。左に章・編の色の線を付け、1つの小見出しに処理を1つ書く。
#let sub-heading(g, body) = block(sticky: true, above: 8mm, below: 3.6mm, stroke: (left: 1.2mm + g.main), inset: (left: 2.6mm, y: 0.9mm),
  text(size: 12pt, weight: "bold", fill: g.ink, body))

// 図。章ごとに「図4-2」のように番号を振り、枠の上辺に章の色を付ける。
#let book-fig-label(g, caption) = {
  let mark = book-current-mark()
  text(size: 9pt, fill: muted)[#text(weight: "bold", fill: g.ink)[図#if mark != none [#mark.num\-]#context book-fig-counter.display()]　#caption]
}
#let book-fig(caption, body) = context {
  book-fig-counter.step()
  let g = book-gem-of(book-current-key())
  // 図の中にはルビを振らない（本文で最初に出たところに振る）
  with-ruby-mode("off", block(breakable: false, above: 5mm, below: 5mm, width: 100%, {
    block(width: 100%, fill: rgb("f8f9fb"), stroke: (top: 1.2mm + g.main, rest: 0.5pt + rgb("dce3e8")),
      radius: (bottom: 2mm), inset: (x: 0mm, y: 4mm), body)
    v(1.2mm)
    book-fig-label(g, caption)
  }))
}

// 場面の絵（scripts/manual_figures/scenes.py で作る）。names は（絵の名前, 代替テキスト）を上から並べる。
#let scene(caption, ..names) = context {
  book-fig-counter.step()
  with-ruby-mode("off", block(breakable: false, above: 6mm, below: 6mm, width: 100%, {
    stack(spacing: 3mm, ..names.pos().map(((name, alt)) => image("figures/" + name + ".jpg", width: 100%, alt: alt)))
    v(1.5mm)
    book-fig-label(book-gem-of(book-current-key()), caption)
  }))
}

// 囲み。ポイント・例・GMへの3種類。
#let book-callout(kind, body, body-size: 10.5pt, breakable: false) = context {
  let g = book-gem-of(book-current-key())
  let label = (point: "ポイント", example: "例", gm: "GMへ").at(kind)
  block(width: 100%, fill: g.light, radius: (right: 2mm), inset: (left: 5mm, right: 5mm, y: 3.5mm),
    stroke: (left: 1.3mm + g.main), above: 3mm, below: 4mm, breakable: breakable, {
      block(below: 3.4mm, text(size: 9pt, weight: "bold", fill: g.ink)[#gem-shape(g.shape, 3.6mm, g.main)#h(1.5mm)#label])
      text(size: body-size, body)
    })
}

// 会話の例。GM は左、PL は右に、アイコンと吹き出しで並べる。
// icons に画像（立ち絵の顔など）を渡すと、文字のアイコンの代わりに使う。例：icons: (PL: image("..."))
#let talk(icons: (:), ..lines) = context {
  let g = book-gem-of(book-current-key())
  let icon(role) = {
    if role in icons {
      box(width: 11mm, height: 11mm, radius: 5.5mm, clip: true, icons.at(role))
    } else {
      let fill = if role == "GM" { ink } else { g.main.darken(10%) }
      box(width: 11mm, height: 11mm, circle(radius: 5.5mm, fill: fill, stroke: none,
        align(center + horizon, text(size: 9pt, weight: "bold", fill: white, role))))
    }
  }
  let speak(role, body) = {
    let gm = role == "GM"
    let fill = if gm { white } else { g.main.lighten(82%) }
    let edge = if gm { rgb("c9d2d9") } else { g.main.lighten(55%) }
    // 吹き出しのしっぽ：アイコンの側へ向けた小さな三角形
    let tail = if gm {
      polygon(fill: fill, stroke: (paint: edge, thickness: 0.5pt), (2.4mm, 0mm), (0mm, 1.6mm), (2.4mm, 3.2mm))
    } else {
      polygon(fill: fill, stroke: (paint: edge, thickness: 0.5pt), (0mm, 0mm), (2.4mm, 1.6mm), (0mm, 3.2mm))
    }
    let bubble = box(fill: fill, stroke: 0.5pt + edge, radius: 2.5mm, inset: (x: 3.5mm, y: 2.4mm), text(size: 10.5pt, body))
    block(breakable: false, above: 0mm, below: 2.6mm, grid(
      columns: if gm { (11mm, 2.2mm, 1fr, 12mm) } else { (12mm, 1fr, 2.2mm, 11mm) },
      align: (x, y) => top + if gm { left } else { right },
      ..if gm {
        (icon(role), pad(top: 3.2mm, left: 0.2mm, tail), bubble, [])
      } else {
        ([], bubble, pad(top: 3.2mm, right: 0.2mm, tail), icon(role))
      }
    ))
  }
  block(above: 4mm, below: 1mm, { for (role, body) in lines.pos().chunks(2) { speak(role, body) } })
}

// 図の部品：資源の札とダイス。
#let res(label, color, value) = box(fill: color.lighten(88%), stroke: 0.6pt + color, radius: 1.5mm,
  inset: (x: 1.6mm, y: 0.9mm), baseline: 22%,
  [#text(size: 7.5pt, weight: "bold", fill: readable(color, on: color.lighten(88%)), label)#h(1mm)#text(size: 9.5pt, weight: "bold", value)])
#let hp(v) = res("HP", rgb("c0392b"), v)
#let mp(v) = res("MP", rgb("2a6fb0"), v)
#let fp(v) = res("FP", rgb("b7791f"), v)

#let die(n, color: ink) = box(width: 6mm, height: 6mm, baseline: 25%, {
  place(top + left, rect(width: 6mm, height: 6mm, radius: 1.2mm, fill: white, stroke: 0.7pt + color))
  let p = (
    "1": ((1, 1),), "2": ((0, 0), (2, 2)), "3": ((0, 0), (1, 1), (2, 2)),
    "4": ((0, 0), (2, 0), (0, 2), (2, 2)), "5": ((0, 0), (2, 0), (1, 1), (0, 2), (2, 2)),
    "6": ((0, 0), (2, 0), (0, 1), (2, 1), (0, 2), (2, 2)),
  ).at(str(n), default: none)
  if p == none {
    place(center + horizon, text(size: 10pt, weight: "bold", fill: color, str(n)))
  } else {
    for (x, y) in p { place(top + left, dx: 1.35mm + x * 1.1mm, dy: 1.35mm + y * 1.1mm, circle(radius: 0.55mm, fill: color)) }
  }
})

// 人物の札。陣営は名前と線の色の両方で示す。
#let ally = rgb("246589")
#let enemy = rgb("a9493e")
#let card(title, color, body) = rect(width: 100%, inset: 3.5mm, radius: 2mm, fill: white, stroke: 0.8pt + color)[
  #text(size: 11pt, weight: "bold", fill: color, title) \ #v(0.5mm) #text(size: 10pt, body)
]
#let pair(left, right) = grid(columns: (1fr, 1fr), gutter: 6mm, left, right)

// 表の見出し行に章の色を付ける。
#let book-table(columns, header, ..rows) = context {
  let g = book-gem-of(book-current-key())
  table(columns: columns, stroke: (x, y) => (bottom: 0.5pt + rgb("dce3e8")),
    fill: (x, y) => if y == 0 { g.ink } else if calc.even(y) { rgb("f8f9fb") },
    table.header(..header.map(h => text(fill: white, weight: "bold", h))),
    ..rows)
}

#let book-conf(doc) = {
  set page(paper: "a4", binding: left,
    margin: (inside: 24mm, outside: 20mm, top: 23mm, bottom: 23mm),
    header: context {
      let mark = book-current-mark()
      if mark != none {
        let g = gems.at(mark.key)
        set text(size: 8pt)
        grid(columns: (1fr, auto), align: bottom,
          text(fill: muted)[#publications.book.title　#publication-status("book")],
          text(fill: g.ink, weight: "bold")[#if mark.key != "A" [#mark.num　]#mark.title])
        v(-1.5mm)
        line(length: 100%, stroke: 0.5pt + g.main.lighten(40%))
      }
    },
    footer: context {
      let mark = book-current-mark()
      let g = book-gem-of(if mark == none { none } else { mark.key })
      let n = counter(page).display()
      let odd = calc.odd(here().page())
      set text(size: 8.5pt, fill: g.ink, weight: "bold")
      if odd { align(right)[#n#h(2mm)#gem-shape(g.shape, 3.6mm, g.main)] } else { align(left)[#gem-shape(g.shape, 3.6mm, g.main)#h(2mm)#n] }
    },
    // 外側の余白に章のつまみを置く。
    background: context {
      let mark = book-current-mark()
      if mark != none {
        let idx = book-tab-order.position(k => k == mark.key)
        let g = gems.at(mark.key)
        let odd = calc.odd(here().page())
        let label = if mark.key == "A" { "巻末" } else { mark.num }
        place(if odd { top + right } else { top + left }, dy: 28mm + idx * 25mm,
          rect(width: 9mm, height: 21mm, fill: g.ink,
            radius: if odd { (left: 2mm) } else { (right: 2mm) },
            align(center + horizon, text(size: if mark.key == "A" { 7pt } else { 11pt }, weight: "bold", fill: white, label))))
      }
    })
  set text(font: "Noto Sans JP", size: 11pt, lang: "ja", fill: ink)
  set par(leading: 0.97em, spacing: 1.5em, justify: true)
  set enum(spacing: 1.25em)
  // 表の余白と罫線は全部の表でそろえる。個々の表では余白を指定しない（ルビの入る行も収まる高さ）。
  set table(inset: (x: 6pt, top: 6.5pt, bottom: 5pt), stroke: 0.6pt + rgb("dce3e8"))
  show table: set par(leading: 0.8em, spacing: 0.9em, justify: false)
  show table: it => [#ruby-in-table.update(true)#it#ruby-in-table.update(false)]
  set heading(numbering: none, outlined: true)
  show heading.where(level: 3): set heading(bookmarked: false)
  show heading.where(level: 3): it => context sub-heading(book-gem-of(book-current-key()), it.body)
  show heading.where(level: 1): set text(size: 23pt)
  show heading.where(level: 1): set block(above: 0pt, below: 0pt)
  show heading.where(level: 2): it => context {
    let g = book-gem-of(book-current-key())
    block(sticky: true, above: 10mm, below: 3.5mm, {
      grid(columns: (5mm, 1fr), column-gutter: 2.2mm, align: horizon,
        align(center, gem-shape(g.shape, 5mm, g.main)), text(size: 14pt, fill: g.ink, weight: "bold", with-ruby-mode("always", it.body)))
      v(-1mm)
      line(length: 100%, stroke: 0.5pt + g.main.lighten(60%))
    })
  }
  show link: it => text(fill: rgb("246589"), it)
  show: ruby-rules
  doc
}

// 計画46・デザイン見本（操作ガイド）。基本ルールブックと同じ骨組みに、線画の宝石・等幅の英字ラベル・
// 角括弧の図枠・格子模様を加えて、少しだけデジタルな雰囲気にする。

#let mono = ("DejaVu Sans Mono",)
#let night = rgb("13213a")

// 編ごとの色と宝石。
#let guide-parts = with-ink((
  "intro": (shape: "amber", code: "INTRO", label: "巻頭", main: rgb("c2700f"), light: rgb("fbf0e2")),
  "common": (shape: "aquamarine", code: "COMMON", label: "共通", main: rgb("1f86a0"), light: rgb("e4f4f8")),
  "pl": (shape: "iolite", code: "PL", label: "PL編", main: rgb("4b4fb0"), light: rgb("ecedf9")),
  "gm": (shape: "opal", code: "GM", label: "GM編", main: rgb("a8457f"), light: rgb("f8ecf3")),
  "index": (shape: "tourmaline", code: "INDEX", label: "索引", main: rgb("9a8a00"), light: rgb("f8f5d8")),
))
#let guide-tab-order = ("intro", "common", "pl", "gm", "index")

// 章の名前。PL編とGM編は番号が重なるので、編の名前を付けて「PL 1」のようにする。
#let guide-chapter-name(mark) = {
  let part = guide-parts.at(mark.part)
  if mark.part in ("pl", "gm") { part.code + " " + mark.code } else if mark.code == "END" { "巻末" } else { part.label }
}

#let guide-current-mark() = {
  let marks = query(<guide-mark>).filter(m => m.location().page() <= here().page())
  if marks.len() > 0 { marks.last().value } else { none }
}
#let guide-part-of(mark) = guide-parts.at(if mark == none { "intro" } else { mark.part })

#let guide-fig-counter = counter("guide-figure")

// 細い格子の模様。章扉の帯に敷く。
#let grid-pattern(color) = tiling(size: (4mm, 4mm), {
  place(line(start: (0pt, 0pt), end: (4mm, 0pt), stroke: 0.3pt + color))
  place(line(start: (0pt, 0pt), end: (0pt, 4mm), stroke: 0.3pt + color))
})

// 角だけを描く枠。
#let corner-frame(color, body, inset: 4mm) = block(width: 100%, inset: inset, {
  let c = 4mm
  let st = 1pt + color
  place(top + left, dx: -inset, dy: -inset, { place(line(end: (c, 0pt), stroke: st)); place(line(end: (0pt, c), stroke: st)) })
  place(top + right, dx: inset, dy: -inset, { place(right, line(start: (-c, 0pt), end: (0pt, 0pt), stroke: st)); place(right, line(end: (0pt, c), stroke: st)) })
  place(bottom + left, dx: -inset, dy: inset, { place(bottom, line(end: (c, 0pt), stroke: st)); place(bottom, line(start: (0pt, -c), end: (0pt, 0pt), stroke: st)) })
  place(bottom + right, dx: inset, dy: inset, { place(bottom + right, line(start: (-c, 0pt), end: (0pt, 0pt), stroke: st)); place(bottom + right, line(start: (0pt, -c), end: (0pt, 0pt), stroke: st)) })
  body
})

// 章扉。紺の帯に格子を敷き、編のコードと章名を置く。
#let guide-chapter(part, code, title, lead, target: none) = {
  pagebreak(weak: true)
  guide-fig-counter.update(0)
  let g = guide-parts.at(part)
  let mark = (part: part, code: code, title: title)
  let name = guide-chapter-name(mark)
  [#metadata(mark) <guide-mark>]
  block(width: 100%, fill: night, radius: 2mm, clip: true, below: 5mm, {
    place(top + left, rect(width: 100%, height: 100%, fill: grid-pattern(g.main.transparentize(70%))))
    place(top + left, rect(width: 100%, height: 1.2mm, fill: g.main))
    place(right + horizon, dx: -8mm, gem-shape(g.shape, 26mm, g.main.lighten(30%), wire: true))
    block(inset: (x: 8mm, top: 7mm, bottom: 6mm), {
      block(below: 3mm, text(font: mono, size: 8.5pt, fill: g.main.lighten(45%), tracking: 0.08em)[\/\/ #g.code])
      {
        show heading: it => text(size: 23pt, fill: white, it.body)
        [#heading(level: 1, if part in ("intro", "index") { title } else [#name　#title]) #target]
      }
    })
  })
  block(width: 100%, below: 6mm, text(size: 11pt, lead))
  chapter-sections(<guide-mark>, g, wire: true)
}

#let guide-fig(caption, body) = context {
  guide-fig-counter.step()
  let mark = guide-current-mark()
  let g = guide-part-of(mark)
  // 図はアプリの画面を表すので、中にはルビを振らない
  with-ruby-mode("off", block(breakable: false, above: 5mm, below: 5mm, width: 100%, {
    corner-frame(g.main, block(width: 100%, fill: g.light.transparentize(40%), inset: (y: 1mm), body), inset: 0mm)
    v(2mm)
    text(size: 9pt, fill: muted)[#text(font: mono, weight: "bold", fill: g.ink)[FIG #guide-chapter-name(mark)\-#context guide-fig-counter.display()]　#caption]
  }))
}

#let guide-callout(kind, body, body-size: 10.5pt, breakable: false) = context {
  let g = guide-part-of(guide-current-mark())
  let label = (tip: "TIP", check: "CHECK", gm: "GM").at(kind)
  let ja = (tip: "ポイント", check: "確かめること", gm: "GMの操作").at(kind)
  block(width: 100%, fill: g.light, inset: (left: 5mm, right: 5mm, y: 3.5mm),
    stroke: (left: 1.3mm + g.main), above: 3mm, below: 4mm, breakable: breakable, {
      block(below: 3.4mm, {
        text(font: mono, size: 8.5pt, weight: "bold", fill: g.ink)[\[#label\]]
        h(1.5mm)
        text(size: 9pt, weight: "bold", fill: g.ink, ja)
      })
      text(size: body-size, body)
    })
}

#let guide-table(columns, header, ..rows) = context {
  let g = guide-part-of(guide-current-mark())
  table(columns: columns, stroke: (x, y) => (bottom: 0.5pt + rgb("dce3e8")),
    fill: (x, y) => if y == 0 { night } else if calc.even(y) { rgb("f8f9fb") },
    table.header(..header.map(h => text(fill: g.main.lighten(55%), weight: "bold", h))),
    ..rows)
}

#let guide-conf(doc) = {
  set page(paper: "a4", binding: left,
    margin: (inside: 24mm, outside: 20mm, top: 23mm, bottom: 23mm),
    header: context {
      let mark = guide-current-mark()
      if mark != none {
        let g = guide-part-of(mark)
        set text(size: 8pt)
        grid(columns: (1fr, auto), align: bottom,
          text(fill: muted)[#publications.guide.title　#publication-status("guide")],
          text(fill: g.ink, weight: "bold")[#guide-chapter-name(mark)　#mark.title])
        v(-1.5mm)
        line(length: 100%, stroke: (paint: g.main.lighten(30%), thickness: 0.5pt, dash: "dashed"))
      }
    },
    footer: context {
      let g = guide-part-of(guide-current-mark())
      // ページ番号を3桁にそろえる（"001" の書式は前に0を足すだけで、10ページ以降が4桁になるため使わない）
      let page-no = str(counter(page).get().first())
      let n = "0" * calc.max(0, 3 - page-no.len()) + page-no
      set text(font: mono, size: 8.5pt, fill: g.ink, weight: "bold")
      if calc.odd(here().page()) { align(right)[\[ #n \]] } else { align(left)[\[ #n \]] }
    },
    background: context {
      let mark = guide-current-mark()
      if mark != none {
        let idx = guide-tab-order.position(k => k == mark.part)
        let g = guide-parts.at(mark.part)
        let odd = calc.odd(here().page())
        place(if odd { top + right } else { top + left }, dy: 30mm + idx * 30mm,
          rect(width: 9mm, height: 26mm, fill: night,
            stroke: if odd { (left: 1.2mm + g.main) } else { (right: 1.2mm + g.main) },
            align(center + horizon, rotate(-90deg, reflow: true, text(font: mono, size: 9pt, weight: "bold", fill: g.main.lighten(40%), g.code)))))
      }
    })
  set text(font: "Noto Sans JP", size: 11pt, lang: "ja", fill: ink)
  set par(leading: 0.97em, spacing: 1.5em, justify: true)
  set enum(spacing: 1.25em)
  // 表の余白と罫線は全部の表でそろえる。個々の表では余白を指定しない（ルビの入る行も収まる高さ）。
  set table(inset: (x: 6pt, top: 6.5pt, bottom: 5pt), stroke: 0.6pt + rgb("dce3e8"))
  show table: set par(leading: 0.8em, spacing: 0.9em, justify: false)
  show table: it => [#ruby-in-table.update(true)#it#ruby-in-table.update(false)]
  set heading(numbering: none, outlined: true)
  show heading.where(level: 3): set heading(bookmarked: false)
  show heading.where(level: 3): it => context sub-heading(guide-part-of(guide-current-mark()), it.body)
  show heading.where(level: 1): set text(size: 23pt)
  show heading.where(level: 1): set block(above: 0pt, below: 0pt)
  show heading.where(level: 2): it => context {
    let g = guide-part-of(guide-current-mark())
    block(sticky: true, above: 10mm, below: 3.5mm, {
      grid(columns: (5mm, 1fr), column-gutter: 2.2mm, align: horizon,
        align(center, gem-shape(g.shape, 5mm, g.main, wire: true)),
        text(size: 14pt, fill: g.ink, weight: "bold", with-ruby-mode("always", it.body)))
      v(-1mm)
      line(length: 100%, stroke: (paint: g.main.lighten(50%), thickness: 0.5pt, dash: "dashed"))
    })
  }
  show: ruby-rules
  doc
}

#let publication-toc(guide: false) = context {
  pagebreak(weak: true)
  text(size: 26pt, weight: "bold")[目次]
  v(6mm)
  let chapters = query(heading.where(level: 1))
  let marks = query(if guide { <guide-mark> } else { <chapter-mark> })
  for (i, hd) in chapters.enumerate() {
    let mark = marks.at(i).value
    let g = if guide { guide-part-of(mark) } else { gems.at(mark.key) }
    let label = if guide { guide-chapter-name(mark) } else if mark.key == "A" { "巻末" } else { mark.num }
    let sel = selector(heading.where(level: 2)).after(hd.location())
    if i + 1 < chapters.len() { sel = sel.before(chapters.at(i + 1).location()) }
    let items = query(sel)
    block(breakable: false, below: 5mm, {
      set block(spacing: 2.2mm)
      link(hd.location(), grid(columns: (9mm, 1fr, auto), column-gutter: 3mm, align: horizon,
        box(width: 9mm, height: 9mm, fill: if guide { night } else { g.ink }, radius: 1.5mm,
          align(center + horizon, text(size: if guide or mark.key == "A" { 8.5pt } else { 12pt }, weight: "bold", fill: white, label))),
        text(size: 13pt, weight: "bold", fill: g.ink, mark.title),
        text(size: 11pt, weight: "bold", fill: g.ink, str(hd.location().page()))))
      let half = calc.ceil(items.len() / 2)
      let row(h) = link(h.location(), box(width: 100%, inset: (y: 0.9mm),
        [#text(size: 9.5pt, h.body)#box(width: 1fr, inset: (x: 1.5mm), repeat(text(size: 7pt, fill: rgb("c3cbd3"))[・]))#text(size: 9pt, fill: muted, str(h.location().page()))]))
      pad(left: 12mm, grid(columns: (1fr, 1fr), column-gutter: 9mm,
        stack(..items.slice(0, half).map(row)), stack(..items.slice(half).map(row))))
    })
  }
}

// ジェムリアのロゴ（assets/gemuria_logo.png、1280×720pxの白地）。絵柄は(198,107)〜(1065,587)。
// 切り抜かずに全体を置き、絵柄の上端が y、絵柄の中央がページの中央に来るようにずらす。width は絵柄の幅。
#let logo(y, width) = {
  let s = width / 867
  place(top + center, dy: y - 107 * s, dx: (640 - 631.5) * s,
    image("assets/gemuria_logo.png", width: 1280 * s, alt: "ジェムリアプロジェクトのロゴ"))
}
#let serif = ("Noto Serif JP",)
#let trpg-mark = align(center, stack(spacing: 3mm,
  grid(columns: (1fr, auto, 1fr), column-gutter: 4mm, align: horizon,
    line(length: 100%, stroke: 0.8pt + ink), gem(9mm, rgb("4a90d9"), outline: ink),
    line(length: 100%, stroke: 0.8pt + ink)),
  text(font: serif, size: 30pt, weight: "black", tracking: 0.35em, fill: ink)[TRPG],
  text(font: serif, size: 8pt, tracking: 0.3em, fill: muted)[TABLETOP ROLE-PLAYING GAME],
))
#let book-cover() = page(header: none, footer: none, background: none, margin: 0pt)[
  #let keys = book-tab-order
  #place(top + left, rect(width: 100%, height: 5mm, fill: gradient.linear(..keys.map(k => gems.at(k).main))))
  #logo(40mm, 150mm)
  #place(top + center, dy: 137mm, box(width: 110mm, trpg-mark))
  #place(top + center, dy: 180mm, box(width: 150mm, align(center, stack(spacing: 7mm,
    text(font: serif, size: 14pt, style: "italic", fill: muted)[The Ray, from Perfect Gemstone],
    text(size: 34pt, weight: "bold", fill: ink)[#publications.book.title],
  ))))
  #place(bottom + center, dy: -22mm, box(width: 160mm, grid(columns: keys.len(), column-gutter: 4mm,
    ..keys.map(k => align(center + bottom, gem-shape(gems.at(k).shape, 13mm, gems.at(k).main))))))
  #place(bottom + left, rect(width: 100%, height: 5mm, fill: gradient.linear(..keys.map(k => gems.at(k).main))))
  #place(bottom + center, dy: -10mm, text(size: 8pt, fill: muted)[#publication-status("book")])
]
#let guide-cover() = page(header: none, footer: none, background: none, margin: 0pt)[
  #place(bottom + left, rect(width: 100%, height: 95mm, fill: night))
  #place(bottom + left, rect(width: 100%, height: 95mm, fill: grid-pattern(rgb("1f86a0").transparentize(75%))))
  #place(bottom + left, dy: -95mm, rect(width: 100%, height: 1.2mm, fill: gradient.linear(rgb("1f86a0"), rgb("4b4fb0"), rgb("a8457f"))))
  #logo(40mm, 150mm)
  #place(top + center, dy: 132mm, box(width: 150mm, align(center, stack(spacing: 6mm,
    text(font: mono, size: 10pt, tracking: 0.3em, fill: muted)[TRPG \/\/ SESSION OPERATION GUIDE],
    text(size: 34pt, weight: "bold", fill: ink)[#publications.guide.title],
    text(size: 12pt, fill: muted)[共通編・PL編・GM編],
  ))))
  #place(bottom + left, dx: 30mm, dy: -45mm, stack(spacing: 4mm,
    ..(("common", "共通　始める前に"), ("pl", "PL 1〜4　キャラクターと操作"), ("gm", "GM 1〜4　卓の準備と進行")).map(((k, t)) => {
      let g = guide-parts.at(k)
      grid(columns: (8mm, auto), column-gutter: 3mm, align: horizon,
        gem-shape(g.shape, 7mm, g.main.lighten(30%), wire: true),
        text(fill: white, size: 11pt)[#text(font: mono, fill: g.main.lighten(40%))[#g.code]　#t])
    })))
  #place(bottom + right, dx: -20mm, dy: -12mm, text(font: mono, size: 7.5pt, fill: rgb("8d9aab"))[#text(font: "Noto Sans JP", publication-status("guide"))])
]

// 図の人物・流れを2冊で共有。固有の数値や説明は各原稿に残す。
#let blue = ally
#let red = enemy
#let flow(body) = block(width: 100%)[#align(center, body)]
#let publication-header(key, guide: false, ..cells) = {
  let g = if guide { guide-parts.at(key) } else { gems.at(key) }
  table.header(..cells.pos().map(c => table.cell(fill: if guide { night } else { g.ink },
    text(fill: if guide { g.main.lighten(55%) } else { white }, weight: "bold", c))))
}

// 引くための表（各章末の「困ったとき」・読む順番・巻末の早見）の小さめの組み。表をこの中に置く。
#let compact(body) = {
  set text(size: 10pt)
  // 上は、表の1行目に振るルビが罫線に触れない空き
  set table(inset: (x: 6pt, top: 6.6pt, bottom: 4pt))
  show table: set par(leading: 0.72em)
  body
}

// 版C：用語・式・近接した例外・節末の関連参照。
#let term(body, target: none, guide: false) = context {
  let g = if guide { guide-part-of(guide-current-mark()) } else { book-gem-of(book-current-key()) }
  let marked = text(weight: "bold", fill: g.ink, body)
  if target == none or query(target).len() != 1 { marked } else { link(target, box(marked)) }
}

// ●・項目の名前・説明を1行に並べる。width は名前の幅。説明の折り返しは名前の下へ回り込ませない。
// numbered なら、画面の写真に付けた番号と同じ丸数字を●の代わりに置く。
#let points(width, guide: false, numbered: false, ..rows) = context {
  let g = if guide { guide-part-of(guide-current-mark()) } else { book-gem-of(book-current-key()) }
  set par(justify: false)
  let mark(i) = if numbered {
    move(dy: -0.75mm, circle(radius: 2.5mm, inset: 0pt, fill: readable(g.main), align(center + horizon, text(size: 8pt, weight: "bold", fill: white, str(i + 1)))))
  } else { text(size: 8pt, fill: readable(g.main), baseline: 0.35mm)[●] }
  // 3つまでの一覧は頁をまたがせない。
  block(breakable: rows.pos().len() > 3, above: 6mm, below: 6.5mm, inset: (left: 2mm), grid(columns: (if numbered { 5mm } else { 4mm }, width, 1fr), column-gutter: (if numbered { 2mm } else { 1mm }, 4mm), row-gutter: 4.7mm,
    ..rows.pos().enumerate().map(((i, (name, body))) => (mark(i), strong(name), body)).flatten()))
}

// 見出し名を管理元にし、単独レビューでは元の案内を表示する。
#let heading-text(body) = {
  if body.has("text") { body.text }
  else if body.has("children") { body.children.map(heading-text).join() }
  else { "" }
}
#let section-ref(target, fallback, prefix: "", named: true, page: false) = context {
  let found = query(target)
  if found.len() != 1 { fallback } else {
    let hd = found.first()
    let title = heading-text(hd.body).replace(regex("^([0-9]+|PL [0-9]+|GM [0-9]+|共通)　"), "")
    let body = if named { [#prefix「#title」] } else { fallback }
    if page { body = [#body（#hd.location().page()ページ）] }
    // 参照は長いので、まとまり（box）にせず行の途中で折り返せるようにする。
    link(target, body)
  }
}
#let formula(body) = box(fill: rgb("eef1f4"), radius: 1mm, inset: (x: 1.2mm, y: 0.4mm), outset: (y: 0.6mm), text(weight: "bold", body))
// 例外は、対象の規則のすぐ後ろに置く。前後の間隔は本文の段落と同じ考え方でそろえ、詰めすぎない。
#let except(body) = block(above: 5mm, below: 4.5mm, inset: (left: 4mm, y: 1.2mm), stroke: (left: 0.8pt + rgb("9aa6b2")),
  [#text(size: 9.5pt, weight: "bold", fill: muted)[ただし]　#body])
#let related(..items) = block(above: 7mm, below: 4mm,
  text(size: 9.5pt, fill: muted)[関連　#items.pos().join("　／　")])
