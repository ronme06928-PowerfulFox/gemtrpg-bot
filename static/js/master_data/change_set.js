// 変更をまとめたファイルの取り込みと、取り込みの記録（E02「変更の取り込み」）。
(function () {
  const h = window.CatalogGlossary.escape;
  const keyOf = row => `${row.kind}:${row.entry_id}`;
  const time = value => new Date(value).toLocaleString('ja-JP', {dateStyle:'medium', timeStyle:'short'});
  const badge = label => `<span class="cat-badge">${label}</span>`;

  function rowHtml(row, {models, schemas, marks}) {
    const model = models[row.kind];
    const [wasOff, isOff] = row.deprecated;
    const badges = (row.operation === 'new' ? badge('新規') : '') + (wasOff === isOff ? '' : badge(isOff ? '廃止' : '廃止の取り消し'));
    const base = row.before && {payload:row.before, revision:row.revision};
    return `<article class="cat-change-row" data-change-row="${h(keyOf(row))}">
      <input type="checkbox" checked data-change-select="${h(keyOf(row))}" aria-label="${h(row.entry_id)} を取り込む">
      <div class="cat-change-main"><details><summary><span>${h(model.label)}</span> <code class="cat-id">${h(row.entry_id)}</code> <strong>${h(row.name)}</strong> ${badges}<small>${h(row.reason)}</small></summary>
      ${window.CatalogReview.render(model, base, {payload:row.after}, {schemas, marks, fromFile:true})}</details>
      <div class="cat-change-problems"></div></div></article>`;
  }

  function historyHtml(rows, button) {
    return rows.map(row => `<li><div><strong>${h(row.title)}</strong> ${row.undone_at ? badge('取り消し済み') : ''}
      <small>${h(time(row.created_at))} · ${h(row.created_by_name || '削除済みユーザー')} · ${row.entries.length}件</small>
      <details><summary>項目</summary><p>${row.entries.map(entry => `${h(entry.entry_id)} ${h(entry.name)}`).join('、')}</p></details></div>
      ${row.undone_at ? '' : button('この取り込みを取り消す','changes-undo','',`data-change-set="${row.id}"`)}</li>`).join('')
      || '<li class="cat-caption">まだありません。</li>';
  }

  window.CatalogChangeSet = {rowHtml, historyHtml, mount({scene, request, models, button, renderProblems, notice, onPublished}) {
    let source = null, report = null, history = [], view = {};
    let excluded = new Set(), problems = new Map();
    const chosen = () => report.entries.filter(row => !excluded.has(keyOf(row)));
    const chosenPackage = () => ({...source, entries:source.entries.filter(row => !excluded.has(keyOf(row)))});
    const failed = () => chosen().filter(row => Object.keys(problems.get(keyOf(row)).errors).length);

    function takeProblems(result) { for (const row of result.entries) problems.set(keyOf(row), row); }
    function refresh() {
      for (const row of report.entries) {
        const found = problems.get(keyOf(row));
        const off = excluded.has(keyOf(row));
        const element = scene.querySelector(`[data-change-row="${CSS.escape(keyOf(row))}"]`);
        element.classList.toggle('is-off', off);
        element.querySelector('[data-change-select]').checked = !off;
        const list = [...Object.entries(found.errors).map(([field,message]) => ({level:'error',field,message})), ...found.warnings];
        element.querySelector('.cat-change-problems').innerHTML = off || !list.length ? '' : renderProblems(list, models[row.kind]);
      }
      const count = chosen().length, bad = failed().length;
      scene.querySelector('.cat-change-actions').innerHTML =
        `<span role="status">${bad ? `問題が${bad}件あります。` : `${count}件を取り込めます。`}</span>`
        + (bad ? button('問題のある物を外す','changes-drop-failed') : '')
        + button('すべて開く・閉じる','changes-toggle-all')
        + button('ファイルを閉じる','changes-clear')
        + button(`${count}件をまとめて公開`,'changes-confirm','cat-primary',bad || !count ? 'disabled' : '');
    }
    function render() {
      scene.innerHTML = `<section class="cat-changes"><div class="cat-editbar">${button('← 戻る','back')}<strong>変更を取り込む</strong></div><div class="cat-changes-body">`
        + (report
          ? `<h3>${h(report.title)}</h3><p class="cat-description">${h(report.note)}</p><div class="cat-change-list">${report.entries.map(row => rowHtml(row, {models, ...view})).join('')}</div><div class="cat-actions cat-change-actions"></div>`
          : '<label class="cat-field cat-change-file">変更ファイル（JSON）<input type="file" accept=".json,application/json" data-change-file></label><p class="cat-caption">選んだ後に、項目ごとの変更前と変更後を確かめてから公開します。</p>')
        + `<h3>取り込みの記録</h3><ul class="cat-change-history">${historyHtml(history, button)}</ul></div></section>`;
      if (report) refresh();
    }
    async function check() {
      if (chosen().length) takeProblems(await request('previewChanges', chosenPackage()));
      refresh();
    }
    function clear() { source = report = null; excluded = new Set(); problems = new Map(); }

    return {
      async open(options) {
        view = options;
        history = (await request('changeSets')).changes;
        render();
      },
      async onChange(control) {
        if (control.dataset.changeFile !== undefined && control.files[0]) {
          let data;
          try { data = window.CatalogJson.parse(await control.files[0].text()); }
          catch { throw new Error('JSONとして読めないファイルです。'); }
          const result = await request('previewChanges', data);
          clear();
          source = data; report = result; takeProblems(result);
          render();
        } else if (control.dataset.changeSelect) {
          if (control.checked) excluded.delete(control.dataset.changeSelect); else excluded.add(control.dataset.changeSelect);
          await check();
        }
      },
      async onAction(action, control) {
        if (action === 'changes-clear') { clear(); render(); }
        if (action === 'changes-toggle-all') {
          const rows = [...scene.querySelectorAll('.cat-change-main > details')];
          const open = rows.some(row => !row.open);
          rows.forEach(row => { row.open = open; });
        }
        if (action === 'changes-drop-failed') { failed().forEach(row => excluded.add(keyOf(row))); await check(); }
        if (action === 'changes-confirm') {
          const count = chosen().length;
          if (!await window.showAppConfirm(`${count}件をまとめて公開しますか？`, {defaultFocus:'cancel', title:'変更の取り込み', confirmText:'公開する'})) return;
          await request('confirmChanges', chosenPackage());
          clear(); onPublished();
          history = (await request('changeSets')).changes;
          render(); notice(`${count}件を公開しました。`);
        }
        if (action === 'changes-undo') {
          const row = history.find(item => item.id === Number(control.dataset.changeSet));
          if (!await window.showAppConfirm(`「${row.title}」の${row.entries.length}件を、取り込む前の内容に戻しますか？新しく作った項目は廃止にします。`, {defaultFocus:'cancel', title:'取り込みの取り消し', confirmText:'元に戻す'})) return;
          await request('undoChanges', row.id);
          onPublished();
          history = (await request('changeSets')).changes;
          render(); notice('取り込む前の内容に戻しました。');
        }
      },
    };
  }};
})();
