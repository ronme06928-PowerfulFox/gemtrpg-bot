(function initOwnedCharactersModal(global) {
    'use strict';

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (ch) => (
            {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            }[ch]
        ));
    }

    function fetchJson(url, options) {
        if (typeof global.fetchWithSession === 'function') {
            return global.fetchWithSession(url, options);
        }
        return fetch(url, Object.assign({ credentials: 'include' }, options || {}));
    }

    function openCharaCreator(ownedId) {
        const url = ownedId ? `/chara_creator?owned_id=${encodeURIComponent(ownedId)}` : '/chara_creator';
        window.open(url, '_blank');
    }

    // 通常スキル/輝化スキルのマスターデータ。ロビー読み込み時に main.js がグローバルへ
    // 格納する（window.allSkillData/window.radianceSkillData）が、未取得のタイミングで
    // モーダルを開いた場合に備えて自前でも一度だけ取得する。
    let _skillDataPromise = null;
    function ensureSkillData() {
        if (global.allSkillData && Object.keys(global.allSkillData).length > 0) {
            return Promise.resolve(global.allSkillData);
        }
        if (!_skillDataPromise) {
            _skillDataPromise = fetchJson('/api/get_skill_data')
                .then((r) => r.json())
                .then((data) => { global.allSkillData = data || {}; return global.allSkillData; })
                .catch(() => { global.allSkillData = global.allSkillData || {}; return global.allSkillData; });
        }
        return _skillDataPromise;
    }

    let _radianceDataPromise = null;
    function ensureRadianceData() {
        if (global.radianceSkillData && Object.keys(global.radianceSkillData).length > 0) {
            return Promise.resolve(global.radianceSkillData);
        }
        if (!_radianceDataPromise) {
            _radianceDataPromise = fetchJson('/api/get_radiance_data')
                .then((r) => r.json())
                .then((data) => { global.radianceSkillData = data || {}; return global.radianceSkillData; })
                .catch(() => { global.radianceSkillData = global.radianceSkillData || {}; return global.radianceSkillData; });
        }
        return _radianceDataPromise;
    }

    // 戦闘スキルのIDプレフィックス（CharaCreatorのシートタブ区分と同じ並び）からカテゴリを判定する。
    const _SKILL_CATEGORY_ORDER = ['B', 'C', 'D', 'E', 'Ps', 'Pb', 'Pp', 'Ms', 'Mb', 'Mp'];
    function skillCategoryOf(skillId) {
        const m = /^([A-Za-z]+)-/.exec(String(skillId || ''));
        return m ? m[1] : '他';
    }

    // キャラ名から決定的に色を選ぶ（アバター用）。見た目だけの要素なのでハッシュは単純でよい。
    const AVATAR_PALETTE = [
        '#6366f1', '#0ea5e9', '#16a34a', '#ea580c', '#db2777',
        '#7c3aed', '#0d9488', '#ca8a04', '#e11d48', '#2563eb',
    ];
    function avatarColorFor(name) {
        const str = String(name || '?');
        let hash = 0;
        for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
        return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
    }

    /** 一覧の絵。画像が無いか読めない時は、名前の頭文字を見せる。 */
    function drawAvatar(avatar, character) {
        const initial = String(character.name || '?').trim().charAt(0) || '?';
        avatar.textContent = initial;
        if (!character.data?.image) return;
        const img = document.createElement('img');
        img.alt = '';
        img.onerror = () => { avatar.textContent = initial; };
        global.PortraitScene.show(img, character.data.image);
        avatar.replaceChildren(img);
    }

    // メインメニューの下の全幅の画面（#characters）として、渡された枠の中に描く（E02 Part 6・18）。
    function mountOwnedCharacters(host) {
        const panel = document.createElement('div');
        panel.className = 'owned-chars-modal-content';

        panel.innerHTML = `
            <div class="owned-chars-modal">
                <div class="owned-chars-banner">
                    <div>
                        <h3>🧑‍🎨 マイキャラクター</h3>
                        <div class="owned-chars-banner-sub">情報の確認・立ち絵の設定・成長をここから行えます</div>
                    </div>
                    <button id="owned-chars-new-btn" class="bo-btn bo-btn--sm bo-btn--accent">＋ 新規作成</button>
                </div>
                <div class="owned-chars-body">
                    <div class="owned-chars-layout">
                        <div id="owned-chars-list" class="owned-chars-list">
                            <div class="owned-chars-muted">読み込み中…</div>
                        </div>
                        <div class="owned-chars-sidebar">
                            <div class="owned-chars-section owned-chars-section--import">
                                <div class="owned-chars-section-title">📋 JSONから追加</div>
                                <textarea id="owned-chars-import-text" rows="5" style="width:100%; box-sizing:border-box; font-family:inherit;"
                                    placeholder='キャラ作成ツールの出力JSON（{"kind":"character","data":{...}}）を貼り付け'></textarea>
                                <div style="margin-top:8px;">
                                    <button id="owned-chars-import-btn" class="bo-btn bo-btn--sm">保存</button>
                                </div>
                                <div id="owned-chars-import-msg" style="margin-top:6px; font-size:0.85em;"></div>
                            </div>
                            <div class="owned-chars-section owned-chars-section--tips">
                                💡 「編集」からキャラ作成ツールを開くと、残り経験値がツール側の上限表示に自動で反映されます。ルームへはキャラ追加ウィザードの「持ちキャラから選ぶ」で投入できます。
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        host.replaceChildren(panel);

        const listEl = panel.querySelector('#owned-chars-list');
        const importText = panel.querySelector('#owned-chars-import-text');
        const importBtn = panel.querySelector('#owned-chars-import-btn');
        const importMsg = panel.querySelector('#owned-chars-import-msg');

        panel.querySelector('#owned-chars-new-btn')?.addEventListener('click', () => openCharaCreator());

        async function loadList() {
            listEl.innerHTML = '<div class="owned-chars-muted">読み込み中…</div>';
            try {
                const resp = await fetchJson('/api/owned_characters');
                if (!resp.ok) throw new Error('一覧の取得に失敗しました。');
                const body = await resp.json();
                renderList(Array.isArray(body.characters) ? body.characters : []);
            } catch (err) {
                listEl.innerHTML = `<div class="screen-error">${escapeHtml(err.message || String(err))}</div>`;
            }
        }

        function renderList(characters) {
            if (!characters.length) {
                listEl.innerHTML = `
                    <div class="owned-chars-empty">
                        <div style="font-size:2.4rem; margin-bottom:8px;">🗡️</div>
                        <div style="margin-bottom:14px;">持ちキャラはまだありません。</div>
                        <button id="owned-chars-empty-new-btn" class="bo-btn bo-btn--sm bo-btn--accent">＋ 最初のキャラクターを作成</button>
                    </div>
                `;
                listEl.querySelector('#owned-chars-empty-new-btn')?.addEventListener('click', () => openCharaCreator());
                return;
            }
            listEl.innerHTML = characters.map((c) => {
                const updated = c.updated_at ? new Date(c.updated_at).toLocaleDateString() : '-';
                const remaining = Number.isFinite(c.remaining_exp) ? c.remaining_exp : (c.exp_total ?? 0);
                const radianceRemaining = Number.isFinite(c.radiance_remaining) ? c.radiance_remaining : 0;
                const cleared = c.cleared_hollow_tiers?.at(-1);
                const avatarColor = avatarColorFor(c.name);
                const speedRange = SpeedRange.calculate(c.data?.params);
                return `
                    <div class="owned-chars-card" style="border-left-color:${avatarColor};" data-id="${escapeHtml(c.id)}">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
                            <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                                <button type="button" class="owned-chars-avatar owned-chars-image-btn" data-id="${escapeHtml(c.id)}" style="background:${avatarColor};" title="画像を設定"></button>
                                <div style="min-width:0;">
                                    <div style="font-weight:700; font-size:1.02rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(c.name)}</div>
                                    <div class="owned-chars-meta">残り経験値 <strong class="owned-chars-exp">${escapeHtml(remaining)}</strong> ・ 残り通過点 <strong class="owned-chars-pass">${escapeHtml(radianceRemaining)}</strong>${cleared ? ` ・ <strong class="owned-chars-hollow-clear">T${escapeHtml(cleared)} 踏破</strong>` : ''} ・ 更新 ${escapeHtml(updated)}</div>
                                </div>
                            </div>
                            <div style="flex:0 0 auto; display:flex; gap:6px;">
                                <button class="bo-btn bo-btn--xs owned-chars-detail-btn" data-id="${escapeHtml(c.id)}" title="能力値・スキル・持ち物を見る">📖 詳細</button>
                                <button class="bo-btn bo-btn--xs owned-chars-image-btn" data-id="${escapeHtml(c.id)}" title="立ち絵を選ぶ・工房で作る">🖼️ 画像</button>
                                <button class="owned-chars-icon-btn owned-chars-icon-btn--growth owned-chars-growth-btn" data-id="${escapeHtml(c.id)}" title="成長（スキル習得・速度スタイル）">🌱</button>
                                <button class="owned-chars-icon-btn owned-chars-icon-btn--edit owned-chars-edit-btn" data-id="${escapeHtml(c.id)}" title="キャラ作成ツールで編集">📝</button>
                                <button class="owned-chars-icon-btn owned-chars-icon-btn--export owned-chars-export-btn" data-id="${escapeHtml(c.id)}" title="JSONを出力">📤</button>
                                <button class="owned-chars-icon-btn owned-chars-icon-btn--delete owned-chars-delete-btn" data-id="${escapeHtml(c.id)}" title="削除">🗑️</button>
                            </div>
                        </div>
                        <div class="owned-chars-growth-panel" data-id="${escapeHtml(c.id)}" data-remaining-exp="${remaining}" data-remaining-radiance="${radianceRemaining}" hidden>
                            <div class="owned-chars-growth-lead">
                                通過点・シナリオ経験を使って、輝化スキルや新たな戦闘スキルを習得できます。
                            </div>
                            <div style="display:flex; gap:6px; margin-bottom:8px; flex-wrap:wrap;">
                                <select class="owned-chars-growth-type" style="padding:4px;">
                                    <option value="normal">⚔️ 戦闘スキル</option>
                                    <option value="radiance">✨ 輝化スキル</option>
                                </select>
                                <select class="owned-chars-growth-category" style="padding:4px;"></select>
                                <select class="owned-chars-growth-skill-select" style="flex:1; min-width:160px; padding:4px;">
                                    <option value="">-- スキルを選択 --</option>
                                </select>
                                <button type="button" class="bo-btn bo-btn--xs owned-chars-growth-add-pending-btn">＋ 予定に追加</button>
                            </div>
                            <div class="owned-chars-growth-preview">
                                スキルを選択すると、ここに効果とコストが表示されます。
                            </div>
                            <div class="owned-chars-growth-pending" style="margin-bottom:8px; font-size:0.82em;">
                                <span class="owned-chars-muted">習得予定のスキルはまだありません。</span>
                            </div>
                            <div class="owned-chars-growth-budget">
                                消費予定 経験値: 0 / 残り ${remaining} ・ 消費予定 通過点: 0 / 残り ${radianceRemaining}
                            </div>
                            <button class="bo-btn bo-btn--sm owned-chars-growth-apply-btn" data-id="${escapeHtml(c.id)}">成長を適用</button>
                            <span class="owned-chars-growth-msg" style="margin-left:8px; font-size:0.85em;"></span>
                            <fieldset class="owned-chars-growth-speed">
                                <legend>速度スタイル（消費なし）</legend>
                                <p data-speed-current>${SpeedRange.describe(speedRange)}</p>
                                <label>速度スタイル <select data-owned-speed-style>${SpeedRange.options(speedRange.style)}</select></label>
                                <button type="button" class="bo-btn bo-btn--sm" data-save-speed-style disabled>速度スタイルを保存</button>
                                <p data-speed-preview role="status" hidden></p>
                                <span data-speed-message role="status"></span>
                            </fieldset>
                        </div>
                    </div>
                `;
            }).join('');

            const characterOf = (el) => characters.find((c) => String(c.id) === el.dataset.id);
            const avatarOf = (c) => listEl.querySelector(`.owned-chars-avatar[data-id="${CSS.escape(c.id)}"]`);
            characters.forEach((c) => drawAvatar(avatarOf(c), c));

            function chooseImage(character) {
                global.openImagePicker(async (selected) => {
                    try {
                        const resp = await fetchJson(`/api/owned_characters/${encodeURIComponent(character.id)}/portrait`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ image: selected.croppedUrl || selected.url, imageOriginal: selected.originalUrl || selected.url }),
                        });
                        const body = await resp.json().catch(() => ({}));
                        if (!resp.ok) throw new Error(body.error || '画像を保存できませんでした。');
                        character.data = body.character.data;
                        const avatar = avatarOf(character);
                        if (avatar) drawAvatar(avatar, character);
                        if (document.querySelector('[data-sheet-image]')) openSheet(character);
                    } catch (err) {
                        global.showAppNotice(err.message || String(err), { kind: 'error' });
                    }
                }, 'character', character.data?.imageOriginal || character.data?.image);
            }
            const openSheet = (character) => global.openCharacterSheet(character, () => chooseImage(character));

            listEl.querySelectorAll('.owned-chars-image-btn').forEach((btn) => {
                btn.addEventListener('click', () => chooseImage(characterOf(btn)));
            });
            listEl.querySelectorAll('.owned-chars-detail-btn').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    await Promise.all([ensureSkillData(), ensureRadianceData(),
                        global.allPassiveData || global.reloadResourceCatalogData('passive'),
                        Object.keys(global.allItemData || {}).length || global.loadItemData()]);
                    openSheet(characterOf(btn));
                });
            });

            listEl.querySelectorAll('.owned-chars-growth-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const panelEl = listEl.querySelector(`.owned-chars-growth-panel[data-id="${CSS.escape(id)}"]`);
                    if (!panelEl) return;
                    const willOpen = panelEl.hidden;
                    panelEl.hidden = !willOpen;
                    if (willOpen && !panelEl.dataset.initialized) {
                        panelEl.dataset.initialized = '1';
                        initGrowthPicker(panelEl);
                        initSpeedStyle(panelEl, characters.find(character => String(character.id) === id));
                    }
                });
            });

            // 成長パネル: 種別/カテゴリ変更でスキルselectを再構築する。
            function populateSkillSelect(panelEl) {
                const type = panelEl.querySelector('.owned-chars-growth-type').value;
                const categorySelect = panelEl.querySelector('.owned-chars-growth-category');
                const skillSelect = panelEl.querySelector('.owned-chars-growth-skill-select');
                const pending = panelEl._pending || { skills: [], radiance: [] };

                if (type === 'radiance') {
                    categorySelect.style.display = 'none';
                    const radianceData = global.radianceSkillData || {};
                    const entries = Object.values(radianceData).filter((s) => s && s.id);
                    entries.sort((a, b) => String(a.id).localeCompare(String(b.id)));
                    skillSelect.innerHTML = '<option value="">-- スキルを選択 --</option>' + entries
                        .filter((s) => !pending.radiance.includes(s.id))
                        .map((s) => `<option value="${escapeHtml(s.id)}">[${escapeHtml(s.id)}] ${escapeHtml(s.name)}（コスト:${escapeHtml(s.cost ?? 0)}）</option>`)
                        .join('');
                } else {
                    categorySelect.style.display = '';
                    const skillData = global.allSkillData || {};
                    const currentCategory = categorySelect.value || 'ALL';
                    const entries = Object.entries(skillData).map(([id, s]) => ({ id, ...s }));
                    if (!categorySelect.dataset.built) {
                        categorySelect.dataset.built = '1';
                        const present = new Set(entries.map((s) => skillCategoryOf(s.id)));
                        const categories = _SKILL_CATEGORY_ORDER.filter((cat) => present.has(cat))
                            .concat(Array.from(present).filter((cat) => !_SKILL_CATEGORY_ORDER.includes(cat)).sort());
                        categorySelect.innerHTML = '<option value="ALL">全カテゴリ</option>' + categories
                            .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join('');
                    }
                    const filtered = entries.filter((s) => currentCategory === 'ALL' || skillCategoryOf(s.id) === currentCategory);
                    filtered.sort((a, b) => String(a.id).localeCompare(String(b.id)));
                    skillSelect.innerHTML = '<option value="">-- スキルを選択 --</option>' + filtered
                        .filter((s) => !pending.skills.includes(s.id))
                        .map((s) => `<option value="${escapeHtml(s.id)}">[${escapeHtml(s.id)}] ${escapeHtml(s['デフォルト名称'] || '')}（取得コスト（経験値）: ${escapeHtml(s['取得コスト'] ?? 0)}）</option>`)
                        .join('');
                }
                renderPreview(panelEl);
            }

            function renderPreview(panelEl) {
                const type = panelEl.querySelector('.owned-chars-growth-type').value;
                const skillId = panelEl.querySelector('.owned-chars-growth-skill-select').value;
                const previewEl = panelEl.querySelector('.owned-chars-growth-preview');
                if (!skillId) {
                    previewEl.innerHTML = 'スキルを選択すると、ここに効果とコストが表示されます。';
                    return;
                }
                if (type === 'radiance') {
                    const s = (global.radianceSkillData || {})[skillId];
                    if (!s) { previewEl.innerHTML = ''; return; }
                    previewEl.innerHTML = `
                        <div style="font-weight:700; margin-bottom:4px;">✨ ${escapeHtml(s.name)}（ID: ${escapeHtml(s.id)}）</div>
                        <div>コスト（通過点）: ${escapeHtml(s.cost ?? 0)}</div>
                        <div>効果: ${global.formatGlossaryMarkupToHTML(s.description || '(記載なし)')}</div>
                        ${s.flavor ? `<div class="owned-chars-flavor">${escapeHtml(s.flavor)}</div>` : ''}
                    `;
                } else {
                    const s = (global.allSkillData || {})[skillId];
                    if (!s) { previewEl.innerHTML = ''; return; }
                    previewEl.innerHTML = `
                        <div style="font-weight:700; margin-bottom:4px;">⚔️ ${escapeHtml(s['デフォルト名称'] || skillId)}（ID: ${escapeHtml(skillId)}）</div>
                        <div>分類/距離/属性: ${escapeHtml(s['分類'] || '-')} / ${escapeHtml(s['距離'] || '-')} / ${escapeHtml(s['属性'] || '-')}</div>
                        <div>取得コスト（経験値）: ${escapeHtml(s['取得コスト'] ?? 0)}</div>
                        ${s['コスト'] ? `<div>コスト: ${global.formatGlossaryMarkupToHTML(s['コスト'])}</div>` : ''}
                        ${s['特記'] ? `<div>特記: ${global.formatGlossaryMarkupToHTML(s['特記'])}</div>` : ''}
                        ${s['発動時効果'] ? `<div>発動時効果:</div>${global.SkillEffectText.html(s['発動時効果'], { command: s['チャットパレット'], markupToHtml: global.formatGlossaryMarkupToHTML })}` : ''}
                    `;
                }
            }

            function renderPending(panelEl) {
                const pending = panelEl._pending || { skills: [], radiance: [] };
                const pendingEl = panelEl.querySelector('.owned-chars-growth-pending');
                const budgetEl = panelEl.querySelector('.owned-chars-growth-budget');
                const remainingExp = parseInt(panelEl.getAttribute('data-remaining-exp'), 10) || 0;
                const remainingRadiance = parseInt(panelEl.getAttribute('data-remaining-radiance'), 10) || 0;

                const skillData = global.allSkillData || {};
                const radianceData = global.radianceSkillData || {};

                const skillCost = pending.skills.reduce((sum, id) => sum + (parseInt((skillData[id] || {})['取得コスト'], 10) || 0), 0);
                const radianceCost = pending.radiance.reduce((sum, id) => sum + (parseInt((radianceData[id] || {}).cost, 10) || 0), 0);

                const chips = [];
                pending.skills.forEach((id) => {
                    const name = (skillData[id] || {})['デフォルト名称'] || id;
                    chips.push(`<span class="owned-chars-growth-chip" data-kind="skill" data-gem="sapphire" data-id="${escapeHtml(id)}">⚔️ ${escapeHtml(name)}<button type="button" data-kind="skill" data-id="${escapeHtml(id)}" class="owned-chars-growth-chip-remove" aria-label="外す">×</button></span>`);
                });
                pending.radiance.forEach((id) => {
                    const name = (radianceData[id] || {}).name || id;
                    chips.push(`<span class="owned-chars-growth-chip" data-kind="radiance" data-gem="amethyst" data-id="${escapeHtml(id)}">✨ ${escapeHtml(name)}<button type="button" data-kind="radiance" data-id="${escapeHtml(id)}" class="owned-chars-growth-chip-remove" aria-label="外す">×</button></span>`);
                });

                pendingEl.innerHTML = chips.length
                    ? chips.join('')
                    : '<span class="owned-chars-muted">習得予定のスキルはまだありません。</span>';

                pendingEl.querySelectorAll('.owned-chars-growth-chip-remove').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const kind = btn.getAttribute('data-kind');
                        const id = btn.getAttribute('data-id');
                        if (kind === 'skill') {
                            panelEl._pending.skills = panelEl._pending.skills.filter((x) => x !== id);
                        } else {
                            panelEl._pending.radiance = panelEl._pending.radiance.filter((x) => x !== id);
                        }
                        populateSkillSelect(panelEl);
                        renderPending(panelEl);
                    });
                });

                const tone = over => over ? 'error' : 'ok';
                budgetEl.innerHTML = `消費予定 経験値: <strong data-tone="${tone(skillCost > remainingExp)}">${skillCost}</strong> / 残り ${remainingExp} ・ 消費予定 通過点: <strong data-tone="${tone(radianceCost > remainingRadiance)}">${radianceCost}</strong> / 残り ${remainingRadiance}`;
            }

            function initSpeedStyle(panelEl, character) {
                const select = panelEl.querySelector('[data-owned-speed-style]');
                const save = panelEl.querySelector('[data-save-speed-style]');
                const current = panelEl.querySelector('[data-speed-current]');
                const preview = panelEl.querySelector('[data-speed-preview]');
                const message = panelEl.querySelector('[data-speed-message]');
                const render = () => {
                    const range = SpeedRange.calculate(character.data?.params);
                    const proposed = SpeedRange.calculate(character.data?.params, select.value);
                    current.textContent = SpeedRange.describe(range);
                    save.disabled = preview.hidden = proposed.style === range.style;
                    preview.textContent = '変更後 ' + SpeedRange.describe(proposed);
                };
                select.addEventListener('change', () => {
                    message.textContent = '';
                    render();
                });
                save.addEventListener('click', async () => {
                    select.disabled = save.disabled = true;
                    message.textContent = '';
                    try {
                        const id = encodeURIComponent(character.id);
                        const resp = await fetchJson('/api/owned_characters/' + id + '/speed_style', {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ speed_style: select.value }),
                        });
                        const body = await resp.json();
                        if (!resp.ok) throw new Error(body.error || '速度スタイルを保存できませんでした。');
                        character.data = body.character.data;
                        message.textContent = '速度スタイルを保存しました。';
                    } catch (err) {
                        message.textContent = err.message || String(err);
                    } finally {
                        select.disabled = false;
                        render();
                    }
                });
            }

            async function initGrowthPicker(panelEl) {
                panelEl._pending = { skills: [], radiance: [] };
                await Promise.all([ensureSkillData(), ensureRadianceData()]);
                populateSkillSelect(panelEl);
                renderPending(panelEl);

                panelEl.querySelector('.owned-chars-growth-type').addEventListener('change', () => populateSkillSelect(panelEl));
                panelEl.querySelector('.owned-chars-growth-category').addEventListener('change', () => populateSkillSelect(panelEl));
                panelEl.querySelector('.owned-chars-growth-skill-select').addEventListener('change', () => renderPreview(panelEl));
                panelEl.querySelector('.owned-chars-growth-add-pending-btn').addEventListener('click', () => {
                    const type = panelEl.querySelector('.owned-chars-growth-type').value;
                    const skillSelect = panelEl.querySelector('.owned-chars-growth-skill-select');
                    const skillId = skillSelect.value;
                    if (!skillId) return;
                    if (type === 'radiance') {
                        panelEl._pending.radiance.push(skillId);
                    } else {
                        panelEl._pending.skills.push(skillId);
                    }
                    populateSkillSelect(panelEl);
                    renderPending(panelEl);
                });
            }

            listEl.querySelectorAll('.owned-chars-growth-apply-btn').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-id');
                    const panelEl = listEl.querySelector(`.owned-chars-growth-panel[data-id="${CSS.escape(id)}"]`);
                    const msgEl = panelEl.querySelector('.owned-chars-growth-msg');
                    const pending = panelEl._pending || { skills: [], radiance: [] };

                    if (!pending.skills.length && !pending.radiance.length) {
                        msgEl.textContent = '習得するスキルを1つ以上選んで「＋ 予定に追加」してください。';
                        msgEl.dataset.tone = 'error';
                        return;
                    }

                    try {
                        const resp = await fetchJson(`/api/owned_characters/${encodeURIComponent(id)}/growth`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ add_skill_ids: pending.skills, add_radiance_ids: pending.radiance }),
                        });
                        const body = await resp.json().catch(() => ({}));
                        if (!resp.ok) throw new Error(body.error || '成長に失敗しました。');
                        msgEl.textContent = '成長を適用しました。';
                        msgEl.dataset.tone = 'ok';
                        await loadList();
                    } catch (err) {
                        msgEl.textContent = err.message || String(err);
                        msgEl.dataset.tone = 'error';
                    }
                });
            });

            listEl.querySelectorAll('.owned-chars-edit-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    if (!id) return;
                    openCharaCreator(id);
                });
            });

            listEl.querySelectorAll('.owned-chars-delete-btn').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-id');
                    if (!id) return;
                    const ok = await global.showAppConfirm('この持ちキャラを削除しますか？', {defaultFocus: 'cancel', title: '持ちキャラの削除', confirmText: '削除'});
                    if (!ok) return;
                    try {
                        const resp = await fetchJson(`/api/owned_characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
                        if (!resp.ok) throw new Error('削除に失敗しました。');
                        await loadList();
                    } catch (err) {
                        window.showAppNotice(err.message || String(err), {kind: 'error'});
                    }
                });
            });

            listEl.querySelectorAll('.owned-chars-export-btn').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-id');
                    const character = characters.find((c) => c.id === id);
                    if (!character) return;
                    const blob = new Blob(
                        [JSON.stringify({ kind: 'character', data: character.data }, null, 2)],
                        { type: 'application/json' },
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${character.name || 'character'}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                });
            });
        }

        importBtn.addEventListener('click', async () => {
            const text = importText.value.trim();
            if (!text) {
                importMsg.textContent = 'JSONを貼り付けてください。';
                importMsg.dataset.tone = 'error';
                return;
            }
            let payload;
            try {
                payload = JSON.parse(text);
            } catch (err) {
                importMsg.textContent = `JSONの形式が正しくありません: ${err.message}`;
                importMsg.dataset.tone = 'error';
                return;
            }
            try {
                const resp = await fetchJson('/api/owned_characters', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                const body = await resp.json().catch(() => ({}));
                if (!resp.ok) throw new Error(body.error || '保存に失敗しました。');
                importMsg.textContent = '保存しました。';
                importMsg.dataset.tone = 'ok';
                importText.value = '';
                await loadList();
            } catch (err) {
                importMsg.textContent = err.message || String(err);
                importMsg.dataset.tone = 'error';
            }
        });

        loadList();
        return { destroy: () => host.replaceChildren() };
    }

    global.mountOwnedCharacters = mountOwnedCharacters;
})(window);
