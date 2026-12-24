"""操作ガイドに載せる画面を、空のDBで動かした本物のアプリから撮る（計画76）。

使い方（リポジトリの一番上で）: python scripts/manual_figures/screens.py [session] [data]
引数が無ければ全部撮る。session は共通・PL・GMの卓の画面、data はユニット管理とキャラクタータグの画面。
空のDB `_local/agent_db/manual_shots.db` を作って 5000 番でアプリを動かし、撮り終えたら止めて消す。
写真は typst_manual/figures/ に、枠と番号の位置（写真の幅と高さに対する割合）は同じ場所の marks.json に書く。
"""
import json
import secrets
import sqlite3
import subprocess
import sys
import time
import urllib.request
from contextlib import closing
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "typst_manual/figures"
DB = ROOT / "_local/agent_db/manual_shots.db"
BASE = "http://127.0.0.1:5000"
ROOM = "遺跡の調査"
# ルールブック第2章の作例のナギ。
LOBBY = (90, 0, 1100, 350)  # メニューの下の画面の、上の部分
PARAMS = {"p-str": 16, "p-vit": 15, "p-phy": 14, "p-mnt": 12, "p-spd": 13, "p-int": 7, "p-exp": 6,
          "s-senses": 3, "s-athletics": 2, "s-dialogue": 2}
COMMANDS = "\n".join(("4+1d2 【Ps-00 基本の一太刀】", "6+1d3 【Ps-01 横振り】", "4+1d9 【D-01 基本の回避】", "8+1d4 【D-02 鉄壁の防御】"))
marks = {}


def is_up():
    try:
        return urllib.request.urlopen(BASE + "/healthz", timeout=1).status == 200
    except OSError:
        return False


def shot(page, name, *targets, around=None, box=None, height=None):
    """around の要素か box（左・上・幅・高さ）の範囲を撮り、targets の位置を記録する。どちらも無ければ画面全体。"""
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    size = page.viewport_size
    x, y, w, h = box or (0, 0, size["width"], size["height"])
    if around:
        b = page.locator(around).first.bounding_box()
        x, y, w, h = b["x"], b["y"], b["width"], b["height"]
    h = min(height or h, size["height"] - y)
    png = page.screenshot(clip={"x": x, "y": y, "width": w, "height": h})
    Image.open(BytesIO(png)).convert("RGB").save(OUT / f"{name}.jpg", quality=88, subsampling=0, optimize=True)
    marks[name] = {"size": [w, h], "at": []}
    for target in targets:
        b = (page.locator(target) if isinstance(target, str) else target).first.bounding_box()
        marks[name]["at"].append([(b["x"] - x) / w, (b["y"] - y) / h, b["width"] / w, b["height"] / h])
    print("撮影", name)


def dialog(page, name, *targets, click="#app-dialog-confirm", fill=None):
    """アプリ共通の確認・入力の窓を撮ってから、click を押す。"""
    box = page.locator(".app-dialog-modal")
    box.wait_for()
    if fill:
        page.locator("#app-dialog-input").fill(fill)
    if name:
        shot(page, name, *targets, around=".app-dialog-modal")
    page.locator(click).click()


def new_page(browser):
    context = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=2)
    context.route("https://docs.google.com/**", lambda route: route.abort())  # キャラ作成ツールのスキル表。撮影では使わない。
    return context.new_page()


def register(page, login, display, shots=False):
    page.goto(BASE + "/")
    page.locator("#auth-tab-register").click()
    page.locator("#register-name").fill(login)
    page.locator("#register-display").fill(display)
    page.locator("#register-password").fill(secrets.token_urlsafe(12))
    if shots:
        shot(page, "login_1_register", "#auth-tab-register", "#register-btn", around=".entry-panel")
    page.locator("#register-btn").click()
    dialog(page, "login_2_recovery" if shots else None, "#app-dialog-confirm")
    page.locator(".menu-grid").wait_for()
    page.wait_for_timeout(800)


def capture_room(gm):
    """GM 1：ルームを作り、参加コードと公開設定を用意する。"""
    gm.locator('[data-screen-card="sessions"]').click()
    gm.locator("#create-room-btn").wait_for()
    gm.wait_for_timeout(800)
    shot(gm, "create_1_lobby", "#create-room-btn", box=LOBBY)
    gm.locator("#create-room-btn").click()
    dialog(gm, "create_2_name", "#app-dialog-input", "#app-dialog-confirm", fill=ROOM)
    gm.locator(".app-dialog-title", has_text="GM PIN").wait_for()
    dialog(gm, "create_3_pin", "#app-dialog-input", "#app-dialog-confirm", fill="2580")
    gm.locator("#user-settings-btn").wait_for()
    gm.wait_for_timeout(1500)
    gm.evaluate("""room => socket.emit('request_update_battle_background', {room,
        imageUrl: '/static/images/backgrounds/' + encodeURIComponent('暗い遺跡洞窟.webp')})""", ROOM)
    gm.wait_for_timeout(1500)
    shot(gm, "invite_1_room", "#user-settings-btn")

    gm.locator("#user-settings-btn").click()
    shot(gm, "invite_2_chooser", "#chooser-room", around=".settings-chooser-modal")
    gm.locator("#chooser-room").click()
    gm.locator(".room-settings-modal").wait_for()
    shot(gm, "invite_3_settings", "#rs-set-code", around=".room-settings-modal")
    gm.locator("#rs-set-code").click()
    dialog(gm, "invite_4_code", "#app-dialog-input", "#app-dialog-confirm", fill="iseki-0412")
    gm.locator(".app-dialog-message", has_text="iseki-0412").wait_for()
    dialog(gm, "invite_5_shown", "#app-dialog-confirm")
    gm.locator("#rs-visibility").select_option("listed")
    shot(gm, "invite_6_publish", "#rs-visibility", "#rs-save", around=".room-settings-modal")
    gm.locator("#rs-save").click()
    gm.wait_for_timeout(1200)


def capture_join(player):
    """共通：メインメニューから参加する。"""
    shot(player, "menu", '[data-screen-card="sessions"]')
    player.locator('[data-screen-card="sessions"]').click()
    player.locator(".room-join-btn").first.wait_for()
    player.wait_for_timeout(600)
    shot(player, "invite_7_lobby", ".room-join-btn", box=LOBBY)
    player.locator(".room-join-btn").first.click()
    dialog(player, "join_2_code", "#app-dialog-input", "#app-dialog-confirm", fill="iseki-0412")
    player.locator(".app-dialog-title", has_text="入室種別").wait_for()
    dialog(player, "join_3_role", "#app-dialog-cancel", click="#app-dialog-cancel")
    player.locator("#home-portal-btn").wait_for()
    player.wait_for_timeout(1800)
    shot(player, "join_4_room", "#visual-log-area")


def capture_character(player):
    """PL 1：持ちキャラを作る。"""
    player.locator('[data-screen-card="characters"]').click()
    player.locator("#owned-chars-new-btn").wait_for()
    player.wait_for_timeout(600)
    shot(player, "chara_1_list", "#owned-chars-new-btn", box=LOBBY)
    with player.expect_popup() as popup:
        player.locator("#owned-chars-new-btn").click()
    tool = popup.value
    tool.wait_for_timeout(1500)
    tool.locator("#char-name").fill("ナギ")
    tool.locator("#char-origin").select_option("3")
    for key, value in PARAMS.items():
        tool.locator("#" + key).fill(str(value))
        tool.locator("#" + key).dispatch_event("change")
    tool.evaluate("calculateStats()")
    tool.locator("#char-commands").fill(COMMANDS)
    tool.evaluate("scrollTo(0, 0)")
    shot(tool, "chara_2_tool", height=470)
    tool.locator("#account-save-btn").scroll_into_view_if_needed()
    tool.locator("#account-save-btn").click()
    tool.locator("#account-save-msg", has_text="保存しました").wait_for()
    shot(tool, "chara_3_save", "#account-save-btn", around=".card:has(#account-save-btn)")
    tool.close()
    player.locator('#menu-portal [data-screen-back="menu"]').click()
    player.locator('[data-screen-card="characters"]').click()
    player.locator(".owned-chars-growth-btn").wait_for()
    player.wait_for_timeout(600)
    shot(player, "chara_4_saved", ".owned-chars-growth-btn", ".owned-chars-edit-btn", ".owned-chars-export-btn",
         ".owned-chars-delete-btn", around=".owned-chars-card")
    player.locator('#menu-portal [data-screen-back="menu"]').click()
    player.wait_for_timeout(600)


def capture_place(player):
    """PL 1：ルームに追加して、盤面へ置く。"""
    shot(player, "place_1_dock", "#dock-add-char-icon", "#dock-staging-icon", box=(12, 170, 330, 170))
    player.locator("#dock-add-char-icon").click()
    player.locator("#char-load-choice-ally").wait_for()
    shot(player, "place_2_side", "#char-load-choice-ally", around="#char-load-modal-backdrop .modal-content")
    player.locator("#char-load-choice-ally").click()
    player.locator("#modal-owned-char-select option", has_text="ナギ").wait_for(state="attached")
    player.locator("#modal-owned-char-select").select_option(index=1)
    shot(player, "place_3_pick", "#modal-owned-char-select", "#modal-owned-char-add-btn",
         around="#char-load-modal-backdrop .modal-content")
    player.locator("#modal-owned-char-add-btn").click()
    player.wait_for_timeout(2000)
    player.evaluate("""() => { const c = battleState.characters[0]; socket.emit('request_state_update', {room: currentRoomName,
        charId: c.id, changes: {image: '/static/images/characters/' + encodeURIComponent('男冒険者.png')}}); }""")
    player.wait_for_timeout(800)
    player.locator("#dock-staging-icon").click()
    player.locator("#staging-overlay-list button", has_text="配置").wait_for()
    shot(player, "place_4_staging", player.locator("#staging-overlay-list button", has_text="配置"), around="#staging-overlay > div")
    player.locator("#staging-overlay-list button", has_text="配置").click()
    player.wait_for_timeout(1500)
    if player.locator("#staging-overlay").is_visible():
        player.locator("#staging-overlay .close-btn").click()
    player.wait_for_timeout(800)
    shot(player, "place_5_board", ".map-token", box=(12, 64, 890, 656))


def capture_adjust(gm):
    """GM 3：ステータス・効果の調整とリセット。"""
    gm.wait_for_timeout(500)
    gm.locator("#dock-quick-edit-icon").click()
    gm.locator(".qe-gm-summary").first.wait_for()
    shot(gm, "adjust_1_quick", ".qe-modal-content button:has-text('更新')", ".qe-gm-summary", around=".qe-modal-content")
    gm.locator(".qe-gm-summary").first.click()
    shot(gm, "adjust_2_gm", ".qe-gm-panel .btn-primary", around=".qe-modal-content")
    gm.locator(".qe-close-btn").click()
    gm.locator("#visual-reset-btn").click()
    gm.locator("#reset-status-exec-btn").wait_for()
    shot(gm, "reset", "#reset-status-exec-btn", around="#reset-type-modal-backdrop .modal-content")
    gm.locator("#reset-cancel-btn").click()


def capture_after(player):
    """PL 4：成果の反映・退出・成長。"""
    player.evaluate("showCharacterDetail(battleState.characters[0].id)")
    player.locator("#modal-settings-trigger").wait_for()
    shot(player, "after_1_detail", "#modal-settings-trigger", around="#char-modal-backdrop .modal-content", height=300)
    player.locator("#modal-settings-trigger").click()
    player.locator("#ctx-reflect-exp").fill("2")
    player.locator("#ctx-reflect-radiance").fill("1")
    shot(player, "after_2_reflect", "#ctx-reflect-exp", "#ctx-reflect-radiance", "#ctx-reflect-items", "#ctx-reflect-btn",
         around="div:has(> #ctx-reflect-btn)")
    player.locator("#ctx-reflect-btn").click()
    player.locator("#visual-log-area", has_text="反映しました").wait_for()
    player.evaluate("closeCharacterModal(); document.querySelectorAll('#char-settings-context-menu').forEach(e => e.remove())")
    shot(player, "after_3_log", around="#visual-log-area > :last-child")
    shot(player, "leave_1_home", "#home-portal-btn", box=(700, 0, 568, 64))
    player.locator("#home-portal-btn").click()
    dialog(player, "leave_2_confirm", "#app-dialog-confirm")
    player.locator(".room-join-btn").first.wait_for()
    player.wait_for_timeout(800)
    shot(player, "leave_3_lobby", ".room-join-btn", box=LOBBY)
    player.evaluate("location.hash = '#characters'")
    player.locator(".owned-chars-growth-btn").click()
    player.locator(".owned-chars-growth-category").select_option("Ps")
    player.locator(".owned-chars-growth-skill-select").select_option("Ps-02")
    player.wait_for_timeout(500)
    shot(player, "growth_1_pick", ".owned-chars-growth-skill-select", ".owned-chars-growth-add-pending-btn", around=".owned-chars-card", height=150)
    player.locator(".owned-chars-growth-add-pending-btn").click()
    top = player.locator(".owned-chars-card").bounding_box()["y"]
    shown = player.locator(".owned-chars-growth-apply-btn").bounding_box()["y"] - top + 44  # 速度スタイルの欄は写さない
    shot(player, "growth_2_apply", ".owned-chars-growth-budget", ".owned-chars-growth-apply-btn", around=".owned-chars-card", height=shown)


def capture_units(page):
    """GM 4：ユニット管理。"""
    unit = {"name": "人狼型シュラーカー", "domain": "session", "allow_ally": False, "allow_enemy": True,
            "image": "/static/images/characters/" + quote("人狼型シュラーカー.png"), "hp": 30, "mp": 6,
            "skills": [{"id": "E-01"}, {"id": "E-02"}], "patterns": [{"id": "BP-1", "name": "通常の行動", "note": "",
             "profile": {"enabled": True, "slot_generation_mode": "step_actions", "initial_loop_id": "開始", "loops": {
                 "開始": {"repeat": True, "steps": [{"actions": ["E-01"]}, {"actions": ["E-02"]}], "transitions": []}}}}],
            "default_pattern_id": "BP-1"}
    page.evaluate("""async payload => { const u = await UnitApi.save('unit', null, {payload: {...UnitForms.defaults('unit'), ...payload}, visibility: 'public'});
        await UnitApi.save('formation', null, {payload: {...UnitForms.defaults('formation', 'enemy'), name: '遺跡の番人',
            members: [{unit_id: u.entry_id || u.entry.entry_id, count: 2, pattern_id: 'BP-1'}]}, visibility: 'public'}) }""", unit)
    page.locator('[data-screen-card="units"]').click()
    page.locator(".unit-records").wait_for()
    page.wait_for_timeout(1500)
    page.locator(".unit-records button").first.click()
    page.wait_for_timeout(800)
    shot(page, "units_1_list", ".unit-tabs", ".unit-records", '[data-section="basic"]', '[data-unit-action="save"]')
    page.locator('[data-section="patterns"]').click()
    page.wait_for_timeout(400)
    shot(page, "units_2_patterns", '[data-unit-action="pattern-add"]', '[data-unit-action="pattern-edit"]', around=".unit-section", height=280)
    page.locator('[data-unit-action="pattern-edit"]').first.click()
    page.wait_for_timeout(800)
    shot(page, "units_3_chart")
    page.get_by_role("button", name="編集", exact=True).click()
    page.wait_for_timeout(400)
    page.set_viewport_size({"width": 1080, "height": 1100})
    shot(page, "units_4_steps", "#behavior-step-add-btn", around="div:has(> #behavior-step-list)")
    page.set_viewport_size({"width": 1080, "height": 660})
    page.get_by_role("button", name="キャンセル", exact=True).click()
    page.wait_for_timeout(400)
    page.locator('[data-unit-action="transfer"]').click()
    page.wait_for_timeout(400)
    shot(page, "units_5_transfer", '[data-unit-action="export"]', around=".unit-dialog article")
    page.keyboard.press("Escape")
    page.goto(BASE + "/chara_creator")
    page.locator("#char-type").select_option("scenario")
    page.locator("#character-tag-input").fill("種別:番人")
    page.locator("#scenario-tag-controls button").click()
    shot(page, "units_6_tag", "#character-tag-list", "#scenario-tag-controls", around=".card")


def capture_session(browser):
    gm, player = new_page(browser), new_page(browser)
    register(player, "player", "ナギのPL", shots=True)
    register(gm, "gm", "GM")
    capture_character(player)
    capture_room(gm)
    capture_join(player)
    capture_place(player)
    capture_adjust(gm)
    capture_after(player)


def capture_data(browser):
    author = new_page(browser)
    register(author, "author", "制作者")
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("update users set is_catalog_author=1 where name='制作者'")
    author.set_viewport_size({"width": 1080, "height": 660})
    author.goto(BASE + "/")
    author.locator(".menu-grid").wait_for()
    capture_units(author)


PARTS = {"session": capture_session, "data": capture_data}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parts = sys.argv[1:] or list(PARTS)
    if is_up():
        raise SystemExit("5000 番で別のアプリが動いています。止めてから撮ってください。")
    DB.parent.mkdir(parents=True, exist_ok=True)
    app = subprocess.Popen([sys.executable, "app.py", "--db", str(DB)], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(200):
            if is_up():
                break
            time.sleep(0.3)
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            for part in parts:
                PARTS[part](browser)
            browser.close()
        saved = json.loads((OUT / "marks.json").read_text(encoding="utf-8")) if len(parts) < len(PARTS) else {}
        (OUT / "marks.json").write_text(json.dumps(saved | marks, indent=1), encoding="utf-8", newline="\n")
    finally:
        app.terminate()
        app.wait(20)
        for suffix in ("", "-wal", "-shm"):
            Path(f"{DB}{suffix}").unlink(missing_ok=True)


if __name__ == "__main__":
    main()
