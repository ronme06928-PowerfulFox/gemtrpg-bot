// static/js/exploration/exploration_dock.js

// グローバル変数
if (!window.ExplorationDock) {
    window.ExplorationDock = {};
}

(function (scope) {
    // 探索パラメータ定数
    const EXPLORATION_PARAMS = ['五感', '採取', '本能', '鑑定', '対話', '尋問', '諜報', '窃取', '隠密', '運動', '制作', '回避'];

    function renderExplorationDock(dock, isGM) {
        if (!dock.querySelector('#dock-exploration-roll-icon') ||
            isGM !== Boolean(dock.querySelector('#dock-to-battle-btn'))) {
            const explore = createDockGroup('探索');
            if (isGM) {
                explore.append(createDockButton('dock-background-icon', '背景変更', openExplorationBgPicker, 'image-picker-modal'));
            }
            explore.append(createDockButton('dock-exploration-roll-icon', '探索判定', openExplorationRollModal, 'exp-roll-modal'));

            const character = createDockGroup('キャラ');
            character.id = 'dock-character-group';
            character.append(
                createDockButton('dock-add-char-icon', 'キャラクター追加', () => openCharLoadModal(), 'char-load-modal-backdrop'),
                createDockButton('dock-staging-icon', '未配置キャラクター', () => toggleStagingAreaOverlay(), 'staging-overlay'),
                createDockButton('dock-quick-edit-icon', '簡易ステータス編集', () => openQuickEditModal(), 'quick-edit-modal-backdrop'),
            );

            const reference = createDockGroup('参照・設定');
            const sound = createDockButton('dock-sound-toggle-icon', 'SE切替', () => toggleSoundFxFromDock(sound));
            reference.append(createDockButton('dock-glossary-icon', '図鑑', () => openRoomEncyclopedia()), sound);

            dock.replaceChildren(explore, character, reference);
            if (isGM) {
                const back = createDockButton('dock-to-battle-btn', '戦闘パートへ戻る', returnToBattle);
                back.className += ' room-op room-op--progress';
                dock.append(back);
            }
        }

        dock.querySelector('#dock-quick-edit-icon').disabled = !battleState?.characters?.length;
        refreshSoundDockIcon(dock.querySelector('#dock-sound-toggle-icon'));
    }

    function createDockGroup(label) {
        const group = document.createElement('div');
        group.className = 'dock-group';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', label);
        return group;
    }

    function createDockButton(id, title, onClick, controls) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = id;
        button.className = 'dock-icon';
        button.title = title;
        button.setAttribute('aria-label', title);
        if (controls) button.setAttribute('aria-controls', controls);
        button.innerHTML = dockIconMarkup(id, false);
        button.onclick = onClick;
        return button;
    }

    async function returnToBattle() {
        if (await window.showAppConfirm('戦闘パートに戻りますか？', {
            title: '戦闘パートへ戻る',
            confirmText: '戻る',
        })) {
            socket.emit('request_change_mode', { room: currentRoomName, mode: 'battle' });
        }
    }

    // --- 背景変更モーダル ---
    function openExplorationBgPicker() {
        if (typeof openImagePicker === 'function') {
            openImagePicker((selectedImage) => {
                socket.emit('request_update_exploration_bg', {
                    room: currentRoomName,
                    image_url: selectedImage.url
                });
            }, 'background'); // ★ 背景モード
        } else {
            window.showAppNotice("画像ピッカーが見つかりません", {kind: 'error'});
        }
    }

    // --- 探索判定モーダル ---
    function isSelectableCharacterForExplorationRoll(char) {
        if (!char) return false;

        const hp = Number(char.hp || 0);
        if (!Number.isFinite(hp) || hp <= 0) return false;

        const x = Number(char.x);
        const y = Number(char.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return false;

        if (!!char.is_summoned) {
            const mode = String(char.summon_duration_mode || '').toLowerCase();
            if (mode === 'duration_rounds') {
                const remaining = Number(char.remaining_summon_rounds);
                if (Number.isFinite(remaining) && remaining <= 0) return false;
            }
        }

        return true;
    }

    function openExplorationRollModal() {
        // キャラクター選択 -> 技能選択 -> 難易度設定 -> ロール
        const modalHtml = `
            <div id="exp-roll-modal" class="modal-backdrop" style="display:flex;">
                <div class="modal-content" style="width:450px; border-radius:12px; overflow:hidden; padding:0; display:flex; flex-direction:column;">

                    <div class="modal-header" style="padding: 15px 20px; display:flex; justify-content:space-between; align-items:center;">
                        <div style="display:flex; align-items:center;">
                            <span data-heading-icon style="font-size: 1.5em; margin-right: 10px;">🎲</span>
                            <h3 style="margin:0; font-size: 1.2em;">探索判定</h3>
                        </div>
                        <button id="exp-roll-close" style="width: 30px; height: 30px; border-radius: 50%; cursor:pointer; font-size:1.2em; display:flex; align-items:center; justify-content:center;">×</button>
                    </div>

                    <div style="padding: 25px;">

                        <div style="margin-bottom:20px;">
                            <label style="display:block; font-weight:bold; color:var(--ui-sub); margin-bottom:5px;">キャラクター</label>
                            <select id="exp-roll-char-select" style="width:100%; padding:10px; border:1px solid var(--ui-control); border-radius:6px; background:var(--ui-input-bg); font-size:1em;">
                                <!-- Options populated by JS -->
                            </select>
                        </div>

                        <div style="margin-bottom:20px;">
                            <label style="display:block; font-weight:bold; color:var(--ui-sub); margin-bottom:5px;">使用技能</label>
                            <select id="exp-roll-skill-select" style="width:100%; padding:10px; border:1px solid var(--ui-control); border-radius:6px; background:var(--ui-input-bg); font-size:1em;">
                                ${EXPLORATION_PARAMS.map(p => `<option value="${p}">${p}</option>`).join('')}
                            </select>
                        </div>

                        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:15px; margin-bottom:25px;">
                            <div>
                                <label style="display:block; font-weight:bold; color:var(--ui-sub); margin-bottom:5px;">ダイス数</label>
                                <input type="number" id="exp-roll-dice-count" value="2" min="1" max="10"
                                    style="width:100%; padding:10px; border:1px solid var(--ui-control); border-radius:6px; font-weight:bold; text-align:center; font-size:1.1em;">
                            </div>
                            <div>
                                <label style="display:block; font-weight:bold; color:var(--ui-sub); margin-bottom:5px;">目標値 (任意)</label>
                                <input type="number" id="exp-roll-difficulty" value="0" min="0" placeholder="なし"
                                    style="width:100%; padding:10px; border:1px solid var(--ui-control); border-radius:6px; font-weight:bold; text-align:center; font-size:1.1em;">
                            </div>
                        </div>

                        <div style="display:flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--ui-line); padding-top: 20px;">
                            <button id="exp-roll-cancel" class="btn-set">キャンセル</button>
                            <button id="exp-roll-execute" class="btn-set is-primary">判定を実行</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);

        const modal = document.getElementById('exp-roll-modal');
        applySystemWindow(modal.querySelector('.modal-content'));
        const charSelect = document.getElementById('exp-roll-char-select');

        // キャラクターリスト設定
        let hasChar = false;
        if (battleState && battleState.characters) {
            battleState.characters.forEach(c => {
                // Hide incapacitated / unplaced / expired summons from roll candidates.
                if (!isSelectableCharacterForExplorationRoll(c)) return;
                // 自分のキャラ or GMなら全員
                // Candidate ownership check (after availability filter).
                if (currentUserAttribute === 'GM' || c.owner_id === currentUserId || c.owner === currentUsername) {
                    const opt = document.createElement('option');
                    opt.value = c.id;
                    opt.textContent = c.name;
                    charSelect.appendChild(opt);
                    hasChar = true;
                }
            });
        }

        if (!hasChar) {
            const opt = document.createElement('option');
            opt.textContent = "対象キャラクターがいません";
            charSelect.appendChild(opt);
            charSelect.disabled = true;
            document.getElementById('exp-roll-execute').disabled = true;
            document.getElementById('exp-roll-execute').style.opacity = 0.5;
        }

        // イベント
        const closeFunc = () => modal.remove();
        document.getElementById('exp-roll-cancel').onclick = closeFunc;
        document.getElementById('exp-roll-close').onclick = closeFunc;

        // 背景クリックで閉じる
        modal.onclick = (e) => {
            if (e.target === modal) closeFunc();
        };

        // ボタンのホバーエフェクト
        const closeBtn = document.getElementById('exp-roll-close');

        document.getElementById('exp-roll-execute').onclick = () => {
            const charId = charSelect.value;
            const skillName = document.getElementById('exp-roll-skill-select').value;
            const diceCount = document.getElementById('exp-roll-dice-count').value;
            const difficulty = document.getElementById('exp-roll-difficulty').value;

            if (!charId || charSelect.disabled) {
                window.showAppNotice("キャラクターを選択してください", {kind: 'error'});
                return;
            }

            // 技能レベルを取得
            const char = battleState.characters.find(c => c.id === charId);
            let skillLevel = 0;
            if (char && char.params) {
                // params の構造チェック (Array vs Object)
                if (Array.isArray(char.params)) {
                    const p = char.params.find(obj => obj.label === skillName);
                    if (p) skillLevel = parseInt(p.value, 10) || 0;
                } else {
                    skillLevel = parseInt(char.params[skillName], 10) || 0;
                }
            }

            // バリデーション
            if (diceCount < 1) {
                window.showAppNotice("ダイス数は1以上である必要があります", {kind: 'error'});
                return;
            }

            socket.emit('request_exploration_roll', {
                room: currentRoomName,
                char_id: charId,
                skill_name: skillName,
                skill_level: skillLevel,
                dice_count: diceCount,
                difficulty: difficulty
            });
            modal.remove();
        };
    }

    // --- 立ち絵追加モーダル (GM Only) ---
    function openTachieAddModal() {
        // 未配置のキャラクターから選択して Exploration View に追加（初期位置中央）
        // 簡易実装: 未配置リストを表示し、選択すると (100, 100) あたりに配置

        // ... (staging overlay の流用か、新規作成)
        // ここでは簡易的にプロンプトや単純なリストで実装
        const chars = battleState.characters.filter(c => {
            // まだ探索ビューにいないキャラ
            const locs = (battleState.exploration && battleState.exploration.tachie_locations) || {};
            return !locs[c.id];
        });

        if (chars.length === 0) {
            window.showAppNotice("追加できるキャラクターがいません（全員配置済みか、キャラがいません）", {kind: 'error'});
            return;
        }

        // 簡易モーダル
        let listHtml = chars.map(c => `
            <div class="tachie-select-item" data-id="${c.id}" style="padding:10px; border-bottom:1px solid #eee; cursor:pointer;">
                ${c.name}
            </div>
        `).join('');

        const modalHtml = `
            <div id="exp-add-modal" class="modal-backdrop" style="display:flex;">
                <div class="modal-content" style="width:300px; padding:20px;">
                    <h3>立ち絵追加</h3>
                    <div style="max-height:300px; overflow-y:auto;">${listHtml}</div>
                    <button id="exp-add-cancel" style="margin-top:10px; width:100%;">キャンセル</button>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHtml);

        const modal = document.getElementById('exp-add-modal');
        applySystemWindow(modal.querySelector('.modal-content'));
        modal.querySelectorAll('.tachie-select-item').forEach(item => {
            item.onclick = () => {
                const charId = item.dataset.id;
                socket.emit('request_update_tachie_location', {
                    room: currentRoomName,
                    char_id: charId,
                    x: 100,
                    y: 100,
                    scale: 1.0
                });
                modal.remove();
            };
        });
        document.getElementById('exp-add-cancel').onclick = () => modal.remove();
    }

    // --- Public API ---
    scope.render = renderExplorationDock;

})(window.ExplorationDock);
