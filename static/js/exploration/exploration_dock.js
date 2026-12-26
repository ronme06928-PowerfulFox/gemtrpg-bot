// static/js/exploration/exploration_dock.js

// グローバル変数
if (!window.ExplorationDock) {
    window.ExplorationDock = {};
}

(function (scope) {
    function renderExplorationDock(dock, isGM) {
        if (!dock.querySelector('#dock-exploration-roll-icon') ||
            isGM !== Boolean(dock.querySelector('#dock-to-battle-btn'))) {
            const explore = createDockGroup('探索');
            if (isGM) {
                explore.append(createDockButton('dock-background-icon', '背景変更', openExplorationBgPicker, 'image-picker-modal'));
            }
            explore.append(createDockButton('dock-exploration-roll-icon', '探索判定', openExplorationCheckWindow, 'exp-roll-modal'));

            const character = createDockGroup('キャラ');
            character.id = 'dock-character-group';
            character.append(
                createDockButton('dock-add-char-icon', 'キャラクター追加', () => openCharLoadModal(), 'char-load-modal-backdrop'),
                createDockButton('dock-staging-icon', '未配置キャラクター', () => toggleStagingAreaOverlay(), 'staging-overlay'),
                createDockButton('dock-quick-edit-icon', '簡易ステータス編集', () => openQuickEditModal(), 'quick-edit-modal-backdrop'),
            );

            const reference = createDockGroup('参照・設定');
            const sound = createDockButton('dock-sound-toggle-icon', '効果音', () => toggleSoundMenu(sound));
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
