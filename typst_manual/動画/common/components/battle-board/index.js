// アプリ本番の盤面（build-board-host.mjs が作る1枚のHTML）を iframe で開き、時間割どおりに動かす部品。
// 時間割は子の <script type="application/json"> に書く。時刻は全て、部品の始まりからの秒。
//   steps    段の区切り [0, 1段目の終わり, 2段目の終わり, …]（0段目から）
//   scenes   { at, scene }                  盤面の場面（common/board/host.js の SCENES）
//   plays    { at, from, to }               対決のコマ（等倍、1秒60コマ）。飛ばした所は流れない
//   camera   { at, dur, x, y, zoom }        盤面のどこを中心に、何倍で映すか
//   hand・page・arrow・flash { at, dur, to } 手札・大きな札・矢印の出具合（0〜1）
//   fades    { id, in, out, dur }           子の [data-id] を出し入れする（dur は薄れる長さ）
//   lit      { id, in, out }                子の [data-id] に is-lit を付ける
//   marks    { x, y, w, h, in, out }        盤面の場所を囲む赤い枠。カメラに付いて動く
//   phases   { at, n }                      [data-id="phase-n"] に is-now を付ける
//   captions { in, out, role, text }        字幕
egatariParts.define({"name": "battle-board", "version": "2.0.0", "element": "m-battle-board"}, () => {
  const W = 1280, H = 720, FADE = .3, DRAW = .5, SETTLED = 3, NAMES = { expert: '説明役 ひまり', novice: '聞き手 つむぎ' };
  const sat = x => Math.min(1, Math.max(0, x));
  const ease = x => (x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
  const last = (rows, T) => rows.findLast(row => row.at <= T);
  const within = (row, T) => T >= row.in && T < (row.out ?? Infinity);
  /** 前の値から次の値へ、順に動かす。 */
  const follow = (rows, T, value, keys) => rows.filter(row => row.at <= T).reduce((now, row) => {
    const p = ease(sat((T - row.at) / row.dur));
    return Object.fromEntries(keys.map(key => [key, now[key] + (row[key] - now[key]) * p]));
  }, value);

  return class extends HTMLElement {
    get plan() { return this._plan ||= JSON.parse(this.querySelector('script').textContent); }
    get from() { return 1; }
    get steps() { return this.plan.steps.length - 2; }
    duration(k) { return this.plan.steps[k + 1] - this.plan.steps[k]; }
    cues() { return null; }

    mount() {
      if (this._frame) return;
      const frame = this._frame = document.createElement('iframe');
      frame.title = this.getAttribute('aria-label');
      frame.tabIndex = -1;
      frame.srcdoc = JSON.parse(document.getElementById('battle-board-host').textContent);
      frame.onload = async () => {
        await frame.contentWindow.Board.ready;
        this._board = frame.contentWindow.Board;
        this.paint(this._T ?? 0);
        this.setAttribute('data-ready', '');
      };
      this.prepend(frame);
      this._parts = Object.fromEntries([...this.querySelectorAll('[data-id]')].map(el => [el.dataset.id, el]));
      this._marks = this.plan.marks.map(() => this.appendChild(Object.assign(document.createElement('div'), { className: 'board-mark' })));
      this._caption = this.appendChild(Object.assign(document.createElement('div'), { className: 'board-caption' }));
      this._caption.append(document.createElement('b'), document.createElement('span'));
    }

    render(k, t) {
      const { steps } = this.plan;
      this.paint(Math.min(steps[k] + Math.max(0, t), steps[k + 1] - 1e-6));
    }

    /** T 秒の画面にする。look は画面を決める値の全部で、同じなら絵も同じ（書き出しで、止まっている間の撮影を省く）。 */
    paint(T) {
      this._T = T;
      const { plan } = this, scene = last(plan.scenes, T), play = last(plan.plays, T);
      const amount = (name) => follow(plan[name], T, { to: 0 }, ['to']).to;
      const board = {
        scene: scene.scene, t: Math.min(T - scene.at, SETTLED), f: play ? Math.min(play.to, play.from + (T - play.at) * 60) : 0,
        hand: amount('hand'), page: amount('page'), arrow: amount('arrow'), flash: amount('flash'),
      };
      this._board?.draw(board);
      const { x, y, zoom } = follow(plan.camera, T, { x: W / 2, y: H / 2, zoom: 1 }, ['x', 'y', 'zoom']);
      const left = x - W / 2 / zoom, top = y - H / 2 / zoom;
      this._frame.style.transform = `scale(${zoom}) translate(${-left}px,${-top}px)`;

      const shown = {};
      for (const row of plan.fades) shown[row.id] = Math.max(shown[row.id] ?? 0, sat((T - row.in) / (row.dur ?? FADE)) * (1 - sat((T - (row.out ?? Infinity)) / (row.dur ?? FADE))));
      for (const [id, value] of Object.entries(shown)) Object.assign(this._parts[id].style, { opacity: value, visibility: value ? 'visible' : 'hidden' });
      const lit = plan.lit.filter(row => within(row, T)).map(row => row.id);
      for (const { id } of plan.lit) this._parts[id].classList.toggle('is-lit', lit.includes(id));
      const phase = last(plan.phases, T).n;
      [0, 1, 2, 3].forEach(n => this._parts[`phase-${n}`].classList.toggle('is-now', n === phase));
      const drawn = plan.marks.map(row => [ease(sat((T - row.in) / DRAW)), 1 - sat((T - (row.out ?? Infinity)) / FADE)]);
      plan.marks.forEach((row, i) => {
        const [p, out] = drawn[i], grow = (1 - p) * 14;
        Object.assign(this._marks[i].style, { opacity: p * out, visibility: p * out ? 'visible' : 'hidden', left: `${(row.x - left) * zoom - grow}px`, top: `${(row.y - top) * zoom - grow}px`,
          width: `${row.w * zoom + grow * 2}px`, height: `${row.h * zoom + grow * 2}px` });
      });
      const line = plan.captions.find(row => within(row, T)), [name, text] = this._caption.children;
      this._caption.hidden = !line;
      if (line && text.textContent !== line.text) {
        this._caption.dataset.role = line.role;
        name.textContent = NAMES[line.role];
        text.textContent = line.text;
      }
      this.look = JSON.stringify([board, x, y, zoom, shown, lit, phase, drawn, line?.in]);
    }
  };
});
