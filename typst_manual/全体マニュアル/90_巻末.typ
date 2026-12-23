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
    block(width: 100%, above: 0mm, below: 3.2mm, if found.len() == 1 { link(target, line) } else { line })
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
== 1ラウンドと判定の早見 <r09-quick>

以下は本文の要約です。詳しい条件は、各項目に示した章と節を確認してください。

#compact[
#table(columns: (19%, 81%), stroke: 0.6pt + rgb("dce3e8"),
  chapter-header([*項目*], [*確認すること／詳しい章・節*]),
  [探索判定], [#formula[判定値＝GM指定の個数の6面ダイスの合計＋探索技能のレベル]。 \ #section-ref(<r03-dice>, [第3章「技能とダイスの個数」], prefix: "第3章")#section-ref(<r03-formula>, [「判定値の求め方」], prefix: "")],
  [成功], [判定値が目標値以上なら成功。 \ #section-ref(<r03-success>, [第3章「成功と失敗」], prefix: "第3章")],
  [1ラウンド], [開始（速度値）→選択→解決→終了。 \ #section-ref(<r04-round>, [第4章「ラウンドの流れ」], prefix: "第4章")],
  [速度値], [各スロットで敏捷が決める範囲から1つ振る。加速・減速とステージ効果を反映（下限1）。 \ #section-ref(<r04-speed>, [第4章「速度値を決める」], prefix: "第4章")],
  [解決順], [速度値の高い順。ただし広域は単体より先に処理。 \ #section-ref(<r05-sequence>, [第5章「解決の順番」], prefix: "第5章")],
  [コスト・効果], [使用コスト→使用時の効果→威力を比べる→勝利時・敗北時→攻撃と的中時。 \ #section-ref(<r05-timing>, [第5章「コスト・効果・ダメージの順」], prefix: "第5章")],
  [能力補正], [①の面数に、物理は物理補正、魔法は魔法補正、防御は防御補正、回避は回避補正を足す。 \ #section-ref(<r05-correction>, [第5章「能力補正」], prefix: "第5章")],
  [マッチの進行], [残ったダイスをすべて振って比べ、低い側は右端の1個を破壊される。なくなった側の負け。 \ #section-ref(<r05-clash>, [第5章「マッチの進め方と攻撃」], prefix: "第5章")],
  [攻撃の回数], [残ったダイス1個につき1回攻撃。威力は#formula[基礎威力＋そこまでの目の合計]。 \ #section-ref(<r05-clash>, [第5章「マッチの進め方と攻撃」], prefix: "第5章")],
  [マッチ], [通常単体は相互指定で#term(target: <r05-match>)[マッチ]、一方向の指定で#term(target: <r05-one-sided>)[一方攻撃]。同陣営はマッチにしません。 \ #section-ref(<r05-match>, [第5章「マッチの成立」], prefix: "第5章")],
  [不発・コスト], [通常単体の実行前不発は未払いコストなし。広域は戦闘開始時に先払い。*先払い後に不発でも返しません。* \ #section-ref(<r05-cost>, [第5章「不発と使用コスト」], prefix: "第5章")],
  [即時発動], [1キャラクターにつき1ラウンド1回。確定時に処理。 \ #section-ref(<r05-instant>, [第5章「即時発動」], prefix: "第5章")],
  [宝石の加護], [宝石の加護スキルは1回の戦闘（戦闘突入から戦闘終結まで）で1回まで。 \ #section-ref(<r05-gem>, [第5章「宝石の加護スキル」], prefix: "第5章")],
)
]

組合せごとの結果と勝利FPは、#section-ref(<r05-fp>, [第5章「ダメージと勝利FPの表」], prefix: "第5章")を参照してください。

効果の早見表は、#section-ref(<r06-quick>, [第6章「効果の早見表」], prefix: "第6章")を参照してください。

]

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
