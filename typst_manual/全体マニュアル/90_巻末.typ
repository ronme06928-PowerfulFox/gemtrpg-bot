// 計画46・R09。照合・保留事項は出典・不足台帳§19.31。
#import "../manual_theme.typ": *
#let chapter-header = publication-header.with("A")
// 用語索引。用語・節の名前・頁番号を2段で並べ、節の名前と頁番号は参照先の見出しから作る。
// ルビは用語だけに振る。単独レビューで参照先が無い用語は、用語だけを出す。
#let term-index(..groups) = {
  let row(term, target) = context {
    let found = query(target)
    let (section, number) = if found.len() == 1 { (heading-text(found.first().body), str(found.first().location().page())) } else { ("", "") }
    let line = text(fill: ink, grid(columns: (35.5mm, 1fr, 6mm), column-gutter: 1.2mm, align: (left, left, right),
      term, with-ruby-mode("off", text(size: 8pt, fill: muted, section)), strong(number)))
    // 行が段をまたぐと、リンクの範囲が頁全体に広がる。
    block(width: 100%, breakable: false, above: 0mm, below: 3.2mm, if found.len() == 1 { link(target, line) } else { line })
  }
  set text(size: 10pt)
  set par(leading: 0.6em, justify: false)
  columns(2, gutter: 9mm, for (kana, terms) in groups.pos() {
    block(width: 100%, above: 5.5mm, below: 3.2mm, inset: (bottom: 1.2mm), sticky: true, stroke: (bottom: 0.8pt + gems.A.main),
      strong(kana))
    for (term, target) in terms { row(term, target) }
  })
}
#let appendix-table(..cells) = table(columns: (24%, 26%, 50%), stroke: 0.6pt + rgb("dce3e8"), ..cells.pos())

// 戦闘の早見の部品。まとまりの見出しの右に、詳しい節と頁番号を置く。
#let quick-part(title, target, chapter) = block(above: 4.4mm, below: 1.6mm, sticky: true, grid(columns: (1fr, auto), align: horizon,
  heading(level: 3, title), text(size: 8.5pt, section-ref(target, [], prefix: chapter, page: true))))
// 順番の帯の絵と、その下の説明。widths は絵の各段の幅の比。
#let quick-strip(name, alt, widths, ..notes) = block(above: 2mm, below: 0mm, {
  image("../figures/" + name + ".jpg", width: 100%, alt: alt)
  v(-1mm)
  grid(columns: widths, column-gutter: 3mm, ..notes)
})

#book-chapter("A", "巻末", [巻末], [
  作成時の補正と戦闘中の恩恵を、出身ごとに確認します。作成時の計算は#section-ref(<r02-origin-adjustments>, [第2章「出身による補正」], prefix: "第2章")、成長の予算は#section-ref(<r07-budget>, [第7章「取得コストの上限」], prefix: "第7章")を参照してください。
], target: <rules-appendix>)

== 出身国ボーナスの表 <r09-origin>


他国の恩恵を選べる出身では、選んだ恩恵に従って計算します。

#appendix-table(
  chapter-header([*出身*], [*恩恵の名前*], [*効果*]),
  [ヨキューク・ツォー], [色とりどりの輝石], [他国の出身の恩恵を一つ選び、その恩恵に従って計算します。],
  [アーク・ジェムリア], [空を巡る叡智], [他国の出身の恩恵を一つ選び、その恩恵に従って計算します。],
  [ラティウム], [小麦色の風], [ラウンド開始時、50%の確率でFPを1得ます。],
  [アヌッサ・ホロウ], [大魔女の末裔], [最大MPに+1します。],
  [マホロバ], [神樹の恩寵], [ラウンド終了時、HPを3回復します。],
  [ラグラゼシス（都市部）], [厄災を探究せし理性], [魔法スキルの取得コスト合計のうち1点を追加で賄えます。情報収集技能4種（対話・尋問・諜報・窃取）の技能レベルに+1します。],
  [ラグラゼシス（非都市部）], [厄災と共に生きる知恵], [取得コスト上限が1点上がります。情報収集技能4種の技能レベルに−1します。],
  [ギァン・バルフ], [反撃の石], [防御スキルでマッチに勝つと、決着時に相手の威力を上回った分の反撃ダメージを与えます。],
  [ワダツミ], [誉れ高き刃], [斬撃スキルの基礎威力に+1します。],
  [シンシア], [爆縮], [攻撃が当たるたびに、追加で5のダメージを与えます。1回の戦闘で8回までです。],
  [オーセクト], [世界を見下ろす黒鳥], [他国の出身の恩恵を一つ選び、その恩恵に従って計算します。],
  [ヴァルヴァイレ], [畏怖の衣], [マッチの相手のスキルのマッチ威力に−1します。威力を比べるときだけに働きます。],
  [フローディアス], [活力の行き重なる落合], [対話・鑑定の技能レベルに+2、戦闘中の回避補正威力に+1します。相手陣営に、盤面に配置されたヴァルヴァイレ出身のキャラクターがいるとき、回避のダイス威力にさらに+1します。対話・鑑定の技能レベルには追加しません。],
  [アルトマギア], [狭霧に息づく神秘], [ラウンド終了時、自分のMPを1回復します。],
  [グラン・リテラール・ブラン], [いずれ彩られる純白], [攻撃スキル的中時、対象に2ラウンド続く「色彩」を付与します。色彩は、付与した側と同陣営のキャラクターが、その相手陣営の対象へ攻撃スキルを使うとき、基礎威力に+1する目印です。],
  [エムリダ], [盛夏と共鳴る高揚], [五感・本能・運動・回避の技能レベルに+1します。戦闘中、盤面に配置された、自分と同じ速度値の別のキャラクターがいれば、自分のスキルの基礎威力に+1します。],
  [アル・カルメイル], [砂海を流離う行人], [最大HPに+20、本能・隠密の技能レベルに+2します。],
)

#block(breakable: false)[
== 探索判定の早見 <r09-check>

#compact[
#table(columns: (19%, 81%), stroke: 0.6pt + rgb("dce3e8"),
  chapter-header([*項目*], [*確認すること／詳しい章・節*]),
  [探索判定], [#formula[判定値＝GM指定の個数の6面ダイスの合計＋探索技能のレベル]。 \ #section-ref(<r03-dice>, [第3章「技能とダイスの個数」], prefix: "第3章")#section-ref(<r03-formula>, [「判定値の求め方」], prefix: "")],
  [成功], [判定値が目標値以上なら成功。 \ #section-ref(<r03-success>, [第3章「成功と失敗」], prefix: "第3章")],
)
]
]

// 1頁だけを開くか印刷して使うので、この節は1頁に収める（計画76 C1）。
#pagebreak(weak: true)
== 戦闘の早見 <r09-quick>

#[
#set text(size: 9.5pt)
#set par(leading: 0.7em, spacing: 0.9em, justify: false)
#set table(inset: (x: 5pt, top: 4.4pt, bottom: 3.4pt), stroke: (x, y) => (bottom: 0.5pt + rgb("dce3e8")))
#show table: set par(leading: 0.68em)

第4・5章の要約です。状態異常は#section-ref(<r06-quick>, [第6章「効果の早見表」], prefix: "第6章", page: true)を参照してください。

#quick-part([1ラウンドの流れ], <r04-round>, "第4章")
#quick-strip("round", "左から順に、ラウンド開始、選択フェーズ、解決フェーズ、ラウンド終了。", (1fr, 1fr, 1fr, 1fr),
  [スロットごとに、敏捷で決まる範囲から速度値を振る。],
  [スロットごとにスキルと対象を選び、確定する。],
  [戦闘開始時、広域、単体、戦闘終了時の順。単体は速度値の高い順。],
  [出血などの終了時の効果を処理し、バリアを消す。])

#quick-part([マッチの成立], <r05-match>, "第5章")
#table(columns: (30%, 70%),
  [互いに相手のスロットを指定], [*マッチ*],
  [自分の速度値が対象より高い], [*引き寄せ*。対象の単体スロットが自分へ向き、マッチになる。],
  [一方だけが指定], [*一方攻撃*。受ける側に未使用の防御・回避があれば、自動で使用する。],
  [防御・回避どうし], [*不発*。スロットを消費する。使用コスト・効果・勝利FPはない。],
  [同陣営への指定], [マッチにならない。スキルの効果を処理する。],
)

#quick-part([マッチの決着], <r05-clash>, "第5章")
#table(columns: (10%, 40%, 25%, 25%),
  chapter-header([*相手*], [*比較*], [*攻撃側が勝利*], [*相手側が勝利*]),
  [*攻撃*], [残ったダイスをすべて振る。低い側は右端の1個を破壊され、なくなると敗北。], table.cell(colspan: 2)[勝った側が、残ったダイスで攻撃する。 \ *勝った側に勝利FP＋1*],
  [*防御*], [攻撃と同じ。防御側は、決着時の威力と同じ値のバリアを得る。], [残ったダイスの攻撃を、防御側がバリアで受ける。], [攻撃は行わない。 \ *防御側に勝利FP＋1*],
  [*回避*], [攻撃1回ごとに比較する。攻撃の威力以上で避け、低いと右端の1個を破壊される。], [避けられなかった攻撃が当たる。], [避けられなかった攻撃があれば当たる。 \ *回避側に勝利FP＋1*],
)
双方のダイスが同時になくなると*引き分け*です。どちらも攻撃せず、勝利FPもありません。

#quick-part([威力とダメージの計算], <r05-correction>, "第5章")
#table(columns: (17%, 83%),
  [*①の面数*], [#formula[元の面数＋能力補正]　物理・魔法・防御（生命力÷4）・回避（敏捷÷4）の補正],
  [*マッチ威力*], [#formula[基礎威力＋残ったダイスの出目の合計]],
  [*攻撃の威力*], [#formula[基礎威力＋そこまでのダイスの目の合計]　残ったダイスの数だけ、①から攻撃する],
  [*ダメージ*], [#formula[攻撃の威力×ダメージの増減]　端数は切り捨て。追加のダメージは別に与える],
)

#quick-part([マッチの処理順], <r05-timing>, "第5章")
#quick-strip("timing", "左から順に、使用時、威力の比較、勝利時・敗北時、攻撃と的中時、強硬攻撃、マッチ終了時。", (150fr, 180fr, 220fr, 210fr, 130fr, 180fr),
  [使用コスト、効果の順。],
  [決着まで繰り返す。],
  [勝利FPの後に、勝利時、敗北時の順。],
  [1回ごとに、ダメージ、的中時の順。],
  [敗者の強硬ダイスで攻撃する。],
  [終了時の効果を処理する。])

#quick-part([広域・即時発動・宝石の加護], <r05-mass-individual>, "第5章")
#table(columns: (20%, 80%),
  [*広域スキル*], [戦闘開始時に使用コストを1回だけ支払う。不発でも返さない。],
  [*広域-合算*], [比較は1回だけで、負けた側はすべてのダイスを破壊される。],
  [*即時発動*], [キャラクターごとに1ラウンド1回まで。スロットを消費せず、確定時に処理する。],
  [*宝石の加護スキル*], [戦闘突入から戦闘終結までに1回まで。],
)
]

#pagebreak(weak: true)
== 用語索引 <r09-index>

// 索引は調べるときに引く場所なので、ルビを毎回振る（計画51）。
#ruby-push("always")

用語を五十音順で並べ、説明している節とページを示します。PDFでは、用語を押すとその節へ移動します。

#term-index(
  ("あ", (
    ([あがき], <r06-struggle>),
    ([一方攻撃], <r05-one-sided>),
    ([HP], <r04-resources>),
    ([FP], <r04-damage-fp>),
    ([MP], <r04-resources>),
  )),
  ("か", (
    ([解決フェーズ], <r05-sequence>),
    ([回避], <r05-evade>),
    ([加速], <r06-speed>),
    ([輝化スキル], <r07-radiance>),
    ([技能レベル], <r02-exploration-skills>),
    ([強硬攻撃・強硬スキル], <r05-hard>),
    ([凝魔], <r06-stacks>),
    ([亀裂], <r06-fissure>),
    ([亀裂崩壊], <r06-fissure-collapse>),
    ([荊棘], <r06-thorns>),
    ([荊棘重絡], <r06-entangle>),
    ([経験], <r07-budget>),
    ([牽制スキル], <r05-hard>),
    ([減速], <r06-speed>),
    ([広域-合算], <r05-mass-summation>),
    ([広域-個別], <r05-mass-individual>),
  )),
  ("さ", (
    ([再回避], <r05-wait>),
    ([再使用], <r05-reuse>),
    ([シナリオ経験], <r07-rewards>),
    ([出血], <r06-bleed>),
    ([出血遷延], <r06-bleed-maintenance>),
    ([出血氾濫], <r06-bleed-overflow>),
    ([出身], <r02-origin>),
    ([取得コスト], <r02-combat-skills>),
    ([召喚体], <r06-summon>),
    ([使用コスト], <r05-cost>),
    ([震盪], <r06-concussion>),
    ([スロット], <r04-round>),
    ([選択フェーズ], <r04-selection>),
    ([戦闘開始時], <r05-sequence>),
    ([戦闘終結], <r06-clear>),
    ([戦闘終了時], <r05-sequence>),
    ([戦闘突入], <r06-clear>),
    ([戦闘突入時], <r06-clear>),
    ([戦闘不能], <r07-hp-zero>),
    ([戦慄], <r06-fear>),
    ([戦慄殺到], <r06-fear-surge>),
    ([即時発動], <r05-instant>),
    ([速度値], <r04-speed>),
    ([速度スタイル], <r02-speed-style>),
    ([速度範囲], <r04-speed>),
  )),
  ("た", (
    ([探索判定], <r03-formula>),
    ([蓄力], <r06-stacks>),
    ([通過点], <r07-radiance>),
    ([同速], <r05-redirect>),
  )),
  ("な", (
    ([能力補正], <r05-correction>),
  )),
  ("は", (
    ([破裂], <r06-rupture>),
    ([バリア], <r05-defense>),
    ([引き寄せ], <r05-redirect>),
    ([秘密判定], <r03-secret>),
    ([封印], <r06-seal>),
    ([不発], <r05-cost>),
    ([付与スキル], <r06-granted>),
    ([防御], <r05-defense>),
    ([宝石の加護スキル], <r05-gem>),
  )),
  ("ま", (
    ([マッチ], <r05-match>),
    ([目標値], <r03-success>),
  )),
  ("ら", (
    ([ラウンド], <r04-round>),
  )),
)

#ruby-pop()
