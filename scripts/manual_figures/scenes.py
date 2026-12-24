"""基本ルールブックの作例に載せる場面の絵を、アプリと同じ素材（背景・人物・宝石の色）から作る（計画76）。

使い方（リポジトリの一番上で）:
    python scripts/manual_figures/scenes.py              # 全部
    python scripts/manual_figures/scenes.py guard_win    # 名前を付けた絵だけ
出力: typst_manual/figures/<名前>.jpg。作例の数値を変えるときは SCENES を直して動かし直す。
"""
import math
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "typst_manual/figures"
CHARACTERS = ROOT / "static/images/characters"
GROUND = ROOT / "typst_manual/動画/common/assets/ruins-battle.png"
CAST = {"nagi": "男冒険者", "mate": "女冒険者", "wolf": "人狼型シュラーカー", "doll": "小人型シュラーカー"}
WIDTH, HALF = 830, 408  # 本文幅166mmを1mm=5pxで描き、2倍の細かさで撮る
CUTS = {"ally": ("#e6fcff", "#7fd6ff", "#2f8fe0", "#123f86"), "enemy": ("#fff0ea", "#ffb39d", "#d8503f", "#7c1c20"),
        "broken": ("#dfe3e8", "#a9b2bd", "#7a8593", "#3f4957")}
SIGNS = {"＜": "M31 9 9 23 31 37", "＞": "M9 9 31 23 9 37"}


def poly(points, fill, stroke="none", width=0):
    return f'<polygon points="{" ".join(f"{x},{y}" for x, y in points)}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"/>'


def crystal(side, value, size=92):
    """アプリの戦闘画面の試作と同じ面の取り方をした、威力の結晶。"""
    ice, light, hue, deep = CUTS[side]
    top, left, right, foot = (0, -56), (-48, 0), (48, 0), (0, 56)
    a, b, d, e = (-27, -15), (16, -28), (-15, 29), (29, 13)
    return (f'<svg class="crystal" width="{size}" height="{size * 1.16:.0f}" viewBox="-52 -60 104 120">'
            f'<defs><linearGradient id="{side}" x1="0" y1="0" x2=".3" y2="1"><stop stop-color="{light}"/><stop offset=".45" stop-color="{hue}"/><stop offset="1" stop-color="{deep}"/></linearGradient></defs>'
            + poly([top, right, foot, left], f"url(#{side})")
            + poly([top, b, a, left], ice + "a8") + poly([top, right, b], light + "77") + poly([left, a, d], light + "58")
            + poly([b, right, e], deep + "66") + poly([left, d, foot], deep + "80") + poly([d, e, foot], light + "77")
            + poly([right, foot, e], hue + "bb") + poly([a, b, e, d], hue + "88", "#ffffff66", 1)
            + poly([top, right, foot, left], "none", "#f0d28c", 2.6)
            + f'<text x="0" y="14" text-anchor="middle" font-size="42" fill="#fff" stroke="{deep}" stroke-width="5" paint-order="stroke">{value}</text></svg>')


def die(side, value, number="①", size=50):
    """出目。面数が6とは限らないため、点ではなく数字で示す。value が None なら、破壊されて割れた形にする。"""
    broken = value is None
    ice, light, hue, deep = CUTS["broken" if broken else side]
    ring = [(0, -50), (44, -25), (44, 25), (0, 50), (-44, 25), (-44, -25)]
    core = [(0, -34), (30, 18), (-30, 18)]
    faces = "".join(poly([ring[i], ring[(i + 1) % 6], core[((i + 1) // 2) % 3]], c)
                    for i, c in enumerate([hue, deep, deep, deep, hue, light]))
    faces += poly([ring[1], core[0], core[1]], hue) + poly([ring[3], core[1], core[2]], deep) + poly([ring[5], core[0], core[2]], light)
    body = f'<g>{faces}{poly(core, hue, "#ffffff77", 1.2)}{poly(ring, "none", "#c5ccd4" if broken else "#f0d28c", 3)}</g>'
    if broken:
        crack = "-6,-60 6,-22 -9,-4 8,20 -4,60"
        body = (f'<defs><clipPath id="l"><polygon points="-70,-60 {crack} -70,60"/></clipPath><clipPath id="r"><polygon points="70,-60 {crack} 70,60"/></clipPath></defs>'
                f'<g transform="translate(-6,3) rotate(-7)"><g clip-path="url(#l)">{body}</g></g><g transform="translate(7,-1) rotate(8)"><g clip-path="url(#r)">{body}</g></g>')
    else:
        font = 40 if len(str(value)) < 3 else 27
        body += f'<text x="0" y="{font * .35:.0f}" text-anchor="middle" font-size="{font}" fill="#fff" stroke="{deep}" stroke-width="6" paint-order="stroke">{value}</text>'
    return f'<span class="die"><small>{number}</small><svg width="{size}" height="{size * 1.1:.0f}" viewBox="-54 -56 108 112">{body}</svg></span>'


def formula(side, base, *values):
    """基礎威力と、①からの出目。破壊されたダイスは None。"""
    dice = "".join(("" if v is None or (base == "" and not i) else "<i>＋</i>") + die(side, v, "①②③"[i]) for i, v in enumerate(values))
    return f'<div class="formula">{f"<b>{base}</b>" if base != "" else ""}{dice}</div>'


def who(name, x, height, bottom, style=""):
    return f'<img class="who" src="{(CHARACTERS / (CAST[name] + ".png")).as_uri()}" style="left:{x}px;height:{height}px;bottom:{bottom}px;{style}">'


def plate(text, x, bottom, note=None):
    note = f"<em>{note}</em>" if note else ""
    return f'<div class="name" style="left:{x}px;bottom:{bottom}px">{text}{note}</div>'


def arrow(start, end, side, lift=0):
    """宣言の対象を示す矢印。lift は山なりの高さ。"""
    (x1, y1), (x2, y2) = start, end
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2 - lift * 2
    angle = math.atan2(y2 - cy, x2 - cx)
    bx, by = x2 - 17 * math.cos(angle), y2 - 17 * math.sin(angle)
    head = [(x2, y2)] + [(x2 - 24 * math.cos(angle + s), y2 - 24 * math.sin(angle + s)) for s in (.5, -.5)]
    _, light, hue, deep = CUTS[side]
    path = f"M{x1} {y1}Q{cx} {cy} {bx} {by}"
    return (f'<path d="{path}" stroke="#fff" stroke-width="13"/>' + poly(head, "#fff", "#fff", 8)
            + f'<path d="{path}" stroke="{hue}" stroke-width="7"/>' + poly(head, hue, hue, 2)
            + f'<path d="{path}" stroke="{light}" stroke-width="2"/>')


def scene(inner, foot="", width=WIDTH, height=262, label="", kind=""):
    label = f"<h2>{label}</h2>" if label else ""
    foot = f"<footer>{foot}</footer>" if foot else ""
    return f'<section class="scene {kind}" style="width:{width}px;height:{height}px">{inner}{label}{foot}</section>'


def lines(*arrows):
    return f'<svg class="lines" fill="none" stroke-linecap="round">{"".join(arrows)}</svg>'


def targets(label, cast, arrows, width=WIDTH, height=240):
    """誰が誰を対象にしているかの場面。cast は（人物, 名前, 中心のx, 名札の注記）。"""
    size = 150 if width == WIDTH else 128
    inner = "".join(who(p, x, size, 34, "transform:translateX(-50%);") for p, _, x, _ in cast) + lines(*arrows)
    inner += "".join(plate(n, x, 10, s) for _, n, x, s in cast)
    return scene(inner, width=width, height=height, label=label, kind="far")


def powers(left, sign, right, size=92):
    mark = SIGNS[sign]
    return (f'<div class="powers">{crystal("ally", left, size)}<svg width="40" height="46" viewBox="0 0 40 46"><path d="{mark}" fill="none" stroke="#12233f" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{mark}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>{crystal("enemy", right, size)}</div>')


def duel(label, left, sign, right, result, ally="nagi", extra=""):
    """マッチの1回の比較。left・right は（威力, 基礎威力, 出目…）。"""
    name = {"nagi": "ナギ", "mate": "味方"}[ally]
    inner = (who(ally, 170, 190, 60, "transform:translateX(-50%);") + who("wolf", 668, 190, 60, "transform:translateX(-50%);")
             + extra + powers(left[0], sign, right[0]) + plate(name, 60, 74) + plate("敵", 780, 74))
    foot = formula("ally", *left[1:]) + f"<p>{result}</p>" + formula("enemy", *right[1:])
    return scene(inner, foot, label=label)


SHIELD = '''<svg class="shield" viewBox="-60 -70 120 140"><polygon points="0,-66 56,-33 56,33 0,66 -56,33 -56,-33" fill="#6fd0ff3c" stroke="#dff7ff" stroke-width="4"/>
  <polygon points="0,-52 44,-26 44,26 0,52 -44,26 -44,-26" fill="none" stroke="#8fdcff" stroke-width="2"/></svg>'''


def slash(side, x, width=190, flip=False):
    _, light, hue, _ = CUTS[side]
    turn = "transform:scaleX(-1);" if flip else ""
    return f'''<svg class="slash" viewBox="0 0 200 200" style="left:{x}px;width:{width}px;{turn}"><defs><linearGradient id="cut-{side}" x1="0" y1="1" x2="1" y2="0"><stop stop-color="{hue}" stop-opacity="0"/><stop offset=".6" stop-color="{light}"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
      <path d="M8 182 Q118 146 188 14 Q182 140 8 182Z" fill="url(#cut-{side})"/></svg>'''


def hit(label, power, foot, attacker="ally", width=WIDTH):
    """攻撃1回が的中した場面。敵の攻撃なら attacker="enemy"。"""
    wide = width == WIDTH
    left, right, size = (190, 640, 190) if wide else (92, 312, 156)
    center = "transform:translateX(-50%);"
    cut = slash("ally", right - 95) if attacker == "ally" else slash("enemy", left - 95, flip=True)
    inner = who("nagi", left, size, 60, center) + who("wolf", right, size, 60, center) + cut
    inner += f'<div class="powers">{crystal(attacker, power, 92 if wide else 76)}</div>'
    if wide:
        inner += plate("ナギ", 60, 74) + plate("敵", 780, 74)
    return scene(inner, foot, width=width, label=label, kind="hit")


def halves(*scenes):
    return f'<div class="two">{"".join(scenes)}</div>'


def compare(label, left, sign, right, result, enemy, name):
    """半分の幅で、威力の比較だけを見せる場面。"""
    center = "transform:translateX(-50%);"
    inner = who("nagi", 66, 126, 70, center) + who(enemy, 344, 126, 70, center) + powers(left, sign, right, 60) + plate("ナギ", 66, 52) + plate(name, 344, 52)
    return scene(inner, f"<p>{result}</p>", width=HALF, label=label, kind="only")


ICONS = {"出血": "bleed", "破裂": "rupture", "亀裂": "fissure", "戦慄": "fear", "荊棘": "thorns", "凝魔": "gyoma"}
BADGES = {"HP": "#c0392b", "MP": "#2a6fb0", "FP": "#b7791f"}


def icon(name):
    return f'<img class="icon" src="{(ROOT / "static/images" / (ICONS[name] + ".png")).as_uri()}">'


def state(label, person, name, *rows, columns=0, height=208):
    """人物と、その時点の数値の一覧。rows は（項目, 値, 変化の注記）。注記がある値は金色にする。
    columns を付けると本文幅いっぱいにし、一覧をその数の列に分ける。"""
    lines = ""
    for key, value, *note in rows:
        head = f'<b class="badge" style="background:{BADGES[key]}">{key}</b>' if key in BADGES else (icon(key) if key in ICONS else "") + key
        lines += f'<li><span>{head}</span><strong class="{"new" if note else ""}">{value}</strong>{f"<small>{note[0]}</small>" if note else ""}</li>'
    size = 128 if label else 148  # 左上の題札と頭が重ならない高さ
    inner = who(person, 88, size, 34, "transform:translateX(-50%);") + plate(name, 88, 10) + f'<ul class="{"" if label else "tall"}" style="--columns:{columns or 1}">{lines}</ul>'
    return scene(inner, width=WIDTH if columns else HALF, height=height, label=label, kind="far state" + (" sheet" if columns else "") + (" text" if columns == 1 else ""))


def change(before, after):
    """処理の前後。間に矢印を置く。"""
    return f'<div class="two change">{before}{after}<svg viewBox="0 0 40 46"><path d="{SIGNS["＞"]}" fill="none" stroke="#12233f" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><path d="{SIGNS["＞"]}" fill="none" stroke="#ffe3a4" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>'


def words(*parts):
    """式の帯の中身。数は太字、文字列はそのまま並べる。"""
    return '<div class="formula">' + "".join(p if p.startswith("<") else f"<small>{p}</small>" for p in parts) + "</div>"


def band(left, middle, right):
    return scene(f"{left}<p>{middle}</p>{right}", height=84, kind="band")


def sequence(*steps):
    """処理の順番を、左から右へ並べた帯。"""
    return f'<div class="sequence">{"".join(f"<span>{s}</span>" for s in steps)}</div>'


NAGI, WOLF, MATE = ("nagi", "ナギ"), ("wolf", "敵"), ("mate", "味方")
COPY = scene(who("nagi", 190, 150, 34, "transform:translateX(-50%);") + who("nagi", 640, 150, 34, "transform:translateX(-50%);")
             + lines(arrow((262, 84), (568, 84), "ally", 8), arrow((568, 158), (262, 158), "ally", -8))
             + plate("持ちキャラ", 190, 10) + plate("ルームのキャラクター", 640, 10)
             + '<p class="note" style="top:26px">ルームに追加（コピー）</p><p class="note" style="top:180px">成果を反映（報酬だけ）</p>', height=240, kind="far")
SCENES = {
    # 第0章
    "reading": sequence("ルールブック 第1・2章", "操作ガイド 共通編・PL編", "ルールブック 第3・4章"),
    # 第1章
    "talk_turn": sequence("GMが状況を示す", "PLが行動を宣言する", "GMが裁定する", "次の行動を考える"),
    "session": sequence("導入", "準備・情報収集", "道中", "戦闘", "エンディングと報酬"),
    "world": targets("", [("nagi", "冒険者", 120, None), ("mate", "冒険者", 290, None), ("doll", "シュラーカー", 540, None), ("wolf", "シュラーカー", 710, None)], []),
    # 第2章
    "profile": state("", *NAGI, ("人物像", "剣を使う旅人"), ("出身", "ラティウム"), ("探索でやりたいこと", "物音や足跡に気づく"), ("戦闘でやりたいこと", "攻撃と回避・防御"), columns=1),
    "abilities": state("", *NAGI, ("筋力", 16), ("生命力", 15), ("体格", 14), ("精神力", 12), ("敏捷", 13), ("直感", 7), ("経験", 6), columns=4),
    "skill_check": band(words("五感", "<b>3</b>", "<i>＋</i>", "出目", die("ally", 4, "")), "技能レベルと出目を合計", words("判定値", "<b>7</b>")),
    "costs": halves(state("作成時の取得予算", *NAGI, ("取得コスト上限", 6), ("4スキルの合計", 2), ("残り", 4)),
                    state("戦闘中の使用コスト", *NAGI, ("横振り", "FP1"), ("鉄壁の防御", "FP2"))),
    "complete": state("", *NAGI, ("最大HP", 129), ("最大MP", 12), ("物理補正", 3), ("魔法補正", 3), ("防御補正", 3), ("回避補正", 3), ("速度範囲", "4〜7"), ("取得コスト", "2／6"), columns=2),
    # 第3章
    "explore": sequence("状況を聞く", "行動を宣言する", "必要なら判定する", "結果を反映する"),
    "check_value": band(words("出目", die("ally", 3, ""), "<i>＋</i>", die("ally", 4, ""), "<i>＋</i>", "五感", "<b>3</b>"), "出目と技能レベルを合計", words("判定値", "<b>10</b>")),
    "check_result": halves(state("目標値10の判定", *NAGI, ("出目", "3＋4"), ("五感", 3), ("判定値", 10, "成功")),
                           state("別の出目の場合", *NAGI, ("出目", "1＋4"), ("五感", 3), ("判定値", 8, "失敗"))),
    # 第7章
    "reward": change(state("報酬を得る前", *NAGI, ("シナリオ経験", 0), ("通過点", 0)), state("報酬を得た後", *NAGI, ("シナリオ経験", 2, "＋2"), ("通過点", 2, "＋2"))),
    "budget": change(state("報酬を得る前", *NAGI, ("経験", 6), ("シナリオ経験", 0), ("上限", 6), ("取得済み", 2), ("残り", 4), height=240),
                     state("報酬を得た後", *NAGI, ("経験", 6), ("シナリオ経験", 2, "＋2"), ("上限", 8, "＋2"), ("取得済み", 2), ("残り", 6, "＋2"), height=240)),
    "learn": change(state("取得前", *NAGI, ("上限", 8), ("取得済み", 2), ("残り", 6)), state("取得後", *NAGI, ("上限", 8), ("取得済み", 5, "＋3"), ("残り", 3, "－3"))),
    "radiance": change(state("取得前", *NAGI, ("通常の残り", 3), ("通過点の残り", 2)), state("取得後", *NAGI, ("通常の残り", 3), ("通過点の残り", 1, "－1"))),
    "carry": change(state("戦闘終結前", *NAGI, ("HP", 35), ("MP", 4), ("FP", 3), ("バフ・デバフ", "あり")), state("戦闘終結後", *NAGI, ("HP", 35), ("MP", 4), ("FP", 3), ("バフ・デバフ", "初期"))),
    "hp_zero": change(targets("HPが0", [(*NAGI, 120, "HP0"), (*MATE, 280, None)], [], HALF, 208), targets("戦闘から離脱", [(*MATE, 280, None)], [], HALF, 208)),
    "record": sequence("報酬を確認する", "報酬を記録する", "スキルを取得する"),
    "copy": COPY,
    # 第4章
    "round": sequence("ラウンド開始", "選択フェーズ", "解決フェーズ", "ラウンド終了"),
    "start": halves(state("", *NAGI, ("HP", "110／129"), ("MP", "9／12"), ("FP", 1), ("速度範囲", "4〜7"), ("物理補正", 3)),
                    state("", *WOLF, ("HP", "30／30"), ("MP", "6／6"), ("FP", 0), ("速度範囲", "3〜6"), ("物理補正", 2))),
    "speed": halves(state("", *NAGI, ("速度範囲", "4〜7"), ("速度値", 6), ("FP", 2, "＋1")),
                    state("", *WOLF, ("速度範囲", "3〜6"), ("速度値", 4), ("FP", 0))),
    "declare": targets("宣言", [(*NAGI, 190, "速度値6"), (*WOLF, 640, "速度値4")],
                       [arrow((250, 96), (580, 96), "ally", 14), arrow((578, 142), (252, 142), "enemy", -8)]),
    "power": duel("威力の比較", (9, 4, 5), "＞", (6, 4, 2), "敵の①を破壊"),
    "result": halves(state("", *NAGI, ("HP", 110), ("MP", 9), ("FP", 3, "＋1")), state("", *WOLF, ("HP", 21, "－9"), ("MP", 6), ("FP", 0))),
    "round_end": halves(state("", *NAGI, ("HP", 110), ("MP", 9), ("FP", 5, "＋2")), state("", *WOLF, ("HP", 21), ("MP", 6), ("FP", 2, "＋2"))),
    # 第5章
    "target": halves(
        targets("マッチ", [(*NAGI, 88, None), (*WOLF, 320, None)],
                [arrow((140, 92), (268, 92), "ally", 14), arrow((268, 138), (140, 138), "enemy", -10)], HALF),
        targets("一方攻撃", [(*MATE, 66, None), (*NAGI, 176, None), (*WOLF, 340, None)],
                [arrow((222, 128), (294, 128), "ally", 8), arrow((318, 78), (78, 78), "enemy", 24)], HALF)),
    "redirect": halves(
        targets("引き寄せ前", [(*MATE, 66, None), (*NAGI, 180, "速度値7"), (*WOLF, 336, "速度値4")],
                [arrow((224, 128), (292, 128), "ally", 8), arrow((314, 78), (78, 78), "enemy", 24)], HALF),
        targets("引き寄せ後", [(*MATE, 66, None), (*NAGI, 180, "速度値7"), (*WOLF, 336, "速度値4")],
                [arrow((224, 112), (292, 112), "ally", 10), arrow((292, 146), (224, 146), "enemy", -8)], HALF)),
    "phase": sequence("戦闘開始時", "広域スキル", "単体スキル", "戦闘終了時", "ラウンド終了時"),
    "timing": sequence("使用時", "威力の比較", "勝利時・敗北時", "攻撃と的中時", "強硬攻撃", "マッチ終了時"),
    "correction": band(formula("ally", 4, "1d4", "1d5"), "物理補正3を①に加算", formula("ally", 4, "1d7", "1d5")),
    "match_1": duel("1回目", (7, 4, 2, 1), "＜", (11, 6, 5), "ナギの②を破壊"),
    "match_2": duel("2回目", (10, 4, 6, None), "＞", (8, 6, 2), "敵の①を破壊"),
    "oneside": halves(hit("①の攻撃", 7, formula("ally", 4, 3) + "<p>7ダメージ</p>", width=HALF),
                      hit("②の攻撃", 11, formula("ally", 4, 3, 4) + "<p>11ダメージ</p>", width=HALF)),
    "turn_target": targets("宣言", [(*NAGI, 130, "速度値3"), (*MATE, 370, "速度値7"), (*WOLF, 680, "速度値4")],
                           [arrow((150, 70), (652, 68), "ally", 26), arrow((432, 116), (618, 116), "ally", 8), arrow((616, 152), (432, 152), "enemy", -6)]),
    "turn_match": duel("速度値7", (8, 4, 4), "＞", (6, 4, 2), "敵に8ダメージ", ally="mate"),
    "turn_oneside": hit("速度値3", 9, formula("ally", 4, 5) + "<p>敵に9ダメージ</p>"),
    "guard_win": duel("防御成功", (13, 8, 5), "＞", (12, 4, 8), "バリア13を獲得", extra=SHIELD),
    "guard_lose": duel("防御敗北", (10, 8, 2), "＜", (12, 4, 8), "バリア10で受け、2ダメージ", extra=SHIELD),
    "evade_win": duel("回避成功", (13, 4, 9), "＞", (12, 4, 8), "ダメージなし",
                      extra=who("nagi", 232, 190, 60, "transform:translateX(-50%);opacity:.4;")),
    "evade_lose": duel("回避敗北", (7, 4, 3), "＜", (12, 4, 8), "ナギに12ダメージ"),
    "evade_again": halves(compare("敵Aの攻撃", 13, "＞", 12, "回避成功。①が残る", "wolf", "敵A"),
                          compare("敵Bの攻撃", 10, "＞", 9, "残った①で再回避", "doll", "敵B")),
    "hard": hit("強硬攻撃", 2, formula("enemy", 2, 0) + "<p>ナギに2ダメージ</p>", attacker="enemy"),
    "damage": hit("攻撃が的中", 9, f'<div class="formula"><small>通常ダメージ</small><b>9</b><i>＋</i><small>亀裂</small>{icon("亀裂")}<b>2</b></div><p>合わせて11ダメージ</p>'),
    "mass_individual": targets("広域-個別", [(*NAGI, 150, None), ("wolf", "敵A", 470, "マッチ"), ("doll", "敵B", 700, "一方攻撃")],
                               [arrow((205, 86), (668, 72), "ally", 30), arrow((210, 122), (418, 122), "ally", 10), arrow((416, 160), (208, 160), "enemy", -8)]),
    "mass_sum": halves(compare("敵Aとの比較", 12, "＞", 8, "ダイス2個で2回攻撃", "wolf", "敵A"),
                       compare("敵Bとの比較", 9, "＜", 11, "攻撃なし。敵Bの勝利", "doll", "敵B")),
    # 第6章
    "add": change(state("付与前", *NAGI, ("出血", 2)), state("付与後", *NAGI, ("出血", 5, "＋3"))),
    "bleed": change(state("処理の前", *NAGI, ("HP", 40), ("出血", 5)), state("処理の後", *NAGI, ("HP", 35, "－5"), ("出血", 2, "半減"))),
    "bleed_keep": change(state("処理の前", *NAGI, ("HP", 40), ("出血", 5), ("出血遷延", "1回")),
                         state("処理の後", *NAGI, ("HP", 35, "－5"), ("出血", 5), ("出血遷延", "0回", "－1"))),
    "bleed_overflow": change(state("発動前", *WOLF, ("出血", 7)), state("発動後", *WOLF, ("ダメージ", 7, "出血"), ("出血", 3, "半減"))),
    "rupture": change(state("破裂爆発の前", *WOLF, ("破裂", 6)), state("破裂爆発の後", *WOLF, ("ダメージ", 6, "破裂"), ("破裂", 0, "全消費"))),
    "fissure": halves(hit("①の攻撃", 7, words("<b>7</b>", "<i>＋</i>", "亀裂", icon("亀裂"), "<b>2</b>") + "<p>9ダメージ</p>", width=HALF),
                      hit("②の攻撃", 11, words("<b>11</b>", "<i>＋</i>", "亀裂", icon("亀裂"), "<b>2</b>") + "<p>13ダメージ</p>", width=HALF)),
    "fissure_term": change(state("ラウンド終了前", *WOLF, ("亀裂", 5)), state("ラウンド終了後", *WOLF, ("亀裂", 2, "－3"))),
    "fissure_collapse": change(state("発動前", *WOLF, ("亀裂", 4)), state("発動後", *WOLF, ("ダメージ", 8, "4×2"), ("亀裂", 0, "全消費"))),
    "fear": band(formula("ally", "", "1d4", "1d4", "1d4"), "戦慄5を消費", formula("ally", "", "1d3", "1d2", "1d2")),
    "fear_surge": change(state("発動前", *WOLF, ("MP", 7), ("戦慄", 4)), state("発動後", *WOLF, ("MP", 3, "－4"), ("戦慄", 0, "全消費"))),
    "thorns": change(state("使用前", *NAGI, ("HP", 30), ("荊棘", 4)), state("比較の後", *NAGI, ("HP", 26, "－4"), ("荊棘", 0, "消滅"))),
    "entangle": change(state("比較の後", *NAGI, ("HP", 26, "－4"), ("荊棘", 4), ("荊棘重絡", 0, "－1")),
                       state("攻撃の後", *NAGI, ("HP", 22, "－4"), ("荊棘", 0, "消滅"), ("荊棘重絡", 0))),
    "concussion": band(words("付与", icon("破裂"), "<b>3</b>", "<i>＋</i>", "震盪", "<b>2</b>"), "震盪の値を加算", words("破裂の増加量", icon("破裂"), "<b>5</b>")),
    "stacks": change(state("消費前", *NAGI, ("凝魔", 23), ("魔法補正", "＋2")), state("消費後", *NAGI, ("凝魔", 18, "－5"), ("魔法補正", "＋1", "－1"))),
    "accel": band(words("加速", "<b>3</b>", "<i>－</i>", "減速", "<b>1</b>"), "出目に適用", words("速度値の補正", "<b>＋2</b>")),
    "multiply": band(words("<b>10</b>", "<i>×</i>", "<b>1.5</b>", "<i>×</i>", "<b>0.5</b>", "<i>＝</i>", "<b>7.5</b>"), "端数を切り捨て", words("ダメージ", "<b>7</b>")),
    "summon": halves(targets("ラウンド2", [(*NAGI, 110, None), ("doll", "召喚体", 290, "待機")], [], HALF, 208),
                     targets("ラウンド3", [(*NAGI, 110, None), ("doll", "召喚体", 290, "行動できる")], [], HALF, 208)),
    "granted": band(words("付与スキル", "<b>残り2回</b>"), "1回使用", words("付与スキル", "<b>残り1回</b>")),
    "struggle": band(words("物理補正3", "魔法補正5", "生命力15"), "高い方と、15÷4の面数", formula("ally", 5, 2) + words("威力", "<b>7</b>")),
    "clear": change(state("戦闘終結前", *NAGI, ("HP", 35), ("MP", 4), ("FP", 3), ("出血", 2)), state("戦闘終結後", *NAGI, ("HP", 35), ("MP", 4), ("FP", 3), ("出血", 0, "解除"))),
}
STYLE = f'''
@font-face {{ font-family: Serif; src: url("{(ROOT / "typst_manual/_local/fonts/NotoSerifJP-VF.ttf").as_uri()}"); font-weight: 200 900 }}
* {{ box-sizing: border-box; margin: 0 }}
body {{ width: {WIDTH}px; font-family: Serif; font-weight: 700; color: #fff; background: #fff }}
.scene {{ position: relative; overflow: hidden; border: 2px solid #b48b4c; outline: 1px solid #f0d9a4; outline-offset: -6px;
  background: linear-gradient(#1a2c4a26, #1a2c4a00 45%, #0b182d55 72%), url("{GROUND.as_uri()}") 50% 46%/108% }}
.far, .hit, .only {{ background-size: auto, cover }}
.two {{ display: grid; grid-template-columns: 1fr 1fr; gap: 14px }}
.who {{ position: absolute; filter: drop-shadow(0 5px 4px #0b182d99) }}
.lines {{ position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 2px 3px #0b182daa) }}
h2 {{ position: absolute; left: 0; top: 16px; padding: 3px 26px 5px 20px; font-size: 19px; letter-spacing: .06em; background: linear-gradient(90deg, #12233f, #1d3a66);
  clip-path: polygon(0 0, 100% 0, calc(100% - 13px) 50%, 100% 100%, 0 100%) }}
.far h2 {{ top: 12px; font-size: 17px }}
.powers {{ position: absolute; inset: 34px 0 auto; display: flex; justify-content: center; align-items: center; gap: 14px }}
.only .powers {{ inset: 78px 0 auto; gap: 4px }}
.crystal {{ filter: drop-shadow(0 3px 5px #0b182daa) }}
.name {{ position: absolute; transform: translateX(-50%); white-space: nowrap; padding: 1px 14px 3px; font-size: 14px; background: #0d1b31e0; border: 1px solid #b48b4c }}
.name em {{ font-style: normal; color: #ffe3a4; margin-left: 9px }}
footer {{ position: absolute; inset: auto 0 0; height: 64px; padding: 0 28px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
  background: linear-gradient(#14243f, #0b1729); border-top: 2px solid #b48b4c }}
p {{ font-size: 19px; color: #ffe3a4; letter-spacing: .04em }}
footer > .formula:last-child {{ justify-content: flex-end }}
.hit footer {{ grid-template-columns: 1fr auto; padding: 0 22px }}
.only footer {{ height: 46px; display: flex; justify-content: center }}
.band {{ background: linear-gradient(#14243f, #0b1729); padding: 0 34px; display: flex; justify-content: space-between; align-items: center }}
.band p {{ position: relative; padding: 0 0 13px }}
.band p::after {{ content: ""; position: absolute; left: -6px; right: -6px; bottom: 0; height: 12px; background: linear-gradient(90deg, #b48b4c22, #ffe3a4); clip-path: polygon(0 38%, calc(100% - 14px) 38%, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, calc(100% - 14px) 62%, 0 62%) }}
.state ul {{ position: absolute; left: 172px; right: 22px; top: 50px; bottom: 22px; padding: 0 16px; list-style: none; display: flex; flex-direction: column; justify-content: space-evenly; background: #0d1b31e6; border: 1px solid #b48b4c }}
.state li {{ display: grid; grid-template-columns: auto 1fr; align-items: center; font-size: 16px; line-height: 1.2 }}
.state ul.tall {{ top: 24px }}
.state ul:has(small) li {{ grid-template-columns: auto 1fr 54px }}
.state li span {{ display: flex; align-items: center; gap: 6px }}
.state li strong {{ font-size: 23px; text-align: right }} .state li .new {{ color: #ffe3a4 }}
.state li small {{ font-size: 14px; color: #ffe3a4; padding-left: 8px; white-space: nowrap }}
.state .icon {{ height: 28px }}
.sheet ul {{ display: grid; grid-template-columns: repeat(var(--columns), 1fr); column-gap: 34px; align-content: space-evenly }}
.text li {{ grid-template-columns: 180px 1fr }}
.text li strong {{ text-align: left; font-size: 20px }}
.badge {{ padding: 0 8px 2px; border-radius: 3px; font-size: 15px }}
.change {{ position: relative }} .change > svg {{ position: absolute; left: 50%; top: 50%; width: 34px; transform: translate(-50%, -50%) }}
.note {{ position: absolute; left: 415px; transform: translateX(-50%); padding: 2px 14px 4px; font-size: 16px; color: #ffe3a4; background: #0d1b31e6; border: 1px solid #b48b4c; white-space: nowrap }}
.sequence {{ display: flex; gap: 4px }}
.sequence span {{ flex: auto; height: 46px; padding: 0 16px 3px; display: flex; align-items: center; justify-content: center; font-size: 17px; white-space: nowrap;
  background: linear-gradient(#1d3a66, #0f1f3a); border-block: 2px solid #b48b4c; clip-path: polygon(0 0, calc(100% - 15px) 0, 100% 50%, calc(100% - 15px) 100%, 0 100%, 15px 50%); margin-right: -12px }}
.sequence span:last-child {{ margin-right: 0 }}
.formula {{ display: flex; align-items: center; gap: 5px; font-size: 27px }} .formula b {{ min-width: 24px; text-align: center }} .formula i {{ font-style: normal; font-size: 19px }}
.formula > small {{ font-size: 17px; color: #d3dbe6 }}
.icon {{ height: 32px; padding: 4px; border-radius: 50%; background: #e4ecf8 }}
.die {{ display: flex; align-items: center }} .die small {{ font-size: 15px; color: #d3dbe6; margin-right: 1px }}
.slash {{ position: absolute; top: 22px; filter: drop-shadow(0 0 7px #35a8ff) }}
.shield {{ position: absolute; left: 84px; top: 6px; height: 198px; filter: drop-shadow(0 0 8px #49b6ff) }}
'''


def main():
    names = sys.argv[1:] or list(SCENES)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": WIDTH, "height": 300}, device_scale_factor=2)
        html = OUT / "_scene.html"
        for name in names:
            html.write_text(f"<!doctype html><meta charset=utf-8><style>{STYLE}</style><main>{SCENES[name]}</main>", encoding="utf-8")
            page.goto(html.as_uri())
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(150)
            image = Image.open(BytesIO(page.locator("main").screenshot())).convert("RGB")
            image.save(OUT / f"{name}.jpg", quality=80, optimize=True)
            print(name, image.size)
        html.unlink()
        browser.close()


if __name__ == "__main__":
    main()
