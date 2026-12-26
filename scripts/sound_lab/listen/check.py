"""試聴ページを動かして確かめる。聞き心地は測らない。

python scripts/sound_lab/listen/check.py operate   案・件・繰り返し・停止・音量（約40秒）
python scripts/sound_lab/listen/check.py whole     攻撃の種類のラウンドを、本番の音で等速のまま最後まで流す（約1分）
python scripts/sound_lab/listen/check.py starts    ROUND N・速度の円・解決開始を続けて流す（約25秒）
python scripts/sound_lab/listen/check.py moments   節目を続けて流す（約30秒）
python scripts/sound_lab/listen/check.py desk      手元の操作を続けて流し、自分でも押す（約40秒）
python scripts/sound_lab/listen/check.py rest      支援・広域・登場と退場を流す（約20秒）
python scripts/sound_lab/listen/check.py match     3対3のラウンドを、同じように流す（約1分）
"""
import argparse
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright

from serve import ROOT, Handler, plans

OUT = ROOT / "_local/sound_lab"
LIVE, TRIAL = "本番", "仮の音"
NAMES = "() => { const play = SoundFx.playNamed; window.names = []; SoundFx.playNamed = (name, ...rest) => { names.push(name); return play(name, ...rest); }; }"
# 予約された音・出た題字と、実際に出ていく波形の山を控える。
SPY = """(() => {
  window.notes = []; window.titles = []; window.top_ = 0; window.reading = 0;
  new MutationObserver(() => { const text = document.querySelector('.opening-title')?.textContent; if (text && titles.at(-1) !== text) titles.push(text); })
    .observe(document, { childList: true, subtree: true });
  const start = AudioBufferSourceNode.prototype.start, open = AudioContext.prototype.createWaveShaper;
  const decode = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = function (data) {
    reading += 1;
    return decode.call(this, data).finally(() => { reading -= 1; });
  };
  AudioBufferSourceNode.prototype.start = function (at) {
    notes.push({ wait: at - this.context.currentTime, length: this.buffer.duration });
    return start.call(this, at);
  };
  AudioContext.prototype.createWaveShaper = function () {
    const node = open.call(this), meter = this.createAnalyser(), data = new Float32Array(meter.fftSize = 4096);
    node.connect(meter);
    setInterval(() => { meter.getFloatTimeDomainData(data); for (const v of data) window.top_ = Math.max(window.top_, Math.abs(v)); }, 40);
    return node;
  };
})()"""
# 今のラウンドで、速度の円の音が鳴る回数。
SPEEDS = """async () => { const { heardLandings, landings } = await import('/static/js/battle/board/opening_cues.js');
  return heardLandings(landings(Object.keys(BattleStore.state.slots).length)).length; }"""
NOW = "(() => { const p = BattleStore.state.resolvePresentation; return p && [p.status, p.current_step_index]; })()"


def opened(browser, base, errors):
    page = browser.new_page(viewport={"width": 1536, "height": 800})
    page.set_default_timeout(15000)
    page.on("pageerror", lambda error: errors.append(error.stack))
    page.on("console", lambda message: message.type in ("error", "warning") and errors.append(message.text))
    page.on("response", lambda answer: answer.status >= 400 and errors.append(f"{answer.status} {answer.url}"))
    page.add_init_script(SPY)
    page.goto(base)
    page.wait_for_selector("body[data-ready]")
    return page


def choose(page, plan):
    """案を数字キーで選ぶ。"""
    key = str([LIVE, *plans()].index(plan))
    page.keyboard.press(key)
    expect(page.locator('#listen-plans [aria-pressed="true"]')).to_have_text(f"{key} {plan}")
    # 最初の操作で素材を読み始める。読み終える前の音は控えに残らないので待つ。
    page.wait_for_timeout(200)
    page.wait_for_load_state("networkidle")
    page.wait_for_function("!reading")
    page.wait_for_timeout(300)


def begin(page):
    # 前の再生の音が混ざらないよう、控えを空にするのと同時に押す。
    page.evaluate("notes.length = titles.length = 0; document.getElementById('listen-start').click()")
    page.wait_for_function("ResolveFlow.reel")
    assert page.evaluate("titles") == ["ROUND 1"], "ROUND N の題字が出ない"


def operate(page):
    """案の切り替え・件の移動・繰り返し・停止・音量。"""
    page.select_option("#listen-round", label="4対10　宝石の加護・広域・支援・召喚")
    page.wait_for_function("ResolveFlow.reel")
    page.locator('#listen-plans [aria-pressed="true"]', has_text="本番").wait_for()
    assert not page.locator("#listen-sounds tr.is-silent").count(), "本番に素材のない音がある"
    choose(page, TRIAL)
    assert page.locator("#listen-sounds tr.is-tried").count()
    assert page.evaluate("Object.values(SoundFx.effectSources).flat().some(url => url.startsWith('/plans/'))")

    kinds = {}
    for value in page.eval_on_selector_all("#listen-step option", "list => list.map(option => option.value)"):
        scene = page.evaluate("step => ResolveFlow.steps.find(s => s.index === step).row.kind", int(value))
        kinds.setdefault(scene, value)
    for scene, value in kinds.items():
        page.select_option("#listen-step", value)
        page.evaluate("notes.length = 0")
        page.wait_for_timeout(1500)
        assert page.evaluate(NOW)[1] == int(value) and not page.evaluate("!ResolveFlow.reel"), scene
        page.screenshot(path=OUT / f"listen-{scene}.jpg", type="jpeg", quality=70)
    # 繰り返しは同じ件の頭へ戻り、止めている間は鳴らない。
    page.check("#listen-loop")
    page.select_option("#listen-step", value)
    length = page.evaluate("ResolveFlow.length")
    revision = page.evaluate("BattleStore.state.resolvePresentation.revision")
    page.wait_for_function("old => BattleStore.state.resolvePresentation.revision > old", arg=revision, timeout=length + 3000)
    assert page.evaluate(NOW)[1] == int(value)
    page.locator("#battle-replay [name=toggle]").click()
    page.wait_for_timeout(200)
    page.evaluate("notes.length = 0")
    page.wait_for_timeout(700)
    assert not page.evaluate("notes.length")
    # 音量の窓は、本番のドックの物。
    page.click("#dock-sound-toggle-icon")
    slider = page.locator(".dock-sound-menu input")
    expect(slider).to_be_focused()
    slider.press("ArrowRight")
    expect(page.locator(".dock-sound-menu output")).to_have_text("60%")
    page.screenshot(path=OUT / "listen-volume.png")
    slider.press("Escape")
    expect(page.locator(".dock-sound-menu")).to_have_count(0)
    assert page.evaluate(NOW)[0] == "playing"
    page.locator("#listen-sounds tr:not(.is-silent) button").first.click()
    page.wait_for_function("notes.length > 0")
    print("案・件・繰り返し・停止・音量 合格", flush=True)


def whole(page):
    """選んでいるラウンドを、本番の音で最後まで流す。"""
    choose(page, LIVE)
    if page.locator("#listen-round").input_value() == "0":  # 開いた時のまま
        page.select_option("#listen-round", label="4対3　攻撃の種類　遠隔・強力・とどめ")
        page.wait_for_function("ResolveFlow.reel")
        page.evaluate("ResolveFlow.finish(true)")
    begin(page)
    first = page.evaluate(SPEEDS) + 2  # 速度の円と、ROUND N の題字と、解決の始まり
    want = page.evaluate("[...ResolveFlow.reel.cues.values()].flat().length") + first
    seconds = page.evaluate("[...ResolveFlow.reel.ranges.values()].at(-1)[1] / 60")
    page.wait_for_timeout(9000)
    page.screenshot(path=OUT / "listen-whole.png")
    page.wait_for_function(f"{NOW}[0] === 'completed'", timeout=seconds * 1000 + 15000)
    notes, top = page.evaluate("[notes, top_]")
    print(f"{seconds:.0f}秒　合図{want}回のうち{len(notes)}回　波形の山 {top:.2f}", flush=True)
    assert want - 1 <= len(notes) <= want, "鳴らなかった音がある"
    assert all(note["wait"] < .05 for note in notes[first:]) and 0 < top <= 1
    page.wait_for_timeout(900)
    assert page.evaluate("!document.querySelector('.duel-layer, #battle-replay')"), "盤面が元へ戻らない"


def moments(page):
    """節目の4場面。それぞれの絵と一緒に、音が1回ずつ鳴る。"""
    page.evaluate(NAMES)
    choose(page, LIVE)
    page.select_option("#listen-round", label="節目　戦闘突入・宣言が揃う・勝利・敗北")
    page.evaluate("names.length = notes.length = titles.length = 0; document.getElementById('listen-start').click()")
    for n, picture in enumerate((".opening-title.is-battle", ".opening-title.is-round", ".combat-conclusion-result--victory", ".combat-conclusion-result--defeat")):
        page.wait_for_selector(picture)
        page.wait_for_timeout(450)
        page.screenshot(path=OUT / f"listen-moment-{n}.jpg", type="jpeg", quality=70)
    page.wait_for_timeout(500)
    heard, speeds = page.evaluate("names"), page.evaluate("names.filter(name => name === 'speed').length")
    assert [name for name in heard if name != "speed"] == ["enter", "round", "ready", "victory", "defeat"] and speeds, heard
    assert page.evaluate("notes.length") == 5 + speeds and page.evaluate("titles") == ["戦闘突入", "ROUND 1"]
    # 選んだ場面だけを繰り返す。
    page.check("#listen-loop")
    page.evaluate("names.length = 0")
    page.select_option("#listen-step", label="全員の宣言が揃う")
    page.wait_for_function("names.length >= 3")
    assert set(page.evaluate("names")) == {"ready"}



def desk(page):
    """手元の操作。操作1回に音が1つずつ、押した瞬間に鳴る。"""
    page.evaluate(NAMES)
    choose(page, LIVE)
    page.select_option("#listen-round", label="手元の操作　技・相手・確定・取り消し・使えない")
    page.evaluate("names.length = notes.length = 0; document.getElementById('listen-start').click()")
    page.wait_for_timeout(4500)
    page.screenshot(path=OUT / "listen-desk.png")
    page.wait_for_function("document.getElementById('listen-step').selectedOptions[0].text === '自分で押して試す'", timeout=30000)
    heard = page.evaluate("names")
    assert heard == ["pick", "commit", "aim", "commit", "pick", "commit", "cancel", "deny"] + ["pick", "commit"] * 8, heard
    assert page.evaluate("notes.length") == len(heard) and page.evaluate("notes.every(note => note.wait < .05 && note.length < .3)")
    # 自分で押す。札 → 相手 → 確定取消 → 使えない札。札と円は動き続けるので、止まるのを待たない。
    page.wait_for_timeout(700)
    page.evaluate("names.length = 0")
    page.locator(".skill-card:not(.is-off)").first.click(force=True)
    page.locator(".slot-badge.is-target-candidate").first.click(force=True)
    page.locator('#battle-hand [data-act="uncommit"]').click()
    page.locator(".skill-card.is-off").first.click(force=True)
    assert page.evaluate("names") == ["pick", "commit", "cancel", "deny"], page.evaluate("names")


def rest(page):
    """支援・広域・召喚の短いラウンドと、駒の出入り。"""
    page.evaluate(NAMES)
    choose(page, LIVE)
    page.select_option("#listen-round", label="残りの音　支援・広域・召喚（短い版）")
    page.wait_for_function("ResolveFlow.reel")
    begin(page)
    cues = page.evaluate("[...ResolveFlow.reel.cues.values()].flat().map(cue => cue.name)")
    assert [cues.count(name) for name in ("aid", "wide", "appear", "vanish")] == [2, 1, 1, 0], cues
    page.wait_for_timeout(1300)
    page.screenshot(path=OUT / "listen-rest.jpg", type="jpeg", quality=70)
    page.evaluate("ResolveFlow.finish(true)")
    page.select_option("#listen-round", label="駒の出入り　登場・退場")
    page.evaluate("names.length = notes.length = 0; document.getElementById('listen-start').click()")
    page.wait_for_timeout(2400)
    page.screenshot(path=OUT / "listen-comings.jpg", type="jpeg", quality=70)
    page.wait_for_timeout(5600)
    assert page.evaluate("names") == ["appear", "vanish", "appear"], page.evaluate("names")
    assert page.evaluate("notes.length") == 3


def match(page):
    page.select_option("#listen-round", label="3対3　続く衝突・押し合い・吸収")
    page.wait_for_function("ResolveFlow.reel")
    page.evaluate("ResolveFlow.finish(true)")
    whole(page)


def starts(page):
    """ラウンドの始まりと解決の始まり。押した瞬間に鳴り、待つ間は寄り、結果が届いたら対決へ移る。"""
    page.evaluate(NAMES)
    choose(page, LIVE)
    page.select_option("#listen-round", label="始まり　ROUND N・速度の円・解決開始")
    page.evaluate("names.length = notes.length = titles.length = 0; document.getElementById('listen-start').click()")
    page.wait_for_selector(".opening-title.is-round")
    page.wait_for_timeout(1300)
    speeds = page.evaluate(SPEEDS)
    assert page.evaluate("names") == ["round"] + ["speed"] * speeds and page.evaluate("notes.length") == speeds + 1, page.evaluate("names")
    for n, think in enumerate((1000, 2000, 0)):
        page.wait_for_function("n => names.filter(name => name === 'resolve').length === n", arg=n + 1)
        pressed = page.evaluate("performance.now()")
        if think:
            page.wait_for_timeout(120)
            page.screenshot(path=OUT / f"listen-start-{n}-press.jpg", type="jpeg", quality=70)
            page.wait_for_timeout(500)
            assert page.evaluate("document.querySelector('.replay-count').textContent") == "解決中"
            assert float(page.evaluate("getComputedStyle(document.getElementById('game-map')).scale")) > 1.003, "寄っていない"
            page.screenshot(path=OUT / f"listen-start-{n}-wait.jpg", type="jpeg", quality=70)
        page.wait_for_function("ResolveFlow.reel")
        waited = page.evaluate("performance.now()") - pressed
        page.wait_for_function("['1', 'none'].includes(getComputedStyle(document.getElementById('game-map')).scale)", timeout=1500)
        print(f"計算{think}ms　再生まで{waited:.0f}ms", flush=True)
    page.wait_for_timeout(1000)


RUNS = {"starts": starts, "operate": operate, "whole": whole, "match": match, "moments": moments, "desk": desk, "rest": rest}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", choices=RUNS)
    run = RUNS[parser.parse_args().run]
    ThreadingHTTPServer.request_queue_size = 128  # 既定の5では、一度に読む素材の数に足りず、断られることがある
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--mute-audio"])
        run(opened(browser, f"http://127.0.0.1:{server.server_port}/", errors))
        browser.close()
    assert not errors, "\n".join(errors)
    print("合格")


if __name__ == "__main__":
    main()
