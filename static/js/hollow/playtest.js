(() => {
  const api = '/api/hollow/playtest';
  let room = null;
  let tools = null;

  async function request(path, data) {
    const options = data === undefined ? {} : {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data),
    };
    const response = await fetchWithSession(api + path, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || '試遊の操作に失敗しました。');
    return result;
  }

  function makeTools() {
    const panel = document.createElement('details');
    panel.id = 'hollow-playtest-tools';
    panel.innerHTML = `
      <summary>試遊ツール</summary>
      <div class="hollow-playtest-actions">
        <button type="button" data-tool="save">保存</button>
        <button type="button" data-tool="load">読み込み</button>
        <button type="button" data-tool="note">メモ</button>
      </div>
      <form data-form="save" hidden>
        <label>保存名<input name="name" maxlength="80" placeholder="空欄なら日時と階"></label>
        <button type="submit">保存する</button>
      </form>
      <form data-form="load" hidden>
        <label>保存一覧<select name="name" required></select></label>
        <button type="submit">読み込む</button>
      </form>
      <form data-form="note" hidden>
        <label>種類<select name="kind"><option>UI</option><option>バランス</option><option>不具合</option></select></label>
        <label>指摘<input name="text" required></label>
        <button type="submit">メモを残す</button>
      </form>
      <p role="status"></p>`;

    const status = panel.querySelector('[role="status"]');
    const forms = [...panel.querySelectorAll('form')];
    const select = panel.querySelector('[data-form="load"] select');
    const loadButton = panel.querySelector('[data-form="load"] button');
    let busy = false;

    async function run(action) {
      if (busy) return;
      busy = true;
      panel.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        await action();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        busy = false;
        panel.removeAttribute('aria-busy');
      }
    }

    for (const button of panel.querySelectorAll('[data-tool]')) {
      button.addEventListener('click', () => run(async () => {
        const kind = button.dataset.tool;
        for (const form of forms) form.hidden = form.dataset.form !== kind;
        if (kind === 'load') {
          select.replaceChildren();
          loadButton.disabled = true;
          const {saves} = await request('/saves');
          select.replaceChildren(...saves.map(name => new Option(name, name)));
          loadButton.disabled = saves.length === 0;
          if (!saves.length) status.textContent = '保存はまだありません。';
        }
        panel.querySelector(`[data-form="${kind}"] :is(input, select)`).focus();
      }));
    }

    const paths = {save: '/saves', load: '/load', note: '/notes'};
    for (const form of forms) {
      form.addEventListener('submit', event => {
        event.preventDefault();
        run(async () => {
          const kind = form.dataset.form;
          const {name} = await request(paths[kind], Object.fromEntries(new FormData(form)));
          if (kind === 'note') form.elements.text.value = '';
          status.textContent = kind === 'note' ? `メモを残しました（${name}）` :
            kind === 'load' ? `読み込みました（${name}）` : `保存しました（${name}）`;
        });
      });
    }
    return panel;
  }

  window.HollowPlaytest = {
    configure(roomName) {
      room = roomName || null;
    },
    enter() {
      if (!room || location.hash !== '#hollow-playtest') return false;
      history.replaceState(null, '', '#dungeon');
      joinRoom(room, null, {role: 'Player'});
      return true;
    },
    sync(roomName) {
      if (room && room === roomName) {
        tools ??= makeTools();
        document.getElementById('main-app-container').append(tools);
      } else {
        tools?.remove();
      }
    },
    listen(register) {
      if (!room) return;
      register('hollow_playtest_restored', () => {
        if (currentRoomName !== room || !tools?.isConnected) return;
        // 入室時の読み直しで、戦闘の演出進行やログ履歴も保存した時点に戻す。
        rememberReconnectRoom(room, 'Player');
        location.reload();
      });
    },
  };
})();
