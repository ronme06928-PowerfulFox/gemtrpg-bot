"""独立画面の操作確認。アプリとDBを使わず、ローカルファイルを開く。"""
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def check():
    with sync_playwright() as pw, TemporaryDirectory() as folder:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(Path(__file__).with_name("index.html").as_uri())
        page.wait_for_selector("#stats table")
        page.click("#replay")
        assert page.locator("#events").inner_text()
        page.fill("#values", "999")
        page.click("#replay")
        assert "指定" in page.inner_text("#error")
        page.click("#random")
        page.select_option("#mode", "evade")
        page.get_by_text("同一ラウンドの後続攻撃").click()
        page.fill("#follow", "2")
        page.select_option("#wait", "guard")
        page.click("#calc")
        page.wait_for_selector("#stats table")
        with page.expect_download() as download:
            page.click("#save")
        path = Path(folder) / "case.json"
        download.value.save_as(path)
        page.fill("#follow", "0")
        page.set_input_files("#load", path)
        page.wait_for_function("document.querySelector('#follow').value === '2'")
        page.click("#sweep")
        page.wait_for_selector("#comparison table")
        page.select_option("#factor", "gap")
        page.click("#sweep")
        page.wait_for_selector("#comparison .matrix")
        page.select_option("#mode", "attack")
        page.fill("#follow", "0")
        for key in ("a", "b"):
            page.fill("#" + key + "Faces", "2")
            page.fill("#" + key + "Base", "0")
            page.fill("#" + key + "Cap", "0")
        # 第3回の効果欄。書き間違いは知らせ、正しければ内訳に出る。
        page.get_by_text("状態異常・特殊効果").first.click()
        page.fill("#aOn", "9:追加3")
        page.click("#calc")
        assert "的中時効果" in page.inner_text("#error")
        page.fill("#aOn", "1:亀裂2, 1:再使用/2")
        page.fill("#aThorn", "3")
        page.fill("#aHard", "1")
        page.click("#random")
        assert "荊棘" in page.inner_text("#events")
        for key in ("On", "Hard"):
            page.fill("#a" + key, "")
        page.fill("#aThorn", "0")
        page.select_option("#method", "exact")
        page.click("#calc")
        page.wait_for_selector("#stats table")
        assert "25.0%" in page.inner_text("#stats")
        for width in (1366, 390):
            page.set_viewport_size({"width": width, "height": 850})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        browser.close()
        print("比較画面の操作確認 OK")


if __name__ == "__main__":
    check()
