// アプリ本番の盤面（build-board-host.mjs が作る1枚のHTML）を iframe で開き、時刻に合うコマを描かせる部品。
// 段の中身は子の <script type="application/json"> に書く：
//   [{ "plays": [{ "at": 秒, "from": コマ, "to": コマ }], "camera": { "at": 秒, "dur": 秒, "x": 中心, "y": 中心, "zoom": 倍率 } }, …]
// コマは等倍（1秒60コマ）で進む。再生の間と後は止まり、カメラを書かない段は前の段のまま。
egatariParts.define({"name": "battle-board", "version": "1.0.0", "element": "m-battle-board"}, () => {
  const RATE = 60, W = 1280, H = 720, WHOLE = { x: W / 2, y: H / 2, zoom: 1 };
  const ease = x => (x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const length = play => Math.abs(play.to - play.from) / RATE;

  return class extends HTMLElement {
    get shots() { return this._shots ||= JSON.parse(this.querySelector('script').textContent); }
    get from() { return 1; }
    get steps() { return this.shots.length; }

    duration(k) {
      const { plays = [], camera } = this.shots[k - 1] || {};
      return Math.max(0, ...plays.map(play => play.at + length(play)), camera ? camera.at + camera.dur : 0);
    }

    cues() { return null; }

    mount() {
      if (this._frame) return;
      const frame = this._frame = document.createElement('iframe');
      frame.title = this.getAttribute('aria-label');
      frame.tabIndex = -1;
      frame.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;border:0;transform-origin:0 0;pointer-events:none`;
      frame.srcdoc = JSON.parse(document.getElementById('battle-board-host').textContent);
      frame.onload = async () => {
        await frame.contentWindow.Board.ready;
        this._board = frame.contentWindow.Board;
        this._board.draw(this._f ?? 0);
        this.setAttribute('data-ready', '');
      };
      this.append(frame);
    }

    render(k, t) {
      this._f = this.frameAt(k, t);
      this._board?.draw(this._f);
      const { x, y, zoom } = this.cameraAt(k, t);
      const left = clamp(x - W / zoom / 2, 0, W - W / zoom), top = clamp(y - H / zoom / 2, 0, H - H / zoom);
      this._frame.style.transform = `scale(${zoom}) translate(${-left}px,${-top}px)`;
    }

    frameAt(k, t) {
      let f = 0;
      for (const [i, { plays = [] }] of this.shots.slice(0, k).entries()) {
        for (const play of plays) {
          const past = i + 1 < k ? Infinity : t - play.at;
          if (past >= 0) f = play.from + (play.to - play.from) * Math.min(1, past / length(play));
        }
      }
      return f;
    }

    cameraAt(k, t) {
      let now = WHOLE;
      for (const [i, { camera }] of this.shots.slice(0, k).entries()) {
        if (!camera) continue;
        const p = ease(i + 1 < k ? 1 : clamp((t - camera.at) / camera.dur, 0, 1));
        now = Object.fromEntries(['x', 'y', 'zoom'].map(key => [key, now[key] + (camera[key] - now[key]) * p]));
      }
      return now;
    }
  };
});
