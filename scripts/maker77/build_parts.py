"""sources/ の原画（緑の背景）から、重ねて使う部品を static/portrait_maker/parts/ に作る。

原画はどれも共用の素体に描き足した 864×1152 の絵。素体との差で、描き足した分だけを切り出す。
色を替える層は明るさだけの灰色にする。0 が線、150 が地の色、255 が光沢（figure.js の tint が色を当てる）。
"""
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

from page import FOLDER

SOURCE = Path(__file__).with_name("sources")
SCENE = FOLDER.parent / "images/backgrounds/暗い遺跡洞窟.webp"
# 髪の名前と、描いてもらった素体。
HAIRS = {"short-bob": "male", "long": "female", "ponytail": "female", "twintails": "female", "short": "male", "medium": "male"}
# 背中へ下ろす髪で、胸の前に垂れる毛束の範囲。ここと顔の横（335行より上）のほかは体の奥に置く。
FRONT = {"long": [
    [(312, 335), (317, 350), (321, 365), (328, 385), (337, 410), (344, 435), (351, 455), (355, 475), (356, 495), (348, 523),
     (362, 523), (374, 516), (380, 500), (383, 480), (381, 460), (376, 440), (369, 420), (363, 400), (357, 375), (351, 355), (347, 335)],
    [(516, 335), (513, 355), (508, 375), (502, 395), (496, 415), (490, 435), (486, 455), (483, 475), (485, 497), (491, 516),
     (517, 523), (511, 495), (512, 475), (517, 455), (523, 435), (529, 415), (535, 395), (542, 375), (548, 355), (552, 335)]]}
# 表情と、眉と目を分ける高さ（線の塊の中心で比べる）。
FACES = {"calm": 271, "stern": 271, "smile": 270, "surprise": 256, "worry": 266, "anger": 271, "smirk": 276}
# 眉と目の線がつながった絵の、眉の下端。顔の中心からの距離と高さ。
BROW_EDGE = {"anger": [(12, 292), (22, 289), (27, 288), (31, 286), (41, 280), (51, 273), (61, 267), (71, 261), (91, 259)]}
# 塗り替える布の、元の色と見分け方。s=1 ははっきりした色だけ、s=-1 は線に混ざった淡い色まで。
OUTFITS = {
    "mage": ((96, 64, 106), lambda r, g, b, s: (b > g + 8 + 6 * s) & (r > g + 6 + 2 * s)),
    "leather": ((66, 88, 69), lambda r, g, b, s: (g > r + 5 + 8 * s) & (g > b + 3 + 6 * s)),
    "priest": ((39, 107, 215), lambda r, g, b, s: (b > g + 25 + 15 * s) & (b > r + 35 + 15 * s)),
    "armor": ((129, 50, 56), lambda r, g, b, s: (r > g + 25 + 15 * s) & ((b > g - 4 + 4 * s) | (r > g * 2.2) & (r > 80))),
    "scout": ((49, 60, 84), lambda r, g, b, s: (b > g + 10 + 6 * s) & (b > r + 14 + 8 * s)),
    "travel": ((59, 74, 104), lambda r, g, b, s: (b > g + 10 + 6 * s) & (b > r + 14 + 8 * s)),
}
# 獣耳と、髪に埋もれないように広げる倍率・外へ・上へずらす画素数。
EARS = {"fox": None, "cat": (1.25, 5, 3), "dog": None, "rabbit": None}
# 尾と、体や腕に隠れて描かれていない所の上端・下端の線（左の体の奥から、右の見えている尾まで）。
# 先頭の数は、青÷赤がこれ以上なら塗り替えない淡い毛とする境目。
TAILS = {
    "fox": (.47, [(485, 650), (523, 633), (540, 622), (562, 600), (586, 577)], [(485, 690), (533, 709), (557, 726), (585, 722), (612, 725)]),
    "cat": (.6, [(485, 666), (529, 665), (553, 658), (575, 645), (595, 616)], [(485, 690), (529, 688), (558, 681), (580, 670), (600, 650)]),
    "dog": (.6, [(485, 632), (523, 636), (547, 641), (575, 638), (597, 630)], [(485, 690), (532, 705), (552, 719), (563, 718), (590, 720), (609, 722)]),
}
# 持ち物。人物の横（x 210 より左）に描いてある。
ITEMS = ("sword", "staff", "spear", "bow", "shield", "book")
# 握った手と、柄の奥に見える手のひらの色。素手・籠手・指なし手袋・旅装の手袋。
HANDS = {"bare": (214, 160, 130), "armor": (52, 50, 58), "scout": (80, 50, 35), "travel": (91, 57, 40)}
# 原画での手の範囲。上の腕は使わない。
HAND = [(250, 910), (250, 640), (280, 603), (308, 570), (338, 543), (366, 527), (480, 558), (515, 546), (540, 531), (575, 534), (612, 565), (612, 910)]
CARD = (840, 1200)
LINE = np.array([33., 25., 18.])
ALL = np.ones((3, 3))


def load(name):
    return np.asarray(Image.open(SOURCE / f"{name}.png").convert("RGB")).astype(float)


def light(rgb):
    return rgb @ np.array([.3, .59, .11])


def key(a):
    """緑の背景を抜き、縁に混ざった緑を引く。"""
    green = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    back = np.median(a[:40].reshape(-1, 3), 0)
    alpha = np.clip(1.1 - green / np.median(green[:40]) * 1.15, 0, 1)
    alpha[alpha > .75] = 1
    # 人物の外周は暗い線なので、明るいままの混ざりは緑の背景のにじみとして消す。
    rim = alpha < 1
    alpha = np.where(rim, np.minimum(alpha, np.clip(1 - a[..., 1] / back[1], 0, 1)), alpha)
    rgb = (a - back * (1 - alpha[..., None])) / np.maximum(alpha[..., None], .05)
    edge = ndimage.binary_dilation(alpha < 1, iterations=4)
    rgb[..., 1] = np.where(edge, np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2])), rgb[..., 1])
    rgb = np.where(rim[..., None], np.minimum(rgb, 60), rgb)
    return np.clip(rgb, 0, 255), alpha


def save(name, rgb, alpha):
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[..., None], 3, 2)
    # ごく薄い背景の消し残しは、背景なしで置くと汚れに見える。
    alpha = np.where(alpha < .03, 0, alpha)
    pixels = np.dstack([rgb, np.clip(alpha, 0, 1) * 255])
    pixels[pixels[..., 3] < 1] = 0
    out = Image.fromarray(np.clip(pixels, 0, 255).round().astype("uint8"), "RGBA")
    # 色数の少ない小さな部品は、劣化なしの方が小さい。透明度はどちらでも劣化しない。
    files = [BytesIO(), BytesIO()]
    out.save(files[0], "WEBP", method=6, lossless=True)
    out.save(files[1], "WEBP", method=6, quality=90)
    (FOLDER / f"parts/{name}.webp").write_bytes(min((f.getvalue() for f in files), key=len))


def shade(rgb, dark, main, shine):
    return np.interp(light(rgb), [dark, main, max(shine, main + 12)], [0, 150, 255])


def still(name, a, base, rows):
    """描き直しで輪郭線が1画素ほど揺れるのは許し、それより太いずれを数える。"""
    moved = int(ndimage.binary_opening((np.abs(a - base).max(2)[rows] > 60), ALL).sum())
    if moved > 300:
        raise ValueError(f"{name}: 素体が動いている（{moved} 画素）")


def big(mask, size):
    names, count = ndimage.label(mask, ALL)
    sizes = ndimage.sum(mask, names, range(1, count + 1))
    return np.isin(names, [i + 1 for i, n in enumerate(sizes) if n > size])


def build_heads(base):
    """顎の線より上だけを残す。首は衣装の側にある。"""
    rgb, alpha = key(base)
    dark = light(base) < 90
    jaw = np.full(base.shape[1], 392)
    for x in range(385, 480):
        jaw[x] = 368 + np.where(dark[368:399, x])[0].min() + 5
    head = np.where(np.arange(len(base))[:, None] < jaw, alpha, 0)
    save("head", rgb, head)
    # 獣耳の絵の素体には人の耳がない。獣耳の下端（y 232）より下だけを使う。
    other, cover = key(load("ears-fox"))
    rgb[236:], head[236:] = other[236:], np.where(np.arange(236, len(base))[:, None] < jaw, cover[236:], 0)
    save("head-animal", rgb, head)


def build_hair(name, body):
    base = load(f"base-{body}")
    a = load(f"hair-{name}")
    still(name, a, base, slice(700, None))
    rgb, alpha = key(a)
    skin = np.median(base[200:240, 400:460].reshape(-1, 3), 0)
    hair = (np.abs(a - base).max(2) > 45) & (alpha > .05)
    hair[700:] = False
    hair = ndimage.binary_closing(hair, iterations=2)
    # 前髪の際に残る肌色（影の付いた肌も含む）は髪から外す。肌は茶色の髪より青みが残る。
    near = ndimage.binary_dilation(~hair & (np.abs(a - skin).max(2) < 30), iterations=14)
    hair &= ~(near & (a[..., 0] > 140) & (a[..., 2] > a[..., 0] * .6) & (a[..., 0] > a[..., 2] + 15))
    # 素体の耳や頬の線と重なって差が出ない暗い画素を、髪に戻す。
    gap = ndimage.binary_closing(hair, ALL, iterations=5) & (light(a) < 130) & (alpha == 1)
    gap[345:] = False
    hair |= gap
    # 素体の輪郭線のわずかなずれは、髪ではない。
    edge = ndimage.binary_dilation(key(base)[1] < 1, iterations=4) & ndimage.binary_dilation(light(base) < 70, iterations=2)
    edge[:400] = False
    hair &= ~edge | ndimage.binary_opening(hair, ALL, iterations=3)
    hair = big(hair, 400)
    # 肌や服に接する縁は、輪郭線との混ざり具合を求めて線だけを残す。
    rim = (light(base) > 100) & (key(base)[1] == 1) & ndimage.binary_dilation(~hair, iterations=3) & ndimage.binary_dilation(hair, iterations=2)
    mix = np.clip(((base - a) * (base - LINE)).sum(2) / np.maximum(((base - LINE) ** 2).sum(2), 1), 0, 1)
    rgb = np.where((rim & (mix < .97))[..., None], LINE, rgb)
    values = light(rgb)[hair & (alpha == 1)]
    gray = shade(rgb, np.percentile(values, 3), np.median(values), np.percentile(values, 99))
    cover = np.where(rim, mix, np.where(hair, alpha, 0))
    back = np.zeros(cover.shape)
    if name in FRONT:
        area = Image.new("L", (864, 1152))
        for lock in FRONT[name]:
            ImageDraw.Draw(area).polygon(lock, fill=1)
        front = np.asarray(area) > 0
        front[:335] = True
        back, cover = cover * ~front, cover * front
        # 体に隠れていた所を暗い髪で埋め、体つきや衣装が違っても隙間を出さない。
        fill = ndimage.binary_dilation(back > .5, ALL, iterations=14) & (key(base)[1] > .02) & ~(back > .9)
        fill[:335] = fill[640:] = False
        save(f"hair-{name}-back", np.where(fill, 70 * (1 - back) + gray * back, gray), np.where(fill, 1, back))
    save(f"hair-{name}", gray, cover)
    # 獣耳を付けると人の耳が消えるので、耳のあった所を影の濃さの髪でふさぐ。
    skull = key(load("ears-fox"))[1]
    rows, columns = np.indices(hair.shape)
    hole = (key(base)[1] > .5) & (skull < .5) & (rows > 236) & (rows < 380)
    hole = ndimage.binary_erosion(ndimage.binary_dilation(hole, ALL, iterations=6), ALL, iterations=6) & (np.abs(columns - 431.5) > 75) & (back < .5)
    inner = ndimage.binary_erosion(hole | (skull > .5) | (cover > .5), ALL, iterations=4)
    under = np.where(hole, np.where(inner, 95, 0), 0)
    total = cover + (1 - cover) * hole
    save(f"hair-{name}-animal", (gray * cover + under * (1 - cover) * hole) / np.maximum(total, .01), total)


def build_face(name, base):
    a = load(f"face-{name}")
    still(name, a, base, slice(400, None))
    skin = np.median(base[200:240, 400:460].reshape(-1, 3), 0)
    diff = np.abs(a - base).max(2)
    inside = ndimage.binary_erosion(np.abs(base - skin).max(2) < 40, iterations=3)
    # はっきりした画素の塊を芯にし、縁の淡い画素は一番近い芯に付ける。
    core, count = ndimage.label(big((diff > 110) & inside, 12), ALL)
    nearest = core[tuple(ndimage.distance_transform_edt(core == 0, return_distances=False, return_indices=True))]
    middle = ndimage.center_of_mass(core > 0, core, range(1, count + 1))
    alpha = np.clip((diff - 8) / 24, 0, 1) * ndimage.binary_dilation(core > 0, ALL, iterations=9) * inside
    alpha[323:340] = 0   # 鼻は使わない
    group = np.array([""] + ["brow" if y < FACES[name] else "eyes" if y < 325 else "mouth" for y, _ in middle])[nearest]
    if name in BROW_EDGE:
        rows, columns = np.indices(diff.shape)
        above = rows < np.interp(np.abs(columns - 431.5), *zip(*BROW_EDGE[name]))
        group = np.where(group == "mouth", group, np.where(above, "brow", "eyes"))
    if any((group[core > 0] == part).sum() < 20 for part in ("brow", "eyes", "mouth")):
        raise ValueError(f"{name}: 眉・目・口を見分けられない")
    # 眉と閉じた口は細い線なので、肌との混ざり具合を不透明度にする。
    thin = np.clip((light(skin) - light(a)) / (light(skin) - 110), 0, 1) * (alpha > 0)
    # 眉間の細いしわは、髪の色が付くと傷に見えるので除く。
    brow = thin * ndimage.binary_dilation(big((thin > .15) & (group == "brow"), 80), ALL) * (group == "brow")
    # 太い眉は、縁の線と中の色の差が小さい。中の色を髪の色にする。
    thick = light(a)[ndimage.binary_erosion(brow > .9, ALL, iterations=2)]
    main = np.median(thick) if len(thick) > 100 else 110
    save(f"brow-{name}", np.minimum(shade(a, 20, main, 200), 150), brow)
    if big((group == "mouth") & (diff > 110), 300).any():   # 開いた口は中の色も使う
        save(f"mouth-{name}", a, alpha * (group == "mouth"))
    else:
        save(f"mouth-{name}", np.minimum(a, [120, 75, 55]), thin * (group == "mouth"))
    iris = big((group == "eyes") & (a[..., 2] > a[..., 0] + 8) & (a[..., 1] > a[..., 0] + 2), 150)
    save(f"eyes-{name}", a, alpha * (group == "eyes"))
    if not iris.any():   # 閉じた目
        return
    values = light(a)[iris]
    save(f"iris-{name}", shade(a, np.percentile(values, 2), np.percentile(values, 55), np.percentile(values, 99)), iris * 1.)


def build_outfit(name, body):
    colour, is_cloth = OUTFITS[name]
    a = load(f"outfit-{name}-{body}")
    rgb, alpha = key(a)
    alpha[:380] = 0
    # 剣士の見本は後ろ髪が襟の外に垂れているので、襟の幅だけを残す。
    if name == "leather" and body == "male":
        alpha[380:395, :383] = alpha[380:395, 482:] = 0
    # 顎の下に重なる頭の絵は、共用の頭で隠れる。
    dye = is_cloth(*(ndimage.uniform_filter(rgb[..., i], 3) for i in range(3)), 0) & (alpha > 0)
    # 刺繍に囲まれた細い布は、ならすと消えるので、色のはっきりした画素を元の絵から拾う。
    clear = is_cloth(*(rgb[..., i] for i in range(3)), 1) & (alpha > 0)
    dye[:384] = clear[:384] = False
    dye = big(dye, 90) | big(clear, 5)
    values = light(rgb)[dye & (alpha == 1)]
    # 金の縁と布が直に混ざった画素は、金と布の割合に分け、体の側は金だけにする。
    gold = (rgb[..., 0] > rgb[..., 1] + 15) & (rgb[..., 1] > rgb[..., 2] + 25) & (light(rgb) > 125)
    if name in ("scout", "travel"):  # 金の縁がなく、生成りのシャツを金と取り違える。
        gold[:] = False
    trim = gold[..., None] * rgb
    count = ndimage.uniform_filter(gold.astype(float), 7)
    pure = np.stack([ndimage.uniform_filter(trim[..., i], 7) for i in range(3)], 2) / np.maximum(count, 1e-6)[..., None]
    cloth = np.array(colour, float)
    span = cloth - pure
    share = np.clip(((rgb - pure) * span).sum(2) / np.maximum((span ** 2).sum(2), 1), 0, 1)
    mixed = (count > .02) & (light(rgb) > light(cloth) + 6) & ndimage.binary_dilation(dye, ALL, iterations=2) & (alpha == 1)
    main = np.median(values[values > 65])
    gray = shade(rgb, 28, main, max(110, main + 30))
    if name == "travel":  # 紺の影は線の暗さに近く、淡い色に替えると黒ずむので持ち上げる。
        gray = np.interp(gray, [0, 40, 150, 255], [0, 80, 150, 255])
    # 布の際の暗い線に残る元の色を抜く。
    stain = ndimage.binary_dilation(dye | mixed, ALL, iterations=4) & ~dye & ~mixed & (light(rgb) < 85) & is_cloth(*(rgb[..., i] for i in range(3)), -1)
    rgb = np.where(stain[..., None], np.minimum(light(rgb), 45)[..., None], rgb)
    gray, cover = np.where(mixed, 150, gray), np.where(mixed, share, dye * alpha)
    rgb = np.where(mixed[..., None], pure, rgb)
    save(f"outfit-{name}-{body}", rgb, alpha)
    save(f"outfit-{name}-{body}-dye", gray, cover)


def save_fur(name, rgb, fur, cover):
    """毛の部分を塗り替える層に分ける。淡い毛先と耳の内側は元の色のまま残す。"""
    fur = np.clip(ndimage.gaussian_filter(big(fur, 60).astype(float), .8), 0, 1)
    values = light(rgb)[(fur > .9) & (cover == 1)]
    main = np.median(values[values > 65])
    save(name, rgb, cover)
    save(f"{name}-dye", shade(rgb, 28, main, main + 85), fur * cover)


def raise_ears(rgb, fur, cover, scale, out, up):
    """左右の耳を、それぞれの下端の中央を軸に広げてずらす。"""
    # 耳につながった頭の輪郭線は除く。
    cover = cover * ndimage.binary_dilation(ndimage.binary_opening(cover > .5, ALL, iterations=4), ALL, iterations=2)
    layers = np.dstack([rgb * cover[..., None], fur, cover])
    result = np.zeros(layers.shape)
    columns = np.arange(cover.shape[1])
    for side, one in ((-1, columns < 431), (1, columns > 431)):
        rows, places = np.where((cover > .5) & one)
        foot, middle = rows.max(), (places.min() + places.max()) / 2
        for i in range(5):
            result[..., i] += ndimage.affine_transform(layers[..., i] * one, np.eye(2) / scale, order=1, offset=(
                foot - (foot - up) / scale, middle - (middle + side * out) / scale))
    cover = np.clip(result[..., 4], 0, 1)
    return result[..., :3] / np.maximum(cover, .01)[..., None], result[..., 3] > .5, cover


def build_ears(name, base):
    a = load(f"ears-{name}")
    still(name, a, base, slice(1000, None))
    rgb, alpha = key(a)
    ear = big((np.abs(a - base).max(2) > 45) & (alpha > .05) & (np.arange(len(a))[:, None] < 236), 400)
    ear = ndimage.binary_closing(ear, iterations=2)
    fur = ear & (rgb[..., 0] - rgb[..., 2] > 12) & ~((rgb[..., 0] > 150) & (rgb[..., 2] > 85))
    cover = ear * alpha
    if EARS[name]:
        rgb, fur, cover = raise_ears(rgb, fur, cover, *EARS[name])
    save_fur(f"ears-{name}", rgb, fur, cover)


def build_tail(name, base):
    a = load(f"tail-{name}")
    still(name, a, base, slice(760, None))
    rgb, alpha = key(a)
    # 体の輪郭線から離れた所だけを、描かれた尾として使う。
    seen = (np.abs(a - base).max(2) > 45) & (alpha > .05) & ~ndimage.binary_dilation(key(base)[1] > .05, ALL, iterations=2)
    seen &= ~((rgb[..., 1] > rgb[..., 0] - 5) & (light(rgb) > 60))
    seen = big(seen, 150)
    # 隠れた所は、一番近い毛の色で埋め、上下に輪郭線を引く。
    pale, top, bottom = TAILS[name]
    size = (a.shape[1] * 4, a.shape[0] * 4)
    area, line = Image.new("L", size), Image.new("L", size)
    middle = ((top[-1][0] + bottom[-1][0]) / 2 + 10, (top[-1][1] + bottom[-1][1]) / 2)
    ImageDraw.Draw(area).polygon([(x * 4, y * 4) for x, y in [*top, middle, *bottom[::-1]]], fill=255)
    for path in (top, bottom):
        ImageDraw.Draw(line).line([(x * 4, y * 4) for x, y in path], fill=255, width=14, joint="curve")
    area, line = (np.asarray(im.resize(a.shape[1::-1], Image.BOX)) / 255 for im in (area, line))
    fur = ndimage.binary_erosion(seen, ALL, iterations=2) & (light(rgb) > 65)
    near = ndimage.distance_transform_edt(~fur, return_distances=False, return_indices=True)
    under = rgb[tuple(near)] * (1 - line[..., None]) + LINE * line[..., None]
    cover = seen * alpha
    total = cover + (1 - cover) * np.maximum(area, line)
    rgb = (rgb * cover[..., None] + under * (total - cover)[..., None]) / np.maximum(total, .01)[..., None]
    save_fur(f"tail-{name}", rgb, (total > .05) & (rgb[..., 0] - rgb[..., 2] > 12) & (rgb[..., 2] < rgb[..., 0] * pale), total)


def hang_book(rgb, alpha):
    """本を少し小さくし、腰帯から下げる革帯を2本回す。(60, 8) が腰帯の上端に来る。"""
    size, ink = 8, tuple(LINE.astype(int))
    pixels = np.dstack([rgb, alpha * 255]).round().astype("uint8")[536:704, 44:178]
    book = Image.fromarray(pixels, "RGBA").resize((round(134 * .76 * size), round(168 * .76 * size)), Image.LANCZOS)
    out = Image.new("RGBA", (120 * size, 184 * size))
    left, top = 60 * size - book.width // 2, 46 * size
    out.alpha_composite(book, (left, top))
    d = ImageDraw.Draw(out)

    def box(x0, y0, x1, y1, colour, line=1.4):
        d.rounded_rectangle([round(v * size) for v in (x0 - line, y0 - line, x1 + line, y1 + line)], 3 * size, fill=ink)
        d.rounded_rectangle([round(v * size) for v in (x0 + line, y0 + line, x1 - line, y1 - line)], 2 * size, fill=colour)

    for x in (33, 79):   # 宝石の左右
        box(x - 5, 7, x + 5, 46 + 124, (122, 80, 52))
        d.rectangle([round(v * size) for v in (x + 1, 10, x + 3.4, 167)], fill=(92, 58, 38))
        box(x - 7.5, 56, x + 7.5, 67, (222, 178, 96))
        box(x - 2.5, 60, x + 2.5, 63, (92, 58, 38), .6)
    out = np.asarray(out.resize((120, 184), Image.LANCZOS)).astype(float)
    return out[..., :3], out[..., 3] / 255


def build_item(name):
    rgb, alpha = key(load(f"item-{name}")[:, :210])
    if name == "bow":   # 弦は細くて緑と一緒に抜けるので、同じ位置に引き直す。
        for half, colour in ((3, LINE), (1, (236, 226, 200))):
            rgb[378:863, 149 - half:150 + half], alpha[378:863, 149 - half:150 + half] = colour, 1
    alpha = alpha * big(alpha > .02, 400)
    if name == "book":
        rgb, alpha = hang_book(rgb, alpha)
    save(f"item-{name}", rgb, alpha)


def build_hand(name):
    """桃色の棒を握った手から、棒と腕を除く。原画は6倍の大きさで、(432, 708) が部品の中央になる。"""
    a = load("hand-scout" if name == "travel" else f"hand-{name}")
    rgb, alpha = key(a)
    if name == "travel":   # 軽装の手袋より少し明るい革。肌の色は変えない。
        rgb = np.where(light(rgb)[..., None] < 130, rgb * 1.13, rgb)
    area = Image.new("L", (864, 1152))
    ImageDraw.Draw(area).polygon(HAND, fill=1)
    rows, columns = np.indices(alpha.shape)
    pole = (a[..., 0] > a[..., 1] + 90) & (a[..., 2] > a[..., 1] + 60)
    # 棒の左右の縁の線も除く。
    pole |= (columns > 362) & (columns < 385) & (rows < 598) | (columns > 480) & (columns < 503) & (rows < 556)
    pole |= (columns > 355) & (columns < 510) & (rows > 899)
    cover = alpha * (np.asarray(area) > 0) * ~ndimage.binary_dilation(pole, ALL, iterations=2)
    cover *= big(ndimage.binary_opening(cover > .5, ALL, iterations=3), 5000) | (cover > .5) & (rows > 600)
    # 人差し指より上の手のひらは柄の奥に回し、指の上端に線を引く。
    palm = cover * (rows < np.interp(columns, [280, 340, 385], [616, 602, 604])) * (columns < 390)
    edge = Image.new("L", (864, 1152))
    ImageDraw.Draw(edge).line([(284, 618), (310, 606), (340, 602), (384, 604)], fill=1, width=13, joint="curve")
    edge = np.asarray(edge) > 0
    hole = (columns > 350) & (columns < 505) & (rows > 545) & (rows < 640) & (palm < .5)
    front = np.where(edge[..., None], LINE, rgb), np.maximum(cover - palm, edge)
    behind = np.where(hole[..., None], np.array(HANDS[name], float), rgb), np.maximum(palm, hole)
    for part, (colour, solid) in ((f"hand-{name}", front), (f"hand-{name}-back", behind)):
        layer = np.dstack([colour * solid[..., None], solid])[348:1068, 72:792].reshape(120, 6, 120, 6, 4).mean((1, 3))
        save(part, layer[..., :3] / np.maximum(layer[..., 3:], .01), layer[..., 3])


def build_scene():
    im = Image.open(SCENE).convert("RGB")
    scale = max(CARD[0] / im.width, CARD[1] / im.height)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    left = (im.width - CARD[0]) // 2
    im = im.crop((left, 0, left + CARD[0], CARD[1])).filter(ImageFilter.GaussianBlur(5))
    im.point(lambda v: min(255, int(v * 1.6 + 20))).save(FOLDER / "parts/scene-ruins.webp", quality=80, method=6)


def build():
    out = FOLDER / "parts"
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.webp"):
        old.unlink()
    base = load("base-male")
    jobs = [(build_heads, base), (build_scene,)]
    jobs += [(build_hair, name, body) for name, body in HAIRS.items()]
    jobs += [(build_face, name, base) for name in FACES]
    jobs += [(build_outfit, name, body) for name in OUTFITS for body in ("female", "full", "male")]
    jobs += [(build_ears, name, load("base-female")) for name in EARS]
    jobs += [(build_tail, name, base) for name in TAILS]
    jobs += [(build_item, name) for name in ITEMS]
    jobs += [(build_hand, name) for name in HANDS]
    with ProcessPoolExecutor(4) as pool:
        for done in [pool.submit(*job) for job in jobs]:
            done.result()
    files = list(out.glob("*.webp"))
    print(len(files), "枚", round(sum(p.stat().st_size for p in files) / 1e6, 2), "MB")


if __name__ == "__main__":
    build()
