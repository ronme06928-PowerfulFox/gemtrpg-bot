(function () {
  const models = { glossary: window.CatalogGlossary, buff: window.CatalogBuff, skill: window.CatalogSkill, ...window.CatalogResources };
  const mounts = new Set();
  const h = window.CatalogGlossary.escape;
  const pretty = value => window.CatalogJson.stringify(value);
  const editor = window.CatalogEditor;
  const parts = window.CatalogWorkspaceParts;
  const effectRequests = window.CatalogEffectRequests;
  const nameOf = payload => payload.デフォルト名称 || payload.display_name || payload.name || '名前未入力';
  const button = (label, action, extra = '', attrs = '') => `<button type="button" class="cat-button ${extra}" data-action="${action}" ${attrs}>${label}</button>`;
  const badge = status => status === 'published' ? '' : `<span class="cat-badge" data-status="${h(window.CatalogGlossary.statuses[status])}">${h(window.CatalogGlossary.statuses[status])}</span>`;
  const jsonBlock = payload => `<details class="cat-json"><summary>JSON</summary><pre>${h(pretty(payload))}</pre></details>`;
  const marksOf = payload => Array.isArray(payload.marks) ? payload.marks : [];

  function referenceFold(label, references) {
    const grouped = new Map();
    for (const ref of references) {
      const key = `${ref.kind}:${ref.entry_id}`;
      if (!grouped.has(key)) grouped.set(key, { ...ref, paths: new Set() });
      if (ref.path) grouped.get(key).paths.add(ref.path);
    }
    const links = [...grouped.values()].map(ref => {
      const kind = models[ref.kind]?.label || 'ユニット';
      const label = `${h(kind)} · ${h(ref.entry_id)} ${h(ref.display_name)}`;
      const paths = [...ref.paths].map(h).join('<br>');
      return button(`<span>${label}</span>${paths ? `<span class="cat-caption">${paths}</span>` : ''}`, 'goto', 'cat-reference',
        `data-target-kind="${h(ref.kind)}" data-target="${h(ref.entry_id)}"${ref.domain ? ` data-target-domain="${h(ref.domain)}"` : ''}`);
    }).join('');
    return `<details class="bo-workspace__card cat-fold"><summary>${label}（${grouped.size}件）</summary>${links || '<p class="cat-caption">参照なし</p>'}</details>`;
  }

  function renderProblems(problems = [], model = models.glossary) {
    if (!problems.length) return '<section class="cat-problems" aria-label="検査の問題"><p>問題はありません。</p></section>';
    return `<section class="cat-problems" aria-label="検査の問題">${[['error', 'エラー'], ['warning', '注意']].map(([level, label]) => {
      const rows = problems.filter(problem => problem.level === level);
      return rows.length ? `<div class="cat-problem-group is-${level}"><h4>${label}（${rows.length}件）</h4><ul>${rows.map(problem => `<li>${h(problem.field === 'marks' ? '印' : model.fields.find(field => field[0] === problem.field)?.[1] || problem.field)}：${h(problem.message)}</li>`).join('')}</ul></div>` : '';
    }).join('')}</section>`;
  }

  function mountCatalogWorkspace(container, options = {}) {
    const panel = container;
    let model = models[options.origin?.kind || options.kind || 'glossary'];
    if (!model) throw new Error('未対応の種類です。');
    panel.classList.add('bo-workspace', 'cat-workspace');
    panel.innerHTML = `<header class="bo-workspace__header"><div><h2>マスターデータ</h2></div><div class="bo-workspace__header-actions"><span id="cat-changes-action"></span><span id="cat-request-action"></span><span id="cat-pending-action"></span><a class="cat-button cat-help-link" href="/static/help/master_data.html" target="_blank" rel="noopener">使い方</a>${button('← マスターデータ', 'master-back', '', 'id="cat-skill-return" hidden')}${button('更新', 'refresh')}${options.onClose ? button('閉じる', 'close') : ''}</div></header><div class="cat-message" role="alert" hidden></div><div class="cat-leave-overlay" hidden></div><div class="cat-scene"><p class="cat-empty">読み込み中…</p></div>`;
    const scene = panel.querySelector('.cat-scene');
    const message = panel.querySelector('.cat-message');
    let destroyed = false;
    let textTools = null;
    const infoTools = window.CatalogInfo.mount(panel);
    const power = window.CatalogPower.mount(panel, (payload, params) => request('powerPreview', payload, params));
    let leaveResolve, leaveFocus, nextFocus;
    let inspectionTimer, inspectionToken = 0;
    const leaveOverlay = panel.querySelector('.cat-leave-overlay');
    const listeners = [];
    const changeSets = window.CatalogChangeSet?.mount({scene, request, models, button, renderProblems, notice, onPublished: clearCache});
    async function withChangeSets(task) {
      try { await task(); }
      catch (error) { notice(Object.values(error.errors || {}).join(' / ') || error.message, true); }
    }
    const bulkSelected = new Map();
    const bulkAllowed = () => author() && (!!markLabels() || ['buff','glossary'].includes(state.kind));
    const trail = [...(options.trail || [])];
    function listen(type, handler) { panel.addEventListener(type, handler); listeners.push([type, handler]); }
    const state = { kind: model.kind, catalogs: {}, user: {}, data: { entries: [], drafts: [] }, selected: '', scene: 'browse',
      views: {}, masterKind: 'glossary', overview: {counts:{}}, section: 'body', rawValues: {}, filters: { status: 'published', category: '', search: '' }, busy: false, dirty: false,
      linkQuery: '', linkIndex: -1, linkOpen: false, aliasInput: '',
      listRequest: 0, detailRequest: 0, tab: 'form', errors: {}, payload: {}, jsonText: '' };
    const author = () => !!(state.user.is_app_admin || state.user.is_catalog_author);
    const markLabels = () => state.overview.marks?.kinds.includes(state.kind) ? state.overview.marks.labels : null;
    const markBadges = payload => (state.kind === 'buff' && payload.category ? `<span class="cat-chip">${h(payload.category)}</span>` : '') + Object.entries(markLabels() || {}).filter(([key]) => marksOf(payload).includes(key))
      .map(([key, label]) => `<span class="cat-chip cat-mark" data-catalog-mark="${h(key)}">${h(label)}</span>`).join('');
    const rows = () => model.rows(state.data);
    const selected = () => rows().find(row => row.key === state.selected);
    const entry = id => state.data.entries.find(row => row.entry_id === id);
    const alive = () => !destroyed && panel.isConnected;
    async function request(operation, ...args) {
      if (!alive()) throw new Error('画面は閉じられました。');
      const result = await window.CatalogApi[operation](...args);
      if (!alive()) throw new Error('画面は閉じられました。');
      return result;
    }
    // PR60-19：一度読んだ一覧・件数・スキーマ・履歴は持っておき、知らせ・自分の操作・「更新」のときだけ読み直す。
    let cache = { lists: {}, overview: null, schemas: null, meta: {} };
    function remember(holder, key, make) {
      if (holder[key]) return holder[key];
      const pending = make().catch(error => { if (holder[key] === pending) delete holder[key]; throw error; });
      holder[key] = pending;
      return pending;
    }
    const requestCache = {};
    const requestView = {filter:'active', rows:[], schemas:{}};
    const cachedRequests = () => remember(requestCache, 'list', async () => (await request('effectRequests')).requests);
    const cachedList = kind => remember(cache.lists, kind, () => request('list', kind));
    const cachedOverview = () => remember(cache, 'overview', () => request('overview'));
    const cachedSchemas = () => remember(cache, 'schemas', () => request('effectSchemas'));
    function invalidate(kind) {
      if (kind === 'skill') power.clear();
      delete cache.lists[kind]; cache.overview = null; delete cache.textReferences;
      cache.meta = {};
    }
    function clearCache() { power.clear(); cache = { lists: {}, overview: null, schemas: null, meta: {} }; state.catalogs = {}; }
    const showNotice = parts?.notice(message, button('×', 'dismiss-notice', '', 'aria-label="知らせを閉じる"'));
    function notice(value = '', error = false) {
      if (alive()) showNotice?.(value, error);
    }
    function showErrors(error) {
      state.errors = error.errors || state.errors;
      notice([error.message, ...Object.entries(state.errors).map(([key, reason]) => `${model.fields.find(field => field[0] === key.replace(/^input:/, ''))?.[1] || key}：${reason}`)].join(' / '), true);
      for (const [key] of model.fields) {
        const target = panel.querySelector(`#cat-error-${key}`);
        if (target) target.textContent = state.errors[`input:${key}`] || state.errors[key] || '';
      }
      markSections();
    }
    function busy(value) {
      state.busy = value;
      panel.setAttribute('aria-busy', String(value));
      panel.querySelectorAll('button,input,textarea,select').forEach(control => {
        if (value) { control.dataset.catWasDisabled = String(control.disabled); control.disabled = true; }
        else if ('catWasDisabled' in control.dataset) { control.disabled = control.dataset.catWasDisabled === 'true'; delete control.dataset.catWasDisabled; }
      });
    }
    async function run(task) {
      if (state.busy) return;
      notice(); busy(true);
      try { await task(); } catch (error) { if (alive()) showErrors(error); }
      finally {
        if (alive()) { busy(false); if (leaveFocus?.isConnected) leaveFocus.focus(); }
        if (alive() && nextFocus) panel.querySelector(nextFocus)?.focus();
        nextFocus = null; leaveFocus = null;
      }
    }
    async function prepareSkill(token) {
      if (state.kind !== 'skill') return;
      const kind = state.kind;
      const [schemas, buffs, glossary, summons, passives] = await Promise.all([cachedSchemas(), cachedList('buff'), cachedList('glossary'), cachedList('summon'), cachedList('passive')]);
      if (!alive() || state.kind !== kind || token !== state.listRequest) return;
      state.schemas = schemas;
      state.catalogs.glossary = glossary;
      const references = {};
      for (const [key, data] of [['buff', buffs], ['glossary', glossary], ['skill', state.data], ['summon', summons], ['passive', passives]]) references[key] = data.entries.filter(row=>!row.deprecated).map(row => ({id:row.entry_id,name:nameOf(row.payload)}));
      references.state = [...['FP','MP','HP'].map(name=>({id:name,name})),...glossary.entries.filter(row=>!row.deprecated && row.payload.category === '状態異常').map(row=>({id:row.payload.display_name,name:row.payload.display_name}))];
      references.tags = state.data.manual_tag_options || [];
      state.textReferences = {
        buff_refs: buffs.entries.map(row=>({id:row.entry_id,name:row.payload.name})),
        glossary_refs: glossary.entries.map(row=>({id:row.entry_id,...row.payload})),
        skill_refs: state.data.entries.map(row=>({id:row.entry_id,name:row.payload.デフォルト名称})),
        summon_refs: summons.entries.filter(row=>!row.deprecated).map(row=>({id:row.entry_id,...row.payload})),
      };
      model.configure(schemas, references);
    }
    async function load(fromNotice = false, destination = null) {
      if (fromNotice) clearCache();
      const token = ++state.listRequest;
      const previous = selected();
      const kind = state.kind;
      const [data, terms, skills, passives, overview] = await Promise.all([cachedList(kind),
        !['glossary','skill'].includes(kind) ? cachedList('glossary') : null,
        kind === 'summon' ? cachedList('skill') : null,
        kind === 'summon' ? cachedList('passive') : null, cachedOverview()]);
      if (!alive() || token !== state.listRequest || kind !== state.kind) return;
      state.overview = overview;
      state.data = data; state.catalogs[kind] = data;
      if (terms) state.catalogs.glossary = terms;
      if (skills) state.catalogs.skill = skills;
      if (passives) state.catalogs.passive = passives;
      if (kind === 'skill') { await prepareSkill(token); if (!alive() || token !== state.listRequest || kind !== state.kind) return; }
      renderRequestCount();
      panel.querySelector('#cat-changes-action').innerHTML = state.user.is_app_admin ? button('変更を取り込む', 'changes') : '';
      panel.querySelector('#cat-pending-action').innerHTML = state.user.is_app_admin ? button(`承認待ち ${overview.pending.length}件`, 'pending') : '';
      if (destination) {
        const target = rows().find(row => row.key === (destination.key || `entry:${destination.id}`))
          || rows().find(row => !row.isDraft && row.target_id === destination.id);
        if (target) {
          state.selected = target.key;
          state.filters = { status: target.status, category: kind === 'skill' ? target.target_id.split('-')[0] : '', search: '' };
        } else {
          notice('リンク先の項目が見つかりません。', true);
        }
      } else if (!selected() && previous?.isDraft && entry(previous.target_id)) {
        const published = entry(previous.target_id);
        state.selected = `entry:${previous.target_id}`;
        state.filters.status = published.deprecated ? 'deprecated' : 'published';
        if (!model.filter(rows().filter(row => row.key === state.selected), state.filters).length) {
          state.filters.category = ''; state.filters.search = '';
          state.filters.tag = '';
        }
      }
      if (state.scene === 'browse') renderBrowse();
      else if (state.scene === 'pending') renderPending();
      else if (fromNotice && state.scene === 'edit') {
        mountTextTools(); renderPreview();
        notice('公開データが更新されました。入力はそのまま残しています。');
      }
    }
    function header(skill = state.kind === 'skill') {
      panel.querySelector('.bo-workspace__header h2').textContent = skill ? 'スキル' : 'マスターデータ';
      panel.querySelector('#cat-skill-return').hidden = !skill;
    }
    function toolbar() {
      const counts = state.overview.counts[state.kind] || {};
      const statuses = ['published','deprecated',...(author() ? ['draft','pending','rejected'] : [])];
      const category = state.kind === 'skill' ? ''
        : model.categories.length ? `<label class="cat-field"><span class="cat-visually-hidden">分類</span><select data-filter="category"><option value="">すべての分類</option>${model.categories.map(value=>`<option ${state.filters.category === value ? 'selected' : ''}>${h(value)}</option>`).join('')}</select></label>` : '';
      const labels = markLabels();
      const marks = labels ? `<label class="cat-field"><span class="cat-visually-hidden">印</span><select data-filter="mark"><option value="">すべての印</option>${Object.entries(labels).map(([key,label])=>`<option value="${h(key)}" ${state.filters.mark === key ? 'selected' : ''}>${h(label)}</option>`).join('')}</select></label>` : '';
      const tags = state.kind === 'skill' ? '<div class="cat-field"><select data-filter="tag" aria-label="タグ"></select></div>' : '';
      const tabs = state.kind === 'skill' ? '' : `<nav class="cat-kind-tabs" aria-label="種類">${Object.values(models).filter(Boolean).map(definition=>{
        const tally = state.overview.counts[definition.kind] || {};
        const extra = author() ? [['draft','下書き'],['pending','承認待ち']].filter(([key])=>tally[key]).map(([key,label])=>`<span class="cat-tab-count" data-count="${key}">${label}${tally[key]}</span>`).join('') : '';
        return `<button type="button" data-kind="${definition.kind}" aria-pressed="${state.kind === definition.kind}">${definition.label} <strong>${tally.published || 0}</strong>${extra}</button>`;
      }).join('')}</nav>`;
      return `${tabs}<div class="cat-filters"><label class="cat-field cat-search"><span class="cat-visually-hidden">探す</span><input type="search" data-filter="search" value="${h(state.filters.search)}" placeholder="ID・名前・説明"></label><nav class="cat-statuses" aria-label="状態">${statuses.map(status=>`<button type="button" data-status="${status}" class="${state.filters.status === status ? 'is-active' : ''}" aria-pressed="${state.filters.status === status}">${model.statuses[status]} ${counts[status] || 0}</button>`).join('')}</nav>${category}${marks}${tags}${author() ? button('＋新しく作る','new') : ''}</div>`;
    }
    function renderBrowse() {
      header();
      infoTools.close(); textTools?.destroy(); textTools = null;
      const categoryButton = (prefix, label) => `<button type="button" data-skill-category="${prefix}" aria-pressed="${state.filters.category === prefix}"><span>${prefix ? `<code>${prefix}</code> ` : ''}${h(label)}</span><span class="cat-nav-count"></span></button>`;
      const categories = state.kind !== 'skill' ? '' : `<nav class="cat-skill-categories" aria-label="スキルのカテゴリ">${categoryButton('', 'すべてのカテゴリ')}${model.groups.map(([group,items])=>`<section><h3>${h(group)}</h3>${items.map(([prefix,label])=>categoryButton(prefix, label)).join('')}</section>`).join('')}</nav>`;
      scene.innerHTML = `<div class="cat-browser ${state.kind === 'skill' ? 'is-skill' : ''}">${state.kind === 'skill' ? `<div class="cat-skill-layout">${categories}<div class="cat-skill-main">` : ''}${toolbar()}${bulkAllowed() ? `<div class="cat-bulk-toolbar">${button('表示中をすべて選ぶ','bulk-all')}${button('選択を解除','bulk-clear')}${button(`まとめて付ける（${bulkSelected.size}件）`,'bulk-open', '', bulkSelected.size ? '' : 'disabled')}</div>` : ''}<div class="bo-workspace__body"><section class="bo-workspace__list-pane" aria-label="${model.label}一覧"><div class="cat-list-heading"><h3>${model.label}</h3><span class="cat-caption" id="cat-list-count"></span></div><div id="cat-records" class="bo-workspace__record-list"></div></section><aside id="cat-detail" class="bo-workspace__detail-pane" aria-label="選択した${model.label}の詳細"></aside></div>${state.kind === 'skill' ? '</div></div>' : ''}</div>`;
      renderList();
    }
    function renderPending() {
      header(false);
      infoTools.close(); textTools?.destroy(); textTools = null; state.scene = 'pending';
      scene.innerHTML = `<section class="cat-pending"><div class="cat-editbar">${button('← 戻る','back')}<h3>承認待ち（すべての種類）</h3></div><div class="cat-pending-list">${(state.overview.pending || []).map(row=>`<button type="button" class="bo-workspace__record" data-ui-kind="${h(row.kind)}" data-ui-skill-prefix="${row.kind === 'skill' ? h(row.target_id.split('-')[0]) : ''}" data-pending-id="${row.id}" data-pending-kind="${h(row.kind)}"><strong>${h(models[row.kind].label)} · ${h(row.target_id)} ${h(nameOf(row.payload))}</strong><span>${h(row.created_by_name || '削除済みユーザー')}</span></button>`).join('') || '<p class="cat-empty">承認待ちはありません。</p>'}</div></section>`;
    }
    function renderList() {
      const {mark, tag} = state.filters;
      const visibleRows = rows().filter(row => !mark || marksOf(row.payload).includes(mark));
      const filtered = model.filter(visibleRows, state.filters);
      if (state.kind === 'skill') {
        const tagFilter = panel.querySelector('[data-filter="tag"]');
        const candidates = model.filter(visibleRows, {...state.filters, tag: ''});
        const tags = [...new Set(candidates.flatMap(model.rowTags))].sort((left, right) => left.localeCompare(right, 'ja'));
        // 絞り込み中のタグが他の条件で0件になっても、選択と件数は残す。
        tagFilter.innerHTML = '<option value="">すべてのタグ</option>'
          + (tag && !tags.includes(tag) ? `<option value="${h(tag)}" disabled>${h(tag)}</option>` : '')
          + tags.map(name => `<option value="${h(name)}">${h(name)}</option>`).join('');
        tagFilter.value = tag || '';
        for (const control of panel.querySelectorAll('[data-skill-category]')) {
          control.querySelector('.cat-nav-count').textContent =
            model.filter(visibleRows, {...state.filters, category: control.dataset.skillCategory}).length;
        }
      }
      if (!filtered.some(row => row.key === state.selected)) state.selected = filtered[0]?.key || '';
      panel.querySelector('#cat-list-count').textContent = `${filtered.length}件`;
      panel.querySelector('#cat-records').innerHTML = filtered.length ? filtered.map(row => `<div class="cat-selectable-record">${bulkAllowed() && !row.isDraft ? `<input type="checkbox" data-bulk-select="${h(row.target_id)}" aria-label="${h(row.target_id)} を選ぶ" ${bulkSelected.has(row.target_id) ? 'checked' : ''}>` : ''}<button type="button" class="bo-workspace__record ${row.key === state.selected ? 'is-selected' : ''}" data-ui-kind="${state.kind}" data-ui-skill-prefix="${state.kind === 'skill' ? h(row.target_id.split('-')[0]) : ''}" data-record="${h(row.key)}" aria-pressed="${row.key === state.selected}"><div class="cat-record-top"><code class="cat-id">${h(row.target_id)}</code><strong class="bo-workspace__record-title">${h(nameOf(row.payload))}</strong>${badge(row.status)}</div><span class="cat-record-line">${markBadges(row.payload)}<span class="cat-caption">${h(model.recordMeta(row.payload))}</span> ${h(model.recordDescription(row.payload) || '説明未入力')}</span></button></div>`).join('') : `<p class="cat-empty">条件に一致する${model.label}はありません。</p>`;
      renderDetail();
    }
    function links(payload) {
      const values = Array.isArray(payload.links) ? payload.links : [];
      return values.length ? values.map(id => {
        const target = rows().find(row => row.target_id === id);
        return button(`${h(id)} ${h(target?.payload.display_name || '未登録')}`, 'goto', 'cat-reference',
          `data-target="${h(id)}" data-target-key="${h(target?.key || '')}" ${target ? '' : 'disabled'}`);
      }).join('') : '<p class="cat-caption">リンクなし</p>';
    }
    function powerCard(payload, id, key = null) {
      return state.kind === 'skill' ? power.render(payload, model.palette(payload, id), key, state.schemas) : '';
    }
    function renderDetail() {
      const target = panel.querySelector('#cat-detail');
      const row = selected();
      const token = ++state.detailRequest;
      const detailKind = state.kind;
      if (!row) { target.innerHTML = `<p class="cat-empty">${model.label}を選んでください。</p>`; return; }
      const actions = [];
      if (row.isDraft) {
        if (model.canEdit(row, state.user)) actions.push(button('編集', 'edit', 'cat-primary'));
        if (model.canManageDraft(row, state.user)) actions.push(button('取り下げ', 'withdraw', 'cat-danger'));
        if (state.user.is_app_admin && row.status === 'pending') actions.push(button('差分を確認', 'review', 'cat-primary'));
      } else {
        if (author()) actions.push(button('編集', 'edit', 'cat-primary'));

      }
      const previous = trail.at(-1);
      target.innerHTML = `${previous ? button(`← ${h(previous.name)}`, 'reference-back', 'cat-reference-back') : ''}<div class="cat-detail-head"><div class="cat-detail-title"><code class="cat-id">${h(row.target_id)}</code><h3>${h(nameOf(row.payload))}</h3><div>${markBadges(row.payload)}${badge(row.status)} <span class="cat-caption">${row.isDraft ? `作成：${h(row.created_by_name || '削除済みユーザー')} / 元の版：${row.base_revision ?? '新規'}` : `版 ${row.revision} / 更新：${h(row.updated_by_name || '初回取り込み')}`}</span></div></div>
        <div class="cat-actions">${actions.join('')}${!row.isDraft ? model.externalLink(row.target_id) : ''}</div></div>${row.isDraft ? '<div id="cat-request-links"></div>' : ''}${row.reject_reason ? `<p class="cat-callout">却下の理由：${h(row.reject_reason)}</p>` : ''}${model.detail(row.payload, { links, textReferences: state.textReferences, power: powerCard(row.payload, row.target_id, row.isDraft ? JSON.stringify(['skill', row.target_id, row.base_revision, row.payload]) : `skill:${row.target_id}:${row.revision}`), entryId: row.target_id, effectTags: row.effect_tags, skillEntries: state.catalogs.skill?.entries || [] })}${jsonBlock(row.payload)}<div id="cat-metadata"><p class="cat-caption">履歴・参照箇所を読み込み中…</p></div>${!row.isDraft && state.user.is_app_admin ? `<section class="cat-other-actions"><h4>その他の操作</h4>${button(row.deprecated ? '廃止を取り消す' : '廃止', 'deprecate', 'cat-danger')}</section>` : ''}`;
      if (row.isDraft) showRequestLinks(row.id);
      const published = entry(row.target_id);
      if (!published) { target.querySelector('#cat-metadata').innerHTML = '<p class="cat-caption">新規の下書きです。公開後に履歴が残ります。</p>'; return; }
      remember(cache.meta, `${state.kind}:${row.target_id}`, () => Promise.all([request('history', state.kind, row.target_id), request('references', state.kind, row.target_id)])).then(([history, references]) => {
        if (!alive() || token !== state.detailRequest || detailKind !== state.kind || state.scene !== 'browse') return;
        const area = panel.querySelector('#cat-metadata');
        area.innerHTML = `${referenceFold('参照している物', references.outgoing || [])}${referenceFold('使われている所', references.references)}<details class="bo-workspace__card cat-fold"><summary>履歴（${history.history.length}版）</summary>${parts.history(history.history, {revision: published.revision, restore: state.user.is_app_admin,
          button: (label, action, attrs) => button(label, action, '', attrs)})}</details>`;
      }).catch(error => { if (alive() && token === state.detailRequest && state.scene === 'browse') panel.querySelector('#cat-metadata').textContent = error.message; });
    }
    function rememberDraft(draft) {
      state.data.drafts = [...(state.data.drafts || []).filter(row => row.id !== draft.id), draft];
      state.selected = `draft:${draft.id}`;
      state.filters.status = draft.status;
      if (!model.filter(model.rows({ drafts: [draft] }), {...state.filters, tag: ''}).length) { state.filters.category = ''; state.filters.search = ''; }
    }
    async function startEdit(row) {
      const existing = row?.isDraft ? row : row && state.data.drafts.find(draft => draft.target_id === row.target_id);
      if (existing) rememberDraft(existing);
      if (existing && !model.canEdit(existing, state.user)) {
        if (state.user.is_app_admin && existing.status === 'pending') return startReview(existing);
        renderBrowse();
        notice('既存の下書きは作成者か管理者のみ編集できます。承認待ちは編集できません。'); return;
      }
      const draft = existing || { target_id: row?.target_id, id_prefix: state.filters.category,
        payload: row?.payload || {}, base_revision: row?.revision ?? null, status: 'published' };
      state.edit = draft;
      state.payload = window.CatalogJson.clone(draft.payload);
      if (!Object.keys(state.payload).length) {
        state.payload = model.defaults();
        if (state.kind === 'skill') state.payload.分類 = draft.id_prefix?.startsWith('M') ? '魔法' : ['B','C'].includes(draft.id_prefix) ? '補助' : draft.id_prefix === 'D' ? '防御' : '物理';
      }
      state.effectTagInspection = {rule: effectTagRule(), tags: existing?.effect_tags ?? row?.effect_tags ?? []};
      state.jsonText = editor.jsonText(state.kind,state.payload);
      state.effectText = pretty(state.payload.effect ?? {});
      state.linkQuery = ''; state.linkIndex = -1; state.linkOpen = false; state.aliasInput = ''; state.tagInput = '';
      state.writerOpen = false; state.textReady = false; state.textResult = null; state.textTags = Array.isArray(state.payload.特記処理?.tags) ? state.payload.特記処理.tags.join(', ') : '';
      state.section = editor.sections(model)[0][0]; state.tab = state.section === 'json' ? 'json' : 'form'; state.rawValues = {}; state.bonusOperation = 'FIXED'; state.skillTagInput = ''; state.scene = 'edit'; state.dirty = false; state.errors = {};
      renderEditor();
    }
    function renderEditor() {
      header();
      scene.innerHTML = `<div class="cat-editor"><div class="cat-editbar">${button('← 戻る','back')}<strong>${h(state.edit.target_id || '新規')} ${h(nameOf(state.payload))}</strong>${badge(state.edit.status)}<span id="cat-dirty-badge" class="cat-badge" data-status="編集中" hidden>編集中・未保存</span><div id="cat-request-links"></div></div><div class="cat-edit-grid" data-preview="${state.section === 'preview'}"><div id="cat-toc">${editor.navigation(model,state.section,state.errors)}</div><section class="cat-edit-input" aria-label="入力"><div id="cat-input-content"></div></section><aside id="cat-preview" class="cat-edit-preview" aria-label="${model.label}のプレビュー"></aside></div><footer class="cat-footer"><div class="cat-footer-left"><small id="cat-dirty-note" hidden>● 保存していない変更があります</small>${state.edit.id ? `<details class="cat-more"><summary>その他 ▾</summary><div>${button('取り下げ','withdraw','cat-danger')}</div></details>` : ''}</div>${button('下書きを保存','save')}${button('承認を申請','submit','cat-primary')}</footer></div>`;
      renderInput(); renderPreview();
      showRequestLinks(state.edit.id);
    }
    function markSections() {
      if (state.scene === 'edit') panel.querySelector('#cat-toc').innerHTML = editor.navigation(model,state.section,state.errors);
    }
    function mountTextTools() {
      infoTools.close(); textTools?.destroy(); textTools = null;
      if (state.scene !== 'edit') return;
      textTools = window.CatalogTextTools.mount(panel.querySelector('#cat-input-content'), {
        entries: state.catalogs.glossary?.entries || [], currentId: state.kind === 'glossary' ? state.edit.target_id : '',
      });
    }
    function renderInput() {
      infoTools.close();
      infoTools.close(); textTools?.destroy(); textTools = null;
      const resource = ['buff','item','passive','radiance'].includes(state.kind);
      const examples = resource ? editor.exampleButtons(state.data.entries) : '';
      const jsonHelp = state.tab === 'json' && state.kind === 'skill' ? window.CatalogSkillTextHelp.render(state.textReferences,{jsonOnly:true}) : '';
      const requestEntry = author() && effectRequests?.kinds[state.kind] && state.section === 'effects'
        ? '<p class="cat-request-entry">作りたい効果がタイプに無いときは <button type="button" class="cat-link" data-action="request-from-effects">リクエストを出す</button></p>' : '';
      panel.querySelector('#cat-input-content').innerHTML = requestEntry + (state.section === 'preview' ? '<p class="cat-caption cat-wide-preview">右にプレビューを表示しています。</p>'
        : state.tab === 'text' ? window.CatalogSkillText.renderForm(state.payload,state.textTags,state.textResult,state.textReferences)
        : state.tab === 'json' ? `<h3>JSON</h3><label class="cat-field">${model.label}のJSON<textarea id="cat-json-input" class="cat-source" spellcheck="false">${h(state.jsonText)}</textarea></label><p class="cat-caption">${h(model.jsonHint)}</p>${button('JSONをコピー','copy-json')}${examples}${jsonHelp}`
        : resource && state.section === 'effects' ? `<h3>効果</h3>${button('JSONで編集','open-json')}${examples}`
        : `<div class="cat-field-grid">${model.form(state.payload,state.errors,{section:state.section,entries:state.data.entries,linkQuery:state.linkQuery,aliasInput:state.aliasInput,tagInput:state.tagInput,published:state.edit.base_revision != null,effectText:state.effectText,skillTagInput:state.skillTagInput,effectTags:currentEffectTags(),bonusOperation:state.bonusOperation,passiveEntries:state.catalogs.passive?.entries})}${markFields()}</div>`);
      for (const [selector,value] of Object.entries(state.rawValues)) { const node = panel.querySelector(selector); if (node) node.value = value; }
      if (state.tab === 'form') renderCandidates();
      mountTextTools();
      renderWriting();
    }
    function markFields() {
      const labels = markLabels();
      if (state.section !== 'body' || !labels) return '';
      const invalid = 'marks' in state.payload && !Array.isArray(state.payload.marks);
      const enemy = state.kind === 'skill'
        ? (state.edit.target_id || state.edit.id_prefix || '').startsWith('E')
        : marksOf(state.payload).includes('enemy');
      const boxes = Object.entries(labels).filter(([key]) =>
        (key !== 'known' || enemy) && (state.kind !== 'skill' || key !== 'enemy'))
        .map(([key,label]) => `<label><input type="checkbox" data-mark="${h(key)}" ${marksOf(state.payload).includes(key) ? 'checked' : ''} ${invalid ? 'disabled' : ''}> ${h(label)}</label>`).join('');
      return `<fieldset class="cat-array-field cat-field-wide"><legend>印</legend><div class="cat-mark-options">${boxes}</div>${invalid ? '<p class="cat-field-error">JSONの節で印を配列に直してください。</p>' : ''}</fieldset>`;
    }
    function renderWriting() {
      if (state.kind !== 'skill' || state.section !== 'description' || !state.textReferences) return;
      const text = window.CatalogSkillText;
      const payload = state.payload;
      const parsed = text.readPayload(text.createReader(state.textReferences),payload);
      const rule = payload.特記処理 || {};
      const saved = window.CatalogSkillEffects.object(rule) ? {schema:'skill_json_rule_v2',...rule} : rule;
      const mismatch = !parsed.errors.length && !text.sameMeaning(saved,parsed.rule);
      const area = panel.querySelector('#cat-writing-result');
      area.innerHTML = (mismatch ? '<p class="cat-callout cat-writer-mismatch">文章と効果の設定が食い違っています。文章を読み取った効果が、「効果」の節の設定と同じ意味になりません。</p>' : '');
      if (state.writerOpen) {
        const writer = text.createWriter(state.textReferences);
        area.innerHTML += text.renderComparison(payload,writer.write(payload),writer.plain,state.schemas || {});
      }
    }

    function takeWrittenText(field) {
      const text = window.CatalogSkillText;
      const writer = text.createWriter(state.textReferences);
      const generated = writer.write(state.payload);
      const keys = text.textFields.filter(key=>(field === 'all' || field === key) && !text.alikeText(state.payload[key],generated[key],writer.plain));
      for (const key of keys) {
        state.payload[key] = generated[key];
        panel.querySelector('#cat-field-'+key).value = generated[key];
        delete state.errors['input:'+key];
        delete state.errors[key];
        panel.querySelector('#cat-error-'+key).textContent = '';
      }
      if (keys.length) {
        state.dirty = true;
        state.textResult = null;
        state.jsonText = pretty(state.payload);
        renderPreview();
      }
      renderWriting();
      nextFocus = '[data-action="writer-close"]';
    }

    async function selectSection(section) {
      if (!editor.sections(model).some(([key])=>key === section)) return;
      if (state.tab === 'json' && section !== 'json') syncJSON();
      if (section === 'text' && !state.textReady) { const refs = await remember(cache, 'textReferences', () => request('textReferences')); state.textReferences = {...state.textReferences,...refs}; state.textReady = true; }
      if (section === 'json' && state.tab !== 'json') { state.jsonText = editor.jsonText(state.kind,state.payload); state.jsonChanged = false; }
      state.section = section; state.tab = section === 'json' || section === 'text' ? section : 'form';
      nextFocus = `.cat-toc [data-section="${section}"]`;
      renderEditor();
    }
    function candidates() {
      return model.linkCandidates(state.data.entries, state.edit.target_id,
        Array.isArray(state.payload.links) ? state.payload.links : [], state.linkQuery);
    }
    function renderCandidates() {
      if (state.scene !== 'edit' || state.tab !== 'form' || !model.fields.some(([key]) => key === 'links')) return;
      const input = panel.querySelector('#cat-link-search');
      const list = panel.querySelector('#cat-link-candidates');
      if (!input || !list) return;
      const options = candidates();
      if (state.linkIndex >= options.length) state.linkIndex = -1;
      list.hidden = !state.linkOpen || input.disabled;
      list.innerHTML = list.hidden ? '' : model.candidateButtons(options, state.linkIndex);
      input.setAttribute('aria-expanded', String(!list.hidden));
      if (!list.hidden && options[state.linkIndex]) input.setAttribute('aria-activedescendant', `cat-link-option-${state.linkIndex}`);
      else input.removeAttribute('aria-activedescendant');
    }
    function updateArray(key, values) {
      try {
        const parsed = model.parseField(key, values);
        if (pretty(parsed) !== pretty(state.payload[key])) {
          state.payload[key] = parsed; state.dirty = true; state.jsonText = pretty(state.payload);
        }
        delete state.errors[`input:${key}`]; delete state.errors[key];
        panel.querySelector(`#cat-error-${key}`).textContent = '';
        panel.querySelector(`#cat-${key}-chips`).innerHTML = model.chips(key, parsed, state.data.entries);
        renderCandidates(); renderPreview();
      } catch (error) {
        state.errors[`input:${key}`] = error.message;
        panel.querySelector(`#cat-error-${key}`).textContent = error.message;
      }
    }
    function setHiddenPassives(rows, refreshInput = false) {
      state.payload.hidden_passives = rows;
      state.dirty = true;
      state.jsonText = pretty(state.payload);
      if (refreshInput) renderInput();
      renderPreview();
    }
    function addLink(id) {
      if (!candidates().some(row => row.entry_id === id)) return;
      state.linkQuery = ''; state.linkIndex = -1;
      panel.querySelector('#cat-link-search').value = '';
      updateArray('links', model.addItem(state.payload.links ?? [], id));
      panel.querySelector('#cat-link-search').focus();
    }
    function addTag() {
      updateArray('granted_tag_ids', model.addItem(state.payload.granted_tag_ids ?? [], state.tagInput));
      state.tagInput = '';
      panel.querySelector('#cat-granted-tag-input').value = '';
      panel.querySelector('#cat-granted-tag-input').focus();
    }
    function addAlias() {
      updateArray('synonyms', model.addItem(state.payload.synonyms ?? [], state.aliasInput));
      state.aliasInput = '';
      panel.querySelector('#cat-synonym-input').value = '';
      panel.querySelector('#cat-synonym-input').focus();
    }
    function effectTagRule() { return JSON.stringify(state.payload.特記処理 ?? {}); }
    function currentEffectTags() {
      return state.kind === 'skill' && state.effectTagInspection?.rule === effectTagRule() ? state.effectTagInspection.tags : undefined;
    }
    function updateEffectTagChips(tags) {
      if (state.kind !== 'skill') return;
      const chips = model.effectTagChips(tags);
      for (const node of panel.querySelectorAll('[data-skill-effect-tags]')) {
        if (node.innerHTML !== chips) node.innerHTML = chips;
      }
    }
    function renderPreview() {
      infoTools.close();
      syncDirtyStatus();
      const payload = state.payload;
      const preview = panel.querySelector('#cat-preview');
      if (!preview) return;
      markSections();
      const live = state.overview.marks && (state.kind === 'skill' || markLabels());
      const problems = renderProblems(state.edit.problems, model);
      preview.innerHTML = (live ? `<div id="cat-live-problems">${problems}</div>` : problems + (state.dirty ? '<p class="cat-caption">入力を変更しました。保存すると検査結果が更新されます。</p>' : ''))
        + model.preview(payload, { links, textReferences: state.textReferences, power: powerCard(payload, state.edit.target_id), entryId: state.edit.target_id, effectTags: currentEffectTags(), skillEntries: state.catalogs.skill?.entries || [] });
      updateEffectTagChips(currentEffectTags());
      if (live) inspectPreview();
    }
    function inspectPreview() {
      clearTimeout(inspectionTimer);
      const token = ++inspectionToken;
      const { edit, kind, payload } = state;
      const output = panel.querySelector('#cat-live-problems');
      if (Object.keys(state.errors).some(key => key.startsWith('input:'))) {
        output.innerHTML = '<p class="cat-caption">入力欄の誤りを直すと検査できます。</p>';
        updateEffectTagChips(null);
        return;
      }
      const isCurrent = () => alive() && state.scene === 'edit' && state.edit === edit && token === inspectionToken;
      inspectionTimer = setTimeout(async () => {
        if (!isCurrent()) return;
        try {
          const {problems, effect_tags} = await request('inspect', kind, payload, edit.target_id, edit.id_prefix);
          if (!isCurrent()) return;
          output.innerHTML = renderProblems(problems, model);
          if (kind === 'skill') state.effectTagInspection = {rule: effectTagRule(), tags: effect_tags};
          updateEffectTagChips(effect_tags);
        } catch (error) {
          if (!isCurrent()) return;
          output.textContent = `検査結果を読み込めませんでした。${error.message}`;
          updateEffectTagChips(null);
        }
      }, 250);
    }
    function syncJSON() {
      if (state.tab !== 'json') return;
      const payload = model.parseJSON(state.jsonText);
      model.validatePayload(payload, state.edit);
      state.payload = payload;
      if (state.jsonChanged) { state.rawValues = {}; state.errors = {}; state.jsonChanged = false; }
      state.effectText = pretty(payload.effect ?? {});
    }
    function syncDirtyStatus() {
      for (const selector of ['#cat-dirty-badge', '#cat-dirty-note']) {
        const node = panel.querySelector(selector);
        if (node) node.hidden = !state.dirty;
      }
    }
    async function save(submit) {
      syncJSON();
      model.validatePayload(state.payload, state.edit);
      if (Object.keys(state.errors).some(key => key.startsWith('input:'))) throw new Error('入力欄のエラーを直してください。');
      if (!state.edit.id) {
        const created = await request('create', state.kind, state.edit.base_revision == null ? undefined : state.edit.target_id, state.edit.id_prefix);
        invalidate(state.kind);
        if (created.created_by !== state.user.user_id || !model.canEdit(created, state.user)) {
          throw new Error('別の画面で下書きが作られたか、承認待ちになっています。上書きせずに止めました。入力を控えて一覧を更新してください。');
        }
        if ((created.base_revision ?? null) !== state.edit.base_revision) {
          throw new Error('公開中の版が更新されました。上書きせずに止めました。入力を控えて一覧を更新してください。');
        }
        state.edit = { ...created, payload: state.edit.payload };
        rememberDraft(created);
      }
      const draft = await request('save', state.edit.id, state.payload);
      invalidate(state.kind);
      state.edit = draft; state.dirty = false; state.rawValues = {}; rememberDraft(draft); renderPreview();
      if (submit) {
        const pending = await request('submit', draft.id); invalidate(state.kind);
        rememberDraft(pending); state.scene = 'browse'; await load(); notice('承認を申請しました。');
      } else { await load(); state.errors = {}; renderEditor(); notice('下書きを保存しました。'); }
    }
    async function startReview(draft) {
      state.review = draft; state.reviewBase = entry(draft.target_id);
      state.reviewId = state.reviewBase ? draft.target_id : (await request('nextId', state.kind, draft.id_prefix)).entry_id;
      state.rejectReason = ''; state.rejecting = false; state.showSame = false; state.scene = 'review'; state.dirty = false;
      renderReview();
    }
    function renderReview() {
      header();
      const footerId = state.reviewBase ? `<span class="cat-review-id">正式ID：<code>${h(state.reviewId)}</code>（既存の項目）</span>` : `<label class="cat-field">正式ID<input id="cat-official-id" value="${h(state.reviewId)}"></label>`;
      const actions = state.rejecting ? `<label class="cat-field cat-reject-reason">却下の理由<textarea id="cat-reject-reason" rows="2" placeholder="制作者に伝えること">${h(state.rejectReason)}</textarea></label>${button('取りやめる','reject-cancel')}${button('却下する','reject','cat-reject-confirm')}` : `${button('却下…','reject-open')}${button('承認して公開','approve','cat-primary')}`;
      scene.innerHTML = `<div class="cat-review-wrap"><div class="cat-editbar">${button('← 戻る','back')}<strong>${h(state.review.target_id)} ${h(nameOf(state.review.payload))}</strong>${badge('pending')}</div><div class="cat-review-content">${window.CatalogReview.render(model,state.reviewBase,state.review,{showSame:state.showSame,schemas:state.schemas,catalogs:state.catalogs,marks:markLabels()})}${renderProblems(state.review.problems,model)}</div><footer class="cat-footer cat-review-footer">${footerId}${actions}</footer></div>`;
    }
    function resolveLeave(choice) {
      if (!leaveResolve) return;
      const resolve = leaveResolve; leaveResolve = null; leaveOverlay.hidden = true;
      resolve(choice);
    }
    async function allowLeave() {
      if (!state.dirty) return true;
      if (leaveResolve) return false;
      const choice = await new Promise(resolve => {
        leaveResolve = resolve;
        leaveOverlay.innerHTML = `<section class="cat-leave-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cat-leave-title" tabindex="-1"><h3 id="cat-leave-title">保存していない変更があります</h3><p>下書きとして保存するか、変更を捨ててから移ります。</p><div class="cat-actions"><button type="button" class="cat-button" data-leave="cancel">編集に戻る</button><button type="button" class="cat-button cat-danger" data-leave="discard">変更を捨てる</button><button type="button" class="cat-button cat-primary" data-leave="save">下書きを保存して移る</button></div></section>`;
        leaveOverlay.hidden = false; leaveOverlay.querySelector('[data-leave="cancel"]').focus();
      });
      if (choice === 'cancel') return false;
      if (choice === 'save') await save(false);
      state.dirty = false; return true;
    }
    async function back() {
      if (!await allowLeave()) return;
      state.scene = 'browse'; state.errors = {}; await load();
      if (state.returnPending) { state.returnPending = false; renderPending(); }
    }
    async function close() {
      if (!await allowLeave()) return;
      options.onClose?.();
    }
    async function switchKind(kind, destination = null) {
      if (kind !== state.kind) bulkSelected.clear();
      if (!models[kind] || state.scene !== 'browse') return;
      if (kind === state.kind) {
        if (destination) await load(false, destination);
        else renderDetail();
        return;
      }
      state.views[state.kind] = {selected:state.selected, filters:{...state.filters}};
      if (state.kind !== 'skill') state.masterKind = state.kind;
      state.listRequest++; state.detailRequest++;
      state.kind = kind; model = models[kind]; state.selected = '';
      state.filters = state.views[kind]?.filters || { status: 'published', category: '', search: '' };
      state.selected = state.views[kind]?.selected || '';
      state.data = { entries: [], drafts: [] };
      scene.innerHTML = '<p class="cat-empty">読み込み中…</p>';
      await load(false, destination);
    }
    function renderRequestCount() {
      panel.querySelector('#cat-request-action').innerHTML = author() ? button(`リクエスト ${state.overview.open_requests || 0}件`, 'requests') : '';
    }
    function showRequestLinks(draftId) {
      if (!draftId || !author() || !effectRequests?.kinds[state.kind]) return;
      const area = panel.querySelector('#cat-request-links');
      cachedRequests().then(rows => {
        if (!alive() || !area.isConnected) return;
        area.innerHTML = rows.filter(row => row.draft_id === draftId).map(row =>
          button(`効果のリクエスト：${h(row.title)}（${effectRequests.statuses[row.status]}）`, 'request-link', 'cat-request-link',
            `data-request-id="${row.id}"`)).join('');
      }).catch(error => { if (alive() && area.isConnected) area.textContent = error.message; });
    }
    function renderRequests() {
      scene.innerHTML = effectRequests.render(requestView.rows,requestView,state.user,requestView.schemas,button);
    }
    async function refreshRequests() {
      const [rows, overview] = await Promise.all([cachedRequests(),cachedOverview()]);
      requestView.rows = rows;
      state.overview = overview;
      renderRequestCount();
    }
    async function openRequests(id, form = null) {
      const [rows, schemas] = await Promise.all([cachedRequests(),cachedSchemas()]);
      if (state.scene !== 'requests') {
        requestView.previousScene = state.scene;
        header(false);
      }
      Object.assign(requestView, {rows, schemas, form, fromEffects: !!form});
      if (id) {
        const row = rows.find(row => row.id === id);
        requestView.filter = row && !effectRequests.matches(row,requestView.filter) ? 'all' : requestView.filter;
        requestView.selected = id;
      }
      infoTools.close(); textTools?.destroy(); textTools = null;
      state.scene = 'requests';
      renderRequests();
    }
    function leaveRequests() {
      state.scene = requestView.previousScene;
      requestView.form = null;
      requestView.fromEffects = false;
      header();
      if (state.scene === 'edit') renderEditor();
      else if (state.scene === 'pending') renderPending();
      else if (state.scene === 'review') renderReview();
      else if (state.scene === 'new') {
        state.scene = 'browse';
        return onAction('new');
      } else renderBrowse();
    }
    const requestField = key => panel.querySelector(`[data-request-field="${key}"]`);
    const readRequestFields = () => Object.fromEntries(effectRequests.fields.map(key => [key,(requestField(key).value || '').trim()]));

    async function onRequestAction(action, control) {
      if (!author()) return;
      if (action === 'request-from-effects') {
        const draft = state.edit;
        if (!draft.id) { notice('先に下書きを保存してください。'); return; }
        return openRequests(null, {draft_id:draft.id, draft_kind:state.kind, draft_target_id:draft.target_id, draft_name:nameOf(draft.payload)});
      }
      if (action === 'request-link') return openRequests(Number(control.dataset.requestId));
      if (action === 'requests') return state.scene === 'requests' ? undefined : openRequests();
      const row = requestView.rows.find(row => row.id === requestView.selected);
      if (action === 'request-back' || (action === 'request-cancel' && requestView.fromEffects)) return leaveRequests();
      if (action === 'request-filter' || action === 'request-select' || action === 'request-cancel') {
        if (action === 'request-filter') requestView.filter = control.dataset.filterKey;
        if (action === 'request-select') requestView.selected = Number(control.dataset.requestId);
        requestView.form = null;
        requestView.fromEffects = false;
      }
      if (action === 'request-new') { requestView.form = {}; requestView.fromEffects = false; }
      if (action === 'request-edit') requestView.form = {...row};
      if (action === 'request-unlink') Object.assign(requestView.form,readRequestFields(),{draft_id:null,draft_kind:null});
      if (action === 'request-draft') {
        if (!await allowLeave()) return;
        state.scene = 'browse';
        requestView.form = null;
        if (row.draft_kind !== state.kind) await switchKind(row.draft_kind); else await load();
        const draft = state.data.drafts.find(draft => draft.id === row.draft_id);
        if (!draft) { renderBrowse(); notice('元の下書きは無くなりました。更新してください。'); return; }
        rememberDraft(draft); renderBrowse(); return;
      }
      if (action === 'request-copy') {
        let payload;
        if (row.draft_kind) {
          const data = await cachedList(row.draft_kind);
          payload = data.drafts?.find(draft => draft.id === row.draft_id)?.payload
            || data.entries.find(entry => entry.entry_id === row.draft_target_id)?.payload;
        }
        if (!navigator.clipboard?.writeText) throw new Error('クリップボードを利用できません。');
        await navigator.clipboard.writeText(effectRequests.copyText(row,payload,requestView.schemas));
        notice('依頼文をコピーしました。'); return;
      }
      if (action === 'request-withdraw') {
        if (!await window.showAppConfirm('このリクエストを取り下げますか？', {defaultFocus: 'cancel', title:'リクエストの取り下げ', confirmText:'取り下げる'})) return;
        await request('withdrawEffectRequest',row.id);
        requestView.rows = requestView.rows.filter(item => item.id !== row.id);
      } else if (action === 'request-review') {
        const updated = await request('reviewEffectRequest',row.id,{status:requestField('status').value,memo:requestField('memo').value});
        requestView.rows = requestView.rows.map(item => item.id === updated.id ? updated : item);
        if (!effectRequests.matches(updated,requestView.filter)) requestView.filter = updated.status;
      } else if (action === 'request-submit') {
        const form = requestView.form;
        const fields = readRequestFields();
        if (!fields.title || !fields.want) {
          panel.querySelector('[data-request-error]').textContent = '題と欲しい効果は必ず書いてください。';
          return;
        }
        if (form.draft_id !== undefined && (!form.id || !form.draft_kind)) fields.draft_id = form.draft_id;
        const saved = form.id ? await request('updateEffectRequest',form.id,fields) : await request('createEffectRequest',fields);
        requestView.rows = form.id ? requestView.rows.map(item => item.id === saved.id ? saved : item) : [saved,...requestView.rows];
        Object.assign(requestView,{form:null,selected:saved.id,filter:'active'});
      } else {
        renderRequests();
        return;
      }
      delete requestCache.list;
      delete cache.overview;
      const fromEffects = requestView.fromEffects && action === 'request-submit';
      try { await refreshRequests(); }
      finally {
        if (fromEffects) leaveRequests();
        else renderRequests();
      }
      if (fromEffects) notice('リクエストを出しました。上の「リクエスト」から見られます。');
    }
    async function onAction(action, control) {
      if (action === 'bulk-clear' || action === 'bulk-all') {
        if (action === 'bulk-clear') bulkSelected.clear();
        else for (const row of model.filter(rows(), state.filters).filter(row => !row.isDraft && (!state.filters.mark || marksOf(row.payload).includes(state.filters.mark)))) bulkSelected.set(row.target_id,row);
        renderBrowse(); return;
      }
      if (action === 'bulk-open') {
        const kind = state.kind;
        window.CatalogBulk.open({ panel, kind, model, labels:markLabels(), rows:[...bulkSelected.values()], admin:state.user.is_app_admin,
          apply:async body => {
            const result = await request('bulk',kind,body);
            bulkSelected.clear(); invalidate(kind); await load(); return result;
          } });
        return;
      }
      if (action === 'changes') {
        if (!await allowLeave()) return;
        const schemas = await cachedSchemas();
        infoTools.close(); textTools?.destroy(); textTools = null;
        state.scene = 'changes'; header(false);
        return withChangeSets(() => changeSets.open({schemas, marks: state.overview.marks?.labels}));
      }
      if (action.startsWith('changes-')) return withChangeSets(() => changeSets.onAction(action, control));
      if (action === 'requests' || action.startsWith('request-')) {
        try { await onRequestAction(action,control); }
        catch (error) { notice(Object.values(error.errors || {}).join(' / ') || error.message,true); }
        return;
      }
      if (action === 'review-same') { state.showSame = !state.showSame;renderReview();nextFocus = '[data-action="review-same"]';return; }
      if (action === 'reject-open' || action === 'reject-cancel') { state.rejecting = action === 'reject-open';renderReview();nextFocus = state.rejecting ? '#cat-reject-reason' : '[data-action="reject-open"]';return; }
      if (action === 'open-json') return selectSection('json');
      if (action === 'pending' && state.user.is_app_admin) { if (!await allowLeave()) return;state.scene = 'browse';await load();renderPending();return; }
      if (action === 'copy-json') {
        await window.CatalogSkillText.copyJSON(state.jsonText,typeof navigator === 'undefined' ? undefined : navigator.clipboard);
        notice('JSONをコピーしました。'); return;
      }
      if (action === 'writer-open' || action === 'writer-close') {
        state.writerOpen = action === 'writer-open';
        renderWriting();
        nextFocus = state.writerOpen ? '[data-action="writer-close"]' : '[data-action="writer-open"]';
        return;
      }
      if (action === 'writer-take') return takeWrittenText(control.dataset.writerField);
      if (action === 'text-build') {
        const rule = state.payload.特記処理 || {};
        const result = window.CatalogSkillText.createReader(state.textReferences).parse({category:state.payload.分類, cost:state.payload.コスト,
          trigger:state.payload.発動時効果,note:state.payload.特記,tags:state.textTags,id:rule.id,target_scope:rule.target_scope});
        state.textResult = result;
        if (result.rule) { state.payload.特記処理 = result.rule; state.dirty = true; state.jsonText = pretty(state.payload); }
        renderInput(); renderPreview(); return;
      }
      if (action === 'close') return close();
      if (action === 'master-back') {
        if (state.scene !== 'browse') { if (!await allowLeave()) return; state.scene = 'browse'; state.errors = {}; }
        trail.length = 0;
        return switchKind(state.masterKind);
      }
      const row = state.scene === 'edit' ? { ...state.edit, isDraft: true } : selected();
      if (action === 'refresh') {
        delete requestCache.list;
        if (state.scene === 'requests') {
          if (requestView.form) Object.assign(requestView.form, readRequestFields());
          await load(true);
          requestView.schemas = await cachedSchemas();
          await refreshRequests();
          renderRequests();
          return;
        }
        await load(true);
        if (state.scene === 'edit') showRequestLinks(state.edit.id);
        return;
      }
      if (action === 'back') return back();
      if (action === 'new' && state.kind === 'skill') {
        state.newPrefix = state.filters.category || 'Ps'; state.scene = 'new';
        scene.innerHTML = `<section class="cat-new-skill"><h3>新しいスキルのカテゴリ</h3><label class="cat-field">カテゴリ<select id="cat-new-prefix">${model.groups.map(([group, items])=>`<optgroup label="${h(group)}">${items.map(([prefix,label])=>`<option value="${prefix}" ${state.newPrefix === prefix ? 'selected' : ''}>${prefix} ${label}</option>`).join('')}</optgroup>`).join('')}</select></label><div class="cat-actions">${button('← 戻る','back')}${button('編集を始める','create-skill','cat-primary')}</div></section>`; return;
      }
      if (action === 'create-skill') { state.filters.category = state.newPrefix; return startEdit(); }
      if (action === 'new') return startEdit();
      if (action === 'edit') return startEdit(row);
      if (action === 'save' || action === 'submit') return save(action === 'submit');
      if (action === 'review') { state.returnPending = false; return startReview(row); }
      if (action === 'goto' || action === 'reference-back') {
        if (state.scene !== 'browse') { notice('リンク先の名前は右に表示しています。編集を終えてから一覧で選べます。'); return; }
        const back = action === 'reference-back';
        const destination = back ? trail.at(-1) : { kind: control.dataset.targetKind || state.kind,
          id: control.dataset.target, key: control.dataset.targetKey };
        if (!destination || !row) return;
        const origin = { kind: state.kind, id: row.target_id, key: row.key, name: nameOf(row.payload) };
        if (destination.kind === 'unit') {
          options.onOpenUnit?.(destination.id, origin, trail, control.dataset.targetDomain);
          return;
        }
        if (!back) {
          const data = await cachedList(destination.kind);
          const key = destination.key || `entry:${destination.id}`;
          if (!models[destination.kind].rows(data).some(item => item.key === key)) {
            notice('リンク先の項目が見つかりません。', true);
            return;
          }
          if (destination.kind === origin.kind && key === origin.key) return;
        }
        if (back) trail.pop();
        else trail.push(origin);
        return switchKind(destination.kind, destination);
      }
      if (action === 'withdraw') {
        if (!await window.showAppConfirm('この下書きを取り下げますか？', {defaultFocus: 'cancel', title: '下書きの取り下げ', confirmText: '取り下げる' })) return;
        await request('withdraw', row.id); delete requestCache.list; invalidate(state.kind); state.dirty = false; state.scene = 'browse'; state.filters.status = 'published';
        state.selected = `entry:${row.target_id}`; await load(); notice('下書きを取り下げました。');
      }
      if (action === 'approve') {
        if (!state.reviewId.trim()) throw new Error('正式IDを入力してください。');
        const published = await request('approve', state.review.id, state.reviewId.trim()); delete requestCache.list; invalidate(state.kind);
        state.scene = 'browse'; state.filters.status = published.deprecated ? 'deprecated' : 'published';
        state.selected = `entry:${published.entry_id}`; await load(); if (state.returnPending) {state.returnPending = false;renderPending();}notice('承認して公開しました。');
      }
      if (action === 'reject') {
        if (!state.rejectReason.trim()) throw new Error('却下の理由を入力してください。');
        const rejected = await request('reject', state.review.id, state.rejectReason); invalidate(state.kind);
        rememberDraft(rejected); state.scene = 'browse'; await load();if (state.returnPending) {state.returnPending = false;renderPending();}notice('理由を添えて却下しました。');
      }
      if (action === 'deprecate' || action === 'restore') {
        const label = action === 'restore' ? `版 ${control.dataset.revision} の内容で公開し直しますか？` : row.deprecated ? '廃止を取り消しますか？' : `この${model.label}を廃止しますか？既存の参照は残ります。`;
        if (!await window.showAppConfirm(label, { title: '公開データの変更', confirmText: '変更する' })) return;
        const published = action === 'restore' ? await request('restore', state.kind, row.target_id, Number(control.dataset.revision)) : await request('deprecate', state.kind, row.target_id, !row.deprecated);
        invalidate(state.kind); state.filters.status = published.deprecated ? 'deprecated' : 'published'; await load(); notice('公開データを更新しました。');
      }
    }
    function changeSkill(control, action) {
      const helpers = window.CatalogSkillEffects;
      const index = Number(control.dataset.effectIndex ?? control.dataset.index ?? control.dataset.conditionMode);
      const key = control.dataset.costField ? `cost:${control.dataset.costIndex}:${control.dataset.costField}` : control.dataset.ruleField || (control.dataset.effectPath ? `${index}:${control.dataset.effectPath}` : 'action');
      const structural = action || control.dataset.conditionMode !== undefined || control.tagName === 'SELECT' && ['type','timing','value','state_name'].includes(control.dataset.effectPath);
      if (structural && Object.keys(state.errors).some(key=>key.startsWith('input:'))) {
        if (control.dataset.conditionMode !== undefined) control.value = state.payload.特記処理?.effects?.[index]?.condition === undefined ? 'none' : 'simple';
        else if (control.dataset.effectPath) control.value = helpers.get(state.payload.特記処理?.effects?.[index],control.dataset.effectPath) ?? '';
        notice('入力欄のエラーを直してください。',true); return;
      }
      try {
        let rule = state.payload.特記処理 ?? {};
        if (!helpers.object(rule)) throw new Error('特記処理はJSONの節で修正してください。');
        if (action === 'json') { selectSection('json').catch(showErrors); return; }
        if (action === 'palette') state.payload.チャットパレット = model.palette(state.payload,state.edit.target_id);
        else if (action === 'cost-add' || action === 'cost-remove') {
          rule = helpers.clone(rule); rule.cost ??= [];
          if (!Array.isArray(rule.cost)) throw new Error('コストはJSONの節で修正してください。');
          if (action === 'cost-add') rule.cost.push({type:'FP',value:1}); else rule.cost.splice(Number(control.dataset.costRemove),1);
        }
        else if (action) rule = helpers.mutate(rule,action,index);
        else if (control.dataset.ruleField) rule = helpers.setField(rule,control.dataset.ruleField,control.value,control.dataset.valueType || 'json');
        else if (control.dataset.costField) {
          rule = helpers.clone(rule);
          const costIndex = Number(control.dataset.costIndex);
          rule.cost[costIndex] = helpers.setField(rule.cost[costIndex],control.dataset.costField,control.value,control.dataset.valueType);
        }
        else if (control.dataset.conditionMode !== undefined) {
          rule = helpers.clone(rule);
          if (control.value === 'none') delete rule.effects[index].condition; else rule.effects[index].condition = {};
        } else {
          rule = helpers.clone(rule);
          rule.effects[index] = control.dataset.effectPath === 'type' ? helpers.changeType(rule.effects[index],control.value,state.schemas)
            : helpers.setField(rule.effects[index],control.dataset.effectPath,control.value,control.dataset.valueType);
        }
        if (action !== 'palette') { if (Object.keys(rule).length) rule.schema ??= 'skill_json_rule_v2'; state.payload.特記処理 = rule; }
        delete state.errors[`input:skill:${key}`]; notice();
        const error = panel.querySelector('[data-skill-error]'); if (error) error.textContent = '';
        state.dirty = true; state.jsonText = pretty(state.payload); renderPreview();
        if (action || control.dataset.conditionMode !== undefined || ['type','timing','value','state_name'].includes(control.dataset.effectPath) && control.tagName === 'SELECT') { state.rawValues = {}; renderInput(); }
      } catch (error) {
        if (!action) { state.errors[`input:skill:${key}`] = error.message; state.dirty = true; syncDirtyStatus(); }
        markSections();notice(error.message,true);
      }
    }
    function changeDice(control, action, value) {
      const die = Number(control.dataset.die || control.dataset.diceFaces || control.dataset.diceHard);
      const typing = action === 'faces', errorNode = panel.querySelector('#cat-error-ダイス威力');
      const key = `input:ダイス威力.${die}`, raw = `[data-dice-faces="${die}"]`;
      try {
        if (!typing && Object.keys(state.errors).some(key=>key.startsWith('input:'))) throw new Error('入力欄のエラーを直してください。');
        state.payload = model.changeDice(state.payload,state.edit.target_id,action,die,value);
        delete state.errors[key];delete state.errors.ダイス威力;delete state.rawValues[raw];
      } catch (error) {
        if (typing) { state.errors[key] = error.message;state.rawValues[raw] = value;state.dirty = true;syncDirtyStatus();markSections(); }
        if (action === 'hard') control.checked = !value;
        if (errorNode) errorNode.textContent = error.message;
        notice(error.message,true);return;
      }
      notice();if (errorNode) errorNode.textContent = '';
      state.dirty = true;state.jsonText = pretty(state.payload);renderPreview();markSections();
      if (action === 'effect') { selectSection('effects').catch(showErrors); return; }
      if (!typing) { state.rawValues = {};renderInput(); return; }
      const output = panel.querySelector('[data-dice] output'), palette = panel.querySelector('#cat-field-チャットパレット');
      if (output) output.textContent = state.payload.ダイス威力;
      if (palette) palette.value = state.payload.チャットパレット ?? '';
    }
    function rememberRaw(control) {
      let selector;
      if (control.dataset.field) selector = `[data-field=${JSON.stringify(control.dataset.field)}]`;
      else if (control.dataset.ruleField) selector = `[data-rule-field=${JSON.stringify(control.dataset.ruleField)}]`;
      else if (control.dataset.effectPath) selector = `[data-effect-index="${control.dataset.effectIndex}"][data-effect-path=${JSON.stringify(control.dataset.effectPath)}]`;
      else if (control.dataset.costField) selector = `[data-cost-index="${control.dataset.costIndex}"][data-cost-field="${control.dataset.costField}"]`;
      else if (control.dataset.bonusField) selector = `[data-bonus-index="${control.dataset.bonusIndex}"][data-bonus-field=${JSON.stringify(control.dataset.bonusField)}]`;
      if (selector) state.rawValues[selector] = control.value;
    }
    function changeBonus(control,action) {
      const inputs = window.CatalogSkillInputs;
      const index = Number(control.dataset.bonusIndex ?? control.dataset.bonusRemove ?? control.dataset.bonusCondition);
      const structural = !!action || control.tagName === 'SELECT';
      const key = `input:skill:bonus:${index}:${control.dataset.bonusField || 'condition'}`;
      if (structural && Object.keys(state.errors).some(key=>key.startsWith('input:'))) { notice('入力欄のエラーを直してください。',true); return; }
      try {
        const rule = state.payload.特記処理 || {};
        if (!window.CatalogSkillEffects.object(rule)) throw new Error('特記処理はJSONの節で修正してください。');
        if (action) state.payload.特記処理 = inputs.bonusAction(rule,action,index,state.bonusOperation);
        else if (control.dataset.bonusCondition !== undefined) {
          const result = window.CatalogSkillEffects.clone(rule);
          if (control.value === 'none') delete result.power_bonus[index].condition; else result.power_bonus[index].condition = {};
          state.payload.特記処理 = result;
        } else state.payload.特記処理 = inputs.changeBonus(rule,index,control.dataset.bonusField,control.value,control.dataset.valueType);
        state.payload.特記処理.schema ??= 'skill_json_rule_v2';
        delete state.errors[key];const errorNode = panel.querySelector(`[data-bonus-error=${JSON.stringify(`${index}:${control.dataset.bonusField}`)}]`);if (errorNode) errorNode.textContent = '';state.dirty = true;state.jsonText = pretty(state.payload);renderPreview();
        if (structural) { state.rawValues = {};renderInput(); }
      } catch (error) { if (!action) state.errors[key] = error.message;const errorNode = panel.querySelector(`[data-bonus-error=${JSON.stringify(`${index}:${control.dataset.bonusField}`)}]`);if (errorNode) errorNode.textContent = error.message;state.dirty = true;syncDirtyStatus();markSections();notice(error.message,true); }
    }
    function skillTag(remove) {
      try {
        const rule = state.payload.特記処理 || {};
        if (!window.CatalogSkillEffects.object(rule) || rule.tags !== undefined && (!Array.isArray(rule.tags) || rule.tags.some(tag=>typeof tag !== 'string'))) throw new Error('タグはJSONの節で修正してください。');
        rule.tags = remove === undefined ? model.addItem(rule.tags || [],state.skillTagInput) : model.removeItem(rule.tags || [],remove);
        rule.schema ??= 'skill_json_rule_v2';
        state.payload.特記処理 = rule;state.skillTagInput = '';state.dirty = true;state.jsonText = pretty(state.payload);
        renderInput();renderPreview();panel.querySelector('#cat-skill-tag-input')?.focus();
      } catch (error) { notice(error.message,true); }
    }
    listen('click', event => {
      if (!event.target.closest('.cat-link-picker')) { state.linkOpen = false; renderCandidates(); }
      const control = event.target.closest('button');
      if (!control || control.disabled) return;
      if (control.dataset.leave) { resolveLeave(control.dataset.leave); return; }
      if (control.dataset.action === 'dismiss-notice') { notice(); return; }
      if (state.busy) return;
      if (control.hasAttribute('data-cost-add') || control.dataset.costRemove !== undefined) { changeSkill(control,control.hasAttribute('data-cost-add') ? 'cost-add' : 'cost-remove'); return; }
      if (control.dataset.effectAction || control.dataset.skillAction) { changeSkill(control,control.dataset.effectAction || control.dataset.skillAction); return; }
      if (control.dataset.diceAction) { changeDice(control,control.dataset.diceAction); return; }
      if (control.dataset.pendingId) {
        run(async()=>{
          state.scene = 'browse';
          if (control.dataset.pendingKind !== state.kind) await switchKind(control.dataset.pendingKind); else await load();
          const draft = state.data.drafts.find(row=>String(row.id) === control.dataset.pendingId && row.status === 'pending');
          if (!draft) { notice('この下書きは承認待ちではなくなりました。');return; }
          state.returnPending = true;await startReview(draft);
        });return;
      }
      if (control.hasAttribute('data-bonus-add') || control.dataset.bonusRemove !== undefined) { changeBonus(control,control.hasAttribute('data-bonus-add') ? 'add' : 'remove');return; }
      if (control.hasAttribute('data-skill-tag-add') || control.dataset.skillTagRemove !== undefined) { skillTag(control.dataset.skillTagRemove === undefined ? undefined : Number(control.dataset.skillTagRemove));return; }
      if (control.dataset.effectExample !== undefined) {
        run(async()=>{
          syncJSON();const example = editor.examples(state.data.entries)[Number(control.dataset.effectExample)];
          if (!example) return;
          state.payload.effect = window.CatalogJson.clone(example.payload);state.effectText = pretty(state.payload.effect);state.jsonText = pretty(state.payload);
          state.dirty = true;delete state.errors['input:effect'];delete state.errors.effect;renderInput();renderPreview();notice('効果の例を入力しました。');
        });return;
      }
      if (control.dataset.kind) { trail.length = 0; run(() => switchKind(control.dataset.kind)); return; }
      if (control.dataset.skillCategory !== undefined) { trail.length = 0; state.filters.category = control.dataset.skillCategory; renderBrowse(); return; }
      if (control.dataset.linkAdd) { addLink(control.dataset.linkAdd); return; }
      if (control.dataset.arrayRemove) {
        const key = control.dataset.arrayRemove;
        updateArray(key, model.removeItem(state.payload[key], Number(control.dataset.index)));
        panel.querySelector(key === 'links' ? '#cat-link-search' : key === 'granted_tag_ids' ? '#cat-granted-tag-input' : '#cat-synonym-input')?.focus();
        return;
      }
      if (control.dataset.hiddenRemove !== undefined) {
        setHiddenPassives(state.payload.hidden_passives.filter((_, index) =>
          index !== Number(control.dataset.hiddenRemove)), true);
        panel.querySelector('[data-hidden-add]')?.focus();
        return;
      }
      if (control.dataset.tagAdd) { addTag(); return; }
      if (control.hasAttribute('data-alias-add')) { addAlias(); return; }
      if (control.dataset.action) {
        if (['back', 'close', 'master-back'].includes(control.dataset.action)) leaveFocus = control;
        run(() => onAction(control.dataset.action, control)); return;
      }
      if (control.dataset.status) { state.filters.status = control.dataset.status; renderBrowse(); }
      if (control.dataset.record) { trail.length = 0; state.selected = control.dataset.record; renderList(); }
      if (control.dataset.section) { run(()=>selectSection(control.dataset.section)); return; }
    });
    listen('input', event => {
      const control = event.target;
      if (state.scene === 'changes') { run(() => withChangeSets(() => changeSets.onChange(control))); return; }
      if (control.dataset.bulkSelect) {
        const row = rows().find(row => !row.isDraft && row.target_id === control.dataset.bulkSelect);
        if (row && control.checked) bulkSelected.set(row.target_id, row); else bulkSelected.delete(control.dataset.bulkSelect);
        const action = panel.querySelector('[data-action="bulk-open"]');
        if (action) { action.textContent = `まとめて付ける（${bulkSelected.size}件）`; action.disabled = !bulkSelected.size; }
        return;
      }
      if (state.busy || power.input(control)) return;
      if (control.hasAttribute('data-hidden-add') && control.value) {
        setHiddenPassives([...(state.payload.hidden_passives || []), {passive_id:control.value}], true);
        panel.querySelector('[data-hidden-add]')?.focus();
        return;
      }
      if (control.dataset.hiddenCondition) {
        if (control.validity.badInput) return;
        const row = state.payload.hidden_passives[Number(control.dataset.hiddenRow)];
        const condition = {...row.reveal_when};
        if (control.value === '') delete condition[control.dataset.hiddenCondition];
        else condition[control.dataset.hiddenCondition] = Number(control.value);
        if (Object.keys(condition).length) row.reveal_when = condition;
        else delete row.reveal_when;
        setHiddenPassives(state.payload.hidden_passives);
        return;
      }
      if (control.id === 'cat-effect-keys') { window.CatalogSkillEffects.setShowKeys(control.checked);renderInput();panel.querySelector('#cat-effect-keys')?.focus();return; }
      if (control.dataset.diceFaces) { changeDice(control,'faces',control.value); return; }
      if (control.dataset.diceHard) { changeDice(control,'hard',control.checked); return; }
      if (control.dataset.diceStat !== undefined) { changeDice(control,'stat',control.value); return; }
      rememberRaw(control);
      if (control.id === 'cat-skill-tag-input') { state.skillTagInput = control.value; return; }
      if (control.id === 'cat-bonus-operation') { state.bonusOperation = control.value; return; }
      if (control.dataset.bonusField || control.dataset.bonusCondition !== undefined) { changeBonus(control); return; }
      if (control.id === 'cat-text-tags') { state.textTags = control.value; state.textResult = null; panel.querySelector('.cat-text-result').textContent = 'タグを変更しました。再度読み取ってください。'; state.dirty = true; syncDirtyStatus(); return; }
      if (control.id === 'cat-granted-tag-input') { state.tagInput = control.value; return; }
      if (control.id === 'cat-new-prefix') { state.newPrefix = control.value; return; }
      if (control.dataset.ruleField || control.dataset.costField || control.dataset.effectPath || control.dataset.conditionMode !== undefined) { changeSkill(control); return; }
      if (control.hasAttribute('data-duration-mode')) {
        const key = control.dataset.durationField || 'default_duration';
        const input = panel.querySelector(`#cat-field-${key}`);
        const permanent = control.value === 'permanent';
        input.disabled = permanent; input.value = permanent ? '' : '1';
        state.payload[key] = permanent ? -1 : 1;
        delete state.errors[`input:${key}`]; delete state.errors[key];
        panel.querySelector(`#cat-error-${key}`).textContent = '';
        state.dirty = true; state.jsonText = pretty(state.payload); renderPreview(); return;
      }
      if (control.id === 'cat-link-search') { state.linkQuery = control.value; state.linkIndex = -1; state.linkOpen = true; renderCandidates(); return; }
      if (control.id === 'cat-synonym-input') { state.aliasInput = control.value; return; }
      if (control.dataset.mark && Object.hasOwn(markLabels() || {}, control.dataset.mark)) {
        const mark = control.dataset.mark;
        const marks = marksOf(state.payload);
        state.payload.marks = control.checked ? [...new Set([...marks, mark])] : marks.filter(value => value !== mark);
        state.dirty = true; state.jsonText = pretty(state.payload); renderPreview();
        if (mark === 'enemy') renderInput();
        return;
      }
      if (control.dataset.filter) { state.filters[control.dataset.filter] = control.value; renderList(); return; }
      if (control.id === 'cat-official-id') state.reviewId = control.value;
      if (control.id === 'cat-reject-reason') state.rejectReason = control.value;
      if (control.id === 'cat-json-input') {
        state.jsonText = control.value; state.jsonChanged = true; state.dirty = true;
        try { syncJSON(); renderPreview(); notice(); }
        catch (error) { state.errors['input:json'] = error.message;renderPreview();notice(error.message,true); }
      }
      if (control.dataset.field) {
        if (state.tab === 'text') { state.textResult = null; panel.querySelector('.cat-text-result').textContent = '文章を変更しました。再度読み取ってください。'; }
        const key = control.dataset.field; state.dirty = true;
        if (key === 'effect') state.effectText = control.value;
        if (key === 'name' && state.kind === 'buff' && state.edit.base_revision != null) return;
        try {
          state.payload[key] = model.parseField(key, control.value);
          delete state.errors[`input:${key}`]; delete state.errors[key];
          panel.querySelector(`#cat-error-${key}`).textContent = '';
          state.jsonText = pretty(state.payload); renderPreview(); renderWriting();
        } catch (error) {
          state.errors[`input:${key}`] = error.message;
          panel.querySelector(`#cat-error-${key}`).textContent = error.message;
          renderPreview();
        }
      }
    });
    listen('focusin', event => {
      if (event.target.id === 'cat-link-search') { state.linkOpen = true; renderCandidates(); }
    });
    listen('keydown', event => {
      closeMenus(event);
      if (event.defaultPrevented) return;
      if (leaveResolve) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); resolveLeave('cancel'); }
        if (event.key === 'Tab') {
          const controls = [...leaveOverlay.querySelectorAll('button')];
          const first = controls[0], last = controls.at(-1), focused = panel.ownerDocument.activeElement;
          if (event.shiftKey && focused === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && focused === last) { event.preventDefault(); first.focus(); }
        }
        return;
      }
      if (state.busy || event.isComposing || event.keyCode === 229) return;
      if (event.target.id === 'cat-skill-tag-input' && event.key === 'Enter') { event.preventDefault();event.stopPropagation();skillTag();return; }
      if (event.target.id === 'cat-granted-tag-input' && event.key === 'Enter') {
        event.preventDefault(); event.stopPropagation(); addTag(); return;
      }
      if (event.target.id === 'cat-synonym-input' && event.key === 'Enter') {
        event.preventDefault(); event.stopPropagation(); addAlias();
      }
      if (event.target.id !== 'cat-link-search') return;
      const options = candidates();
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        if (event.key === 'Escape') { state.linkOpen = false; renderCandidates(); return; }
        if (event.key === 'Enter') {
          if (state.linkOpen && options.length) addLink(options[Math.max(0, state.linkIndex)].entry_id);
          return;
        }
        state.linkOpen = true;
        if (options.length) state.linkIndex = event.key === 'ArrowDown'
          ? (state.linkIndex + 1) % options.length : (state.linkIndex < 0 ? options.length - 1 : (state.linkIndex - 1 + options.length) % options.length);
        renderCandidates();
        panel.querySelector(`#cat-link-option-${state.linkIndex}`)?.scrollIntoView({ block: 'nearest' });
      }
    });
    const hostWindow = panel.ownerDocument?.defaultView || window;
    function beforeUnload(event) {
      if (state.dirty) { event.preventDefault(); event.returnValue = ''; }
    }
    hostWindow.addEventListener?.('beforeunload', beforeUnload);
    function closeMenus(event) {
      for (const menu of panel.querySelectorAll('.cat-more[open]')) {
        if (event.type === 'keydown' && event.key === 'Escape') {
          menu.open = false; event.preventDefault(); event.stopPropagation(); menu.querySelector('summary').focus();
        } else if (event.type === 'pointerdown' && !menu.contains(event.target)) menu.open = false;
      }
    }
    panel.ownerDocument?.addEventListener('pointerdown', closeMenus);
    const controller = {
      kind: () => state.kind,
      refresh: () => load(true).catch(error => { if (alive()) notice(error.message, true); }),
      allowLeave,
      destroy() {
        if (destroyed) return;
        destroyed = true; clearTimeout(inspectionTimer); power.destroy(); infoTools.destroy(); state.listRequest++; state.detailRequest++;
        showNotice?.(''); resolveLeave('cancel');
        hostWindow.removeEventListener?.('beforeunload', beforeUnload);
        panel.ownerDocument?.removeEventListener('pointerdown', closeMenus);
        infoTools.close(); textTools?.destroy(); textTools = null;
        listeners.forEach(([type, handler]) => panel.removeEventListener(type, handler));
        mounts.delete(controller); panel.innerHTML = '';
      },
    };
    mounts.add(controller);
    run(async () => { state.user = await request('user'); if (alive()) await load(false, options.origin); });
    return controller;
  }

  window.mountCatalogWorkspace = mountCatalogWorkspace;
  window.mountSkillWorkspace = (container, options = {}) => mountCatalogWorkspace(container, {...options,kind:'skill'});
  window.CatalogWorkspace = { renderProblems, onUpdated(data) {
    mounts.forEach(controller => { controller.refresh(); });
  } };
})();
