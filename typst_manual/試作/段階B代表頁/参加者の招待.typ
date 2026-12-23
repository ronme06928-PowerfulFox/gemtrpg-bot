#import "../../操作ガイド/parts.typ": *
#import "部品.typ": ink, steps, step-row
// ボタンは人物ではないので、味方の青を使わない
#let button = button.with(color: ink)
#let chapter-header = publication-header.with("gm", guide: true)

== 参加者の招待

#block(sticky: true)[新しく作ったルームは非公開です。参加者を招く前に、参加コードと公開設定を用意します。]

#steps(
  start: [ルームの画面が開いていて、自分がルームのオーナーである],
  done: [「保存しました」と出て設定画面が閉じ、ルームの一覧にルームが表示される],
  step-row(1, [ルーム設定を開く], [ルーム上部の「⚙️」を押し、#term[「🏠 ルーム設定」]を選びます。], where: "header",
    stack(dir: ttb, spacing: 2mm, button([⚙️]), text(size: 8pt, fill: muted)[↓], button([🏠 ルーム設定]))),
  step-row(2, [参加コードを決める], [参加コードの#term[「設定 / 再発行」]を押し、*4〜32文字*のコードを入力して#term[「設定」]を押します。空欄なら自動で作られます。], where: "window",
    stack(dir: ttb, spacing: 2mm, button([設定 / 再発行]), text(size: 8pt, fill: muted)[↓], button([設定], active: true))),
  step-row(3, [コードを控える], [表示されたコードを控え、#term[「OK」]を押します。コードの実値が表示されるのは、*このときだけです*。], where: "dialog",
    stack(dir: ttb, spacing: 2mm, field(28mm, align(center)[参加コード]), button([OK], active: true))),
  step-row(4, [公開する], [#term[「公開設定」]を「公開(listed)」にし、#term[「保存」]を押します。], where: "window",
    stack(dir: ttb, spacing: 2mm, field(28mm, align(center)[公開(listed)]), button([保存], active: true))),
)
#v(3mm)

控えたコードを、ルーム名と合わせて参加者へ伝えます。ルーム設定は、ルームの一覧の#term[「⚙️設定」]からも開けます。

公開設定・説明・参加コードはオーナー、またはアプリ管理者が扱います。オーナー以外のGMが変更できるルーム設定は、募集状態です。

#table(
  columns: (28%, 72%), stroke: 0.6pt + line-c,
  chapter-header([*公開設定*], [*新しく参加する人からの見え方*]),
  [非公開(hidden)], [一覧に表示されず、新規参加できません。],
  [公開(listed)], [一覧から参加できます。コードを設定していれば入力が必要です。],
  [締切(closed)], [一覧には表示されますが、新規参加できません。],
)

一度参加した人は、非公開・締切でも再入室できます。「募集状態」に「締切」と入力するだけでは、新規参加は止まりません。公開設定を変更してください。

コードを再発行すると前のコードは使えなくなります。#term[「失効」]はコードを削除する操作です。公開ルームで失効すると、*コードなしで参加できる状態*になります。新規参加を止めるときは、非公開か締切にします。
