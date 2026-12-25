"""本物のアプリで陣形を並べて撮り、隠れる所がないかと描画の重さを確かめる（計画73 73-2〜73-4）。

先に `python app.py --db _local/agent_db/<写し>.db` でアプリを起動しておく。
"""
import argparse

from playwright.sync_api import expect, sync_playwright

from scripts.battle_board_check.pieces import CAVE, HERO, HEROINE, IMP, OUT, WOLF, actor, open_room, states
from scripts.ui_room_night_proto.shots import emit

# 味方の数、敵の数、敵の先頭をボスにするか
SIZES = [(4, 4, False), (6, 6, False), (4, 10, False), (10, 10, False), (4, 1, True), (4, 3, True), (4, 6, True), (10, 10, True)]
VIEWS = [(1536, 730), (1280, 720), (1920, 960), (1024, 670)]
FACES = {"ally": (HERO, HEROINE, CAVE), "enemy": (WOLF, IMP)}


def team(side, count):
    faces = FACES[side]
    return [actor(f"{side}{i}", side, i, f"{'味方' if side == 'ally' else '敵'}{i + 1}",
                  faces[i % len(faces)], hp=40 - 3 * i, states=states(FP=5, 出血=3, 破裂=2),
                  params=[{"label": "行動回数", "value": 2}, {"label": "敏捷", "value": 5 + i}])
            for i in range(count)]


# 速度の円と足元の情報が、枠の中で一番高い天幕より下、手札より上にあり、ほかの人の速度・情報・立ち絵と重ならない。
OVERLAPS = """() => {
  const frame = document.querySelector('#map-viewport').getBoundingClientRect(), bad = [];
  const hand = document.querySelector('#battle-hand .hand-main'), low = hand.getClientRects().length ? hand.getBoundingClientRect().top : frame.bottom;
  const box = el => { const r = el.getBoundingClientRect(); return {l: r.left, r: r.right, t: r.top, b: r.bottom}; };
  const rows = [...document.querySelectorAll('.map-token')].map(el => {
    const image = el.querySelector('.piece-portrait').firstElementChild, art = box(image), middle = (art.l + art.r) / 2;
    const half = Math.min(art.r - art.l, (art.b - art.t) * .84) / 2;
    return {id: el.dataset.id, numbers: [...el.querySelectorAll('.slot-badge'), el.querySelector('.piece-info')].map(box),
      art: {...art, l: middle - half, r: middle + half}};
  });
  const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  for (const a of rows) for (const n of a.numbers) {
    if (n.l < frame.left || n.r > frame.right || n.t < frame.top + 78 || n.b > low) bad.push(a.id + ' はみ出し');
    for (const b of rows) if (a !== b && [...b.numbers, b.art].some(o => hit(n, o))) bad.push(a.id + ' と ' + b.id);
  }
  for (const line of document.querySelectorAll('#map-arrow-layer path[data-arrow-id]')) {
    const [x, y, , , , , u, v] = line.getAttribute('d').match(/-?[\d.]+/g).map(Number);
    for (const [key, px, py] of [['from', x, y], ['to', u, v]]) {
      const slot = box(document.querySelector(`.slot-badge[data-slot-id="${line.dataset[key]}"]`)), middle = (slot.l + slot.r) / 2 - frame.left;
      if (Math.abs(middle - px) > (slot.r - slot.l) / 2 || Math.abs(slot.t - frame.top - py) > 6) bad.push('矢印のずれ');
    }
  }
  return [...new Set(bad)];
}"""

# move なら拡大と縮小を続け、そうでなければ眺めているだけの時の、描画の間隔。
FRAMES = """([seconds, move]) => new Promise(done => {
  const start = performance.now(); let last = start; const gaps = [];
  requestAnimationFrame(function step(now) {
    gaps.push(now - last); last = now;
    if (move) document.querySelector('#game-map').dispatchEvent(new WheelEvent('wheel',
      {deltaY: Math.sin(now / 300) * 30, clientX: 700, clientY: 400, bubbles: true, cancelable: true}));
    if (now - start < seconds * 1000) return requestAnimationFrame(step);
    gaps.sort((a, b) => a - b);
    document.querySelector('#reset-view-btn').click();
    done([Math.round(1000 * gaps.length / (now - start)), Math.round(gaps[Math.floor(gaps.length * .95)])]);
  });
})"""


def check(page, base, allies, enemies, boss):
    people = team("ally", allies) + team("enemy", enemies)
    open_room(page, base, people, boss_id="enemy0" if boss else None)
    page.wait_for_function("[...document.querySelectorAll('.piece-portrait')].every(box => box.dataset.kind)")
    emit(page, "request_combat_enter", {})
    emit(page, "request_new_round", {})
    expect(page.locator(".slot-badge")).to_have_count(2 * len(people), timeout=15000)
    page.wait_for_timeout(2500)
    page.wait_for_function("!document.querySelector('.battle-opening')")   # 始まりの演出が終わるまで
    problems = []
    for width, height in VIEWS:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_timeout(250)
        bad = page.evaluate(OVERLAPS)
        name = f"{allies}対{'ボス' if boss else ''}{enemies}-{width}"
        page.screenshot(path=OUT / f"formation-{name}.png")
        print(name, "重なりなし" if not bad else bad, flush=True)
        problems += bad
    page.set_viewport_size({"width": VIEWS[0][0], "height": VIEWS[0][1]})
    page.wait_for_timeout(250)
    print("  平均FPS・95%点ms　眺めている間", page.evaluate(FRAMES, [1, False]), "拡大と縮小", page.evaluate(FRAMES, [1, True]), flush=True)
    return problems


def check_deploy(page, base):
    """駒の詳細から未配置へ戻し、一覧から置き直す。満員なら理由が出る。"""
    people = team("ally", 11) + team("enemy", 1)
    people[10]["post"] = None
    open_room(page, base, people, 11)
    piece = lambda key: page.locator(f'.map-token[data-id="{key}"]')
    place = lambda name: page.locator("#staging-overlay-list > div", has_text=name).get_by_role("button", name="配置")
    first = piece("ally0").bounding_box()
    page.locator("#dock-staging-icon").click()
    place("味方11").click()
    expect(page.locator(".app-notice")).to_contain_text("10人まで")
    page.locator("#staging-overlay .close-btn").click()
    piece("ally0").dblclick(position={"x": 50, "y": 90})
    page.locator("#battle-detail [data-settings]").click()
    page.locator("#ctx-return-btn").click()
    page.get_by_role("button", name="戻す", exact=True).click()
    expect(piece("ally0")).to_have_count(0)
    page.locator("#dock-staging-icon").click()
    place("味方11").click()
    expect(piece("ally10")).to_have_count(1)
    page.wait_for_timeout(450)   # 詳細が閉じて、視点が元へ戻るまで
    assert piece("ally10").bounding_box() == first, "空いた一番小さい番号に入る"
    print("配置・未配置・満員の知らせ 合格", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--no-gpu", action="store_true", help="グラフィック アクセラレーションがオフの環境")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    errors, problems = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=False, args=[
            "--window-position=0,0", "--window-size=1536,860",
            "--disable-features=CalculateNativeWinOcclusion",  # 窓が隠れても描画を間引かせない
            *(["--disable-gpu"] if args.no_gpu else [])])
        page = browser.new_page(base_url=args.base, viewport={"width": VIEWS[0][0], "height": VIEWS[0][1]})
        page.on("pageerror", lambda error: errors.append(str(error)))
        check_deploy(page, args.base)
        page.close()
        for allies, enemies, boss in SIZES:
            page = browser.new_page(base_url=args.base, viewport={"width": VIEWS[0][0], "height": VIEWS[0][1]})
            page.on("pageerror", lambda error: errors.append(str(error)))
            problems += check(page, args.base, allies, enemies, boss)
            page.close()
        browser.close()
    assert not errors and not problems, (errors, problems)
    print("合格", OUT)


if __name__ == "__main__":
    main()
