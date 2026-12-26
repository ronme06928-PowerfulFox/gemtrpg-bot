/* ========================================
   Image Picker Component
   画像選択モーダルコンポーネント
======================================== */

/**
 * 画像選択モーダルを開く
 * @param {Function} onSelect - 画像選択時のコールバック関数 (引数: { url, id, name })
 * @param {string} pickType - 選択タイプ ('character' | 'background') - デフォルト 'character'
 */
function openImagePicker(onSelect, pickType = 'character') {
    // 既存のモーダルを削除
    const existing = document.getElementById('image-picker-modal');
    if (existing) existing.remove();

    // モーダル作成
    const modal = document.createElement('div');
    modal.id = 'image-picker-modal';
    modal.dataset.pickType = pickType;
    modal.className = 'modal-backdrop';
    modal.style.display = 'flex';
    modal.style.zIndex = '10000'; // ★ 設定パネルより上に表示

    const titlePrefix = pickType === 'background' ? '背景' : '画像';

    modal.innerHTML = `
        <div class="modal-content image-picker-content" style="max-width: 800px; width: 90%; height: 85vh; max-height: 800px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden;">
            <div class="modal-header" style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 20px 24px;
                margin: 0;
            ">
                <h3 style="margin: 0; font-size: 1.4em; font-weight: 600;">🖼️ ${titlePrefix}を選択</h3>
                <button class="modal-close-btn btn-set" aria-label="閉じる">×</button>
            </div>

            <div style="padding: 20px; flex: 1; overflow-y: auto; display: flex; flex-direction: column;">
                <!-- タブナビゲーション -->
                <div class="image-picker-tabs" style="display: flex; gap: 10px; margin-bottom: 20px; border-bottom: 2px solid var(--ui-control); flex-shrink: 0;">
                    <button class="tab-btn active" data-tab="gallery">📚 ギャラリー</button>
                    <button class="tab-btn" data-tab="upload">⬆️ 新規アップロード</button>
                    <button class="tab-btn" data-tab="defaults">✨ デフォルト素材</button>
                    ${pickType === 'background' ? '' : '<button class="btn-set is-primary image-picker-maker">🧵 工房で作る</button>'}
                </div>

                <!-- タブコンテンツ -->
                <div class="tab-content" style="flex: 1; overflow-y: auto;">
                    <!-- ギャラリータブ -->
                    <div class="tab-pane active" data-pane="gallery">
                        <div style="margin-bottom: 15px;">
                            <input type="text" id="image-search-input" placeholder="🔍 画像名で検索..." style="width: 100%; padding: 12px 16px; border: 2px solid var(--ui-control); border-radius: 8px; font-size: 1em; transition: border-color 0.2s;">
                        </div>
                        <div id="gallery-images" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; padding: 4px;">
                            <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--ui-sub);">
                                <div style="font-size: 3em; margin-bottom: 10px;">🔄</div>
                                <div>読み込み中...</div>
                            </div>
                        </div>
                    </div>

                    <!-- アップロードタブ -->
                    <div class="tab-pane" data-pane="upload" style="display: none;">
                        <div style="border: 3px dashed var(--ui-control); border-radius: 12px; padding: 40px; text-align: center; background: var(--ui-soft); transition: all 0.3s;">
                            <input type="file" id="picker-file-input" accept="image/*" style="display: none;">
                            <div id="upload-dropzone">
                                <p style="font-size: 3em; margin: 0 0 15px 0;">📷</p>
                                <p style="font-size: 1.2em; margin-bottom: 15px; font-weight: 600; color: var(--ui-text);">画像をドロップ または クリックして選択</p>
                                <button class="btn-set is-primary" onclick="document.getElementById('picker-file-input').click()">ファイルを選択</button>
                            </div>
                            <div style="margin-top: 20px; text-align: left; max-width: 400px; margin-left: auto; margin-right: auto;">
                                <label style="display: block; margin-bottom: 8px; font-weight: bold; color: var(--ui-text);">画像タイプ:</label>
                                <select id="picker-image-type" style="width: 100%; padding: 10px 14px; border: 2px solid var(--ui-control); border-radius: 8px; font-size: 1em; margin-bottom: 15px;">
                                    <option value="character" ${pickType === 'character' ? 'selected' : ''}>キャラクター立ち絵</option>
                                    <option value="background" ${pickType === 'background' ? 'selected' : ''}>背景画像</option>
                                </select>

                                <label style="display: block; margin-bottom: 8px; font-weight: bold; color: var(--ui-text);">画像名（省略可）:</label>
                                <input type="text" id="picker-image-name" placeholder="例: 戦士_男" style="width: 100%; padding: 10px 14px; border: 2px solid var(--ui-control); border-radius: 8px; font-size: 1em; margin-bottom: 15px;">

                                <div id="gm-only-option" style="display: none; margin-bottom: 15px; background: var(--ui-warn-soft); padding: 10px; border-radius: 8px; border: 1px solid var(--ui-line);">
                                    <label style="display: flex; align-items: center; cursor: pointer;">
                                        <input type="checkbox" id="picker-gm-only" style="width: 18px; height: 18px; margin-right: 8px;">
                                        <span style="font-weight: bold; color: var(--ui-warn);">🔒 GM限定画像として保存</span>
                                    </label>
                                    <div style="font-size: 0.85em; color: var(--ui-warn); margin-top: 4px; margin-left: 26px;">GM権限を持つユーザーのみ閲覧・使用できます</div>
                                </div>
                            </div>
                            <div id="upload-preview" style="margin-top: 20px; display: none;">
                                <img id="upload-preview-img" style="max-width: 240px; max-height: 240px; border: 3px solid var(--ui-control); border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
                                <p id="upload-status" style="margin-top: 15px; font-weight: bold; font-size: 1.1em;"></p>
                            </div>
                        </div>
                    </div>

                    <!-- デフォルト素材タブ -->
                    <div class="tab-pane" data-pane="defaults" style="display: none;">
                        <div id="default-images" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; max-height: 400px; overflow-y: auto; padding: 4px;">
                            <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--ui-sub);">
                                <div style="font-size: 3em; margin-bottom: 10px;">✨</div>
                                <div>デフォルト画像はまだありません</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    applySystemWindow(modal.querySelector('.modal-content'));
    document.body.appendChild(modal);

    // イベントハンドラ
    const closeBtn = modal.querySelector('.modal-close-btn');
    closeBtn.onclick = () => modal.remove();

    modal.onclick = (e) => {
        if (e.target === modal) modal.remove();
    };

    // タブ切り替え
    const tabBtns = modal.querySelectorAll('.tab-btn');
    const tabPanes = modal.querySelectorAll('.tab-pane');

    tabBtns.forEach(btn => {
        btn.onclick = () => {
            // タブボタンのアクティブ切り替え
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // タブコンテンツの表示切り替え
            const targetTab = btn.dataset.tab;
            tabPanes.forEach(pane => {
                if (pane.dataset.pane === targetTab) {
                    pane.style.display = 'block';
                    pane.classList.add('active');
                } else {
                    pane.style.display = 'none';
                    pane.classList.remove('active');
                }
            });
        };
    });

    const openMaker = setupPortraitMaker(modal, onSelect);
    const makerBtn = modal.querySelector('.image-picker-maker');
    if (makerBtn) makerBtn.onclick = () => openMaker();

    // ギャラリータブの初期化 (pickTypeを渡す)
    loadGalleryImages(modal, onSelect, '', pickType, openMaker);

    // アップロードタブの初期化
    setupUploadTab(modal, onSelect, pickType);

    // デフォルト画像タブの初期化 (pickTypeに関わらず一旦全部出す、あるいはフィルタする？今回はそのまま)
    loadDefaultImages(modal, onSelect, pickType);

    // 検索機能
    const searchInput = modal.querySelector('#image-search-input');
    let searchTimeout = null;
    searchInput.oninput = () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            loadGalleryImages(modal, onSelect, searchInput.value, pickType, openMaker);
        }, 300);
    };
}

function encodePickerWebp(source, maxEdge, crop) {
    const canvas = document.createElement('canvas');
    if (crop) {
        canvas.width = canvas.height = maxEdge;
    } else {
        const scale = Math.min(1, maxEdge / Math.max(source.naturalWidth, source.naturalHeight));
        canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('画像を描画できません');
    ctx.drawImage(source, ...(crop || []), 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob?.type === 'image/webp') resolve(blob);
            else reject(new Error('画像を WebP に変換できません'));
        }, 'image/webp', 0.8);
    });
}

async function preparePickerUpload(file, type) {
    if (file.type === 'image/gif') return file;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        throw new Error('PNG・JPEG・GIF・WebP の画像を選択してください');
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        return await encodePickerWebp(image, type === 'background' ? 1920 : 1024);
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function uploadPickerImage(file, {name, type, visibility, build}) {
    const formData = new FormData();
    formData.append('file', file, file.name || 'image.webp');
    formData.append('name', name);
    formData.append('type', type);
    if (visibility === 'gm') formData.append('visibility', visibility);
    if (build) formData.append('build', JSON.stringify(build));
    const response = await fetch('/api/upload_image', {
        method: 'POST', body: formData, credentials: 'include'
    });
    const data = await response.json();
    if (!response.ok || !data.url) throw new Error(data.error || '画像を送信できません');
    return data;
}

/**
 * 立ち絵の工房を開く関数を返す。閉じても、画像を選ぶ窓がある間は作りかけの姿を残す。
 * 記録（build）を渡すと、その姿から始める。
 * 工房は短いグローバル名を使う独立ページなので、枠で開く（static/portrait_maker/）。
 */
function setupPortraitMaker(modal, onSelect) {
    let layer = null;
    return build => {
        const opening = !layer;
        if (opening) {
            layer = document.createElement('div');
            layer.className = 'modal-backdrop portrait-maker-layer';
            layer.innerHTML = `
                <div class="modal-content portrait-maker-window">
                    <div class="modal-header">
                        <h3>🧵 立ち絵の工房</h3>
                        <button class="modal-close-btn btn-set" aria-label="画像の選択に戻る">×</button>
                    </div>
                    <iframe title="立ち絵の工房"></iframe>
                </div>
            `;
            applySystemWindow(layer.querySelector('.portrait-maker-window'));
            layer.querySelector('.modal-close-btn').onclick = () => { layer.style.display = 'none'; };
            layer.querySelector('iframe').onPortrait = async (blob, name, build) => {
                // 失敗は工房へ投げ返し、保存ボタンの隣に理由を出す。
                const file = await preparePickerUpload(blob, 'character');
                const uploaded = await uploadPickerImage(file, {name, type: 'character', build});
                if (!modal.isConnected) return;
                onSelect(makerSelection(uploaded, build));
                modal.remove();
            };
            modal.appendChild(layer);
        }
        if (opening || build) {
            const frame = layer.querySelector('iframe');
            frame.build = build;
            frame.src = `/static/portrait_maker/index.html?v=${portraitMakerVersion}`;
        }
        layer.style.display = 'flex';
    };
}

/** 工房の絵は透過した全身なので、切り抜かずに使う。後ろに重ねる背景は URL の印で伝える（scene.js）。 */
function makerSelection(image, build) {
    const url = image.url + (build.scene ? `#scene=${build.scene}` : '');
    return {...image, url, originalUrl: url, croppedUrl: url};
}

async function maybeCropImageSelection(imageData, pickType) {
    if (pickType !== 'character') {
        return {
            ...imageData,
            originalUrl: imageData.url,
            croppedUrl: imageData.url
        };
    }
    return openImageCropperModal(imageData);
}

function openImageCropperModal(imageData) {
    return new Promise((resolve) => {
        const existing = document.getElementById('image-cropper-modal');
        if (existing) existing.remove();

        const viewportSize = 320;
        const modal = document.createElement('div');
        modal.id = 'image-cropper-modal';
        modal.className = 'modal-backdrop';
        modal.style.display = 'flex';
        modal.style.zIndex = '11000';
        modal.innerHTML = `
            <div class="modal-content" style="width: 92%; max-width: 560px; padding: 18px; border-radius: 12px;">
                <h3 style="margin: 0 0 12px 0;">画像の表示範囲を調整</h3>
                <p style="margin: 0 0 12px 0; color: var(--ui-sub); font-size: 0.9em;">ズームとドラッグで切り抜き範囲を決めます。</p>
                <div id="crop-viewport" style="
                    width: ${viewportSize}px;
                    height: ${viewportSize}px;
                    margin: 0 auto 12px auto;
                    border: 2px solid var(--ui-control);
                    border-radius: 10px;
                    overflow: hidden;
                    position: relative;
                    background: var(--ui-soft);
                    touch-action: none;
                    cursor: grab;
                ">
                    <img id="crop-image" alt="crop preview" style="position: absolute; user-select: none; -webkit-user-drag: none; max-width: none; max-height: none;">
                </div>
                <div style="margin-bottom: 12px;">
                    <label for="crop-zoom" style="display:block; font-size:0.9em; margin-bottom:6px;">ズーム</label>
                    <input id="crop-zoom" type="range" min="1" max="4" step="0.01" value="1" style="width:100%;">
                </div>
                <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap: wrap;">
                    <button id="crop-cancel-btn" class="btn-set" type="button">キャンセル</button>
                    <button id="crop-original-btn" class="btn-set" type="button">元画像のまま使う</button>
                    <button id="crop-apply-btn" class="btn-set is-primary" type="button">切り抜いて決定</button>
                </div>
            </div>
        `;
        applySystemWindow(modal.querySelector('.modal-content'));
        document.body.appendChild(modal);

        const viewport = modal.querySelector('#crop-viewport');
        const imgEl = modal.querySelector('#crop-image');
        const zoomInput = modal.querySelector('#crop-zoom');
        const cancelBtn = modal.querySelector('#crop-cancel-btn');
        const originalBtn = modal.querySelector('#crop-original-btn');
        const applyBtn = modal.querySelector('#crop-apply-btn');
        applyBtn.disabled = true;
        let uploading = false;

        const sourceImg = new Image();
        let baseScale = 1;
        let zoom = 1;
        let offsetX = 0;
        let offsetY = 0;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragOriginX = 0;
        let dragOriginY = 0;
        let dragging = false;

        let resolved = false;
        const onMouseMove = (e) => moveDrag(e.clientX, e.clientY);
        const onMouseUp = () => endDrag();
        const onTouchMove = (e) => {
            if (!e.touches || !e.touches[0]) return;
            moveDrag(e.touches[0].clientX, e.touches[0].clientY);
        };
        const onTouchEnd = () => endDrag();

        const closeWith = (value) => {
            if (resolved) return;
            resolved = true;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
            modal.remove();
            resolve(value);
        };

        const clampOffsets = () => {
            const scale = baseScale * zoom;
            const w = sourceImg.naturalWidth * scale;
            const h = sourceImg.naturalHeight * scale;
            const maxX = Math.max(0, (w - viewportSize) / 2);
            const maxY = Math.max(0, (h - viewportSize) / 2);
            offsetX = Math.min(maxX, Math.max(-maxX, offsetX));
            offsetY = Math.min(maxY, Math.max(-maxY, offsetY));
        };

        const renderCropPreview = () => {
            const scale = baseScale * zoom;
            const w = sourceImg.naturalWidth * scale;
            const h = sourceImg.naturalHeight * scale;
            clampOffsets();
            const left = (viewportSize - w) / 2 + offsetX;
            const top = (viewportSize - h) / 2 + offsetY;
            imgEl.style.width = `${w}px`;
            imgEl.style.height = `${h}px`;
            imgEl.style.left = `${left}px`;
            imgEl.style.top = `${top}px`;
        };

        const startDrag = (clientX, clientY) => {
            dragging = true;
            dragStartX = clientX;
            dragStartY = clientY;
            dragOriginX = offsetX;
            dragOriginY = offsetY;
            viewport.style.cursor = 'grabbing';
        };

        const moveDrag = (clientX, clientY) => {
            if (!dragging) return;
            offsetX = dragOriginX + (clientX - dragStartX);
            offsetY = dragOriginY + (clientY - dragStartY);
            renderCropPreview();
        };

        const endDrag = () => {
            dragging = false;
            viewport.style.cursor = 'grab';
        };

        viewport.addEventListener('mousedown', (e) => {
            e.preventDefault();
            startDrag(e.clientX, e.clientY);
        });
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        viewport.addEventListener('touchstart', (e) => {
            if (!e.touches || !e.touches[0]) return;
            startDrag(e.touches[0].clientX, e.touches[0].clientY);
        }, { passive: true });
        window.addEventListener('touchmove', onTouchMove, { passive: true });
        window.addEventListener('touchend', onTouchEnd);

        zoomInput.addEventListener('input', () => {
            zoom = parseFloat(zoomInput.value) || 1;
            renderCropPreview();
        });

        const original = {
            ...imageData,
            originalUrl: imageData.url,
            croppedUrl: imageData.url
        };
        cancelBtn.onclick = () => {
            if (!uploading) closeWith(null);
        };
        originalBtn.onclick = () => {
            if (!uploading) closeWith(original);
        };

        applyBtn.onclick = async () => {
            if (applyBtn.disabled || resolved) return;
            uploading = true;
            applyBtn.disabled = cancelBtn.disabled = originalBtn.disabled = true;
            applyBtn.textContent = '送信中…';
            try {
                const scale = baseScale * zoom;
                const w = sourceImg.naturalWidth * scale;
                const h = sourceImg.naturalHeight * scale;
                const left = (viewportSize - w) / 2 + offsetX;
                const top = (viewportSize - h) / 2 + offsetY;
                const sxRaw = (0 - left) / scale;
                const syRaw = (0 - top) / scale;
                const swRaw = viewportSize / scale;
                const shRaw = viewportSize / scale;
                const sw = Math.min(sourceImg.naturalWidth, swRaw);
                const sh = Math.min(sourceImg.naturalHeight, shRaw);
                const sx = Math.max(0, Math.min(sourceImg.naturalWidth - sw, sxRaw));
                const sy = Math.max(0, Math.min(sourceImg.naturalHeight - sh, syRaw));

                const file = await encodePickerWebp(sourceImg, 512, [sx, sy, sw, sh]);
                const uploaded = await uploadPickerImage(file, {
                    type: 'crop',
                    name: imageData.name || '切り抜き',
                    visibility: imageData.visibility
                });
                closeWith({
                    ...imageData,
                    ...uploaded,
                    originalUrl: imageData.url,
                    croppedUrl: uploaded.url
                });
            } catch (err) {
                console.error('[ImagePicker] Crop error:', err);
                window.showAppNotice('画像の切り抜きに失敗しました。元画像を使用します。', {kind: 'error'});
                closeWith(original);
            }
        };

        modal.addEventListener('click', (e) => {
            if (e.target === modal && !uploading) closeWith(null);
        });

        sourceImg.onload = () => {
            baseScale = Math.max(viewportSize / sourceImg.naturalWidth, viewportSize / sourceImg.naturalHeight);
            zoom = 1;
            zoomInput.value = '1';
            offsetX = 0;
            offsetY = 0;
            imgEl.src = imageData.url;
            renderCropPreview();
            applyBtn.disabled = false;
        };
        sourceImg.onerror = () => {
            window.showAppNotice('画像の読み込みに失敗しました。元画像を使用します。', {kind: 'error'});
            closeWith(original);
        };
        sourceImg.crossOrigin = 'anonymous';
        sourceImg.src = imageData.url;
    });
}

/**
 * ギャラリー画像を読み込んで表示
 */
async function loadGalleryImages(modal, onSelect, query, pickType, openMaker) {
    const container = modal.querySelector('#gallery-images');
    container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: var(--ui-sub);">読み込み中...</div>';

    try {
        const params = new URLSearchParams();
        if (query) params.append('q', query);

        // pickTypeからAPIのtypeパラメータへ変換
        const apiType = (pickType === 'background') ? 'background' : 'user';
        params.append('type', apiType);

        const response = await fetch(`/api/images?${params.toString()}`, {
            credentials: 'include'
        });

        const images = await response.json();

        if (images.length === 0) {
            container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: var(--ui-sub);">画像がありません</div>';
            return;
        }

        container.innerHTML = '';
        images.forEach(img => {
            const card = createImageCard(img, async () => {
                // 印を持たない記録は、背景を焼き込んでいた頃の絵。
                const selected = typeof img.build?.scene === 'string' ? makerSelection(img, img.build)
                    : await maybeCropImageSelection(img, pickType);
                if (!selected) return;
                onSelect(selected);
                modal.remove();
            }, true); // ★ 削除ボタン有効
            if (img.build && pickType === 'character') {
                const remakeBtn = document.createElement('button');
                remakeBtn.className = 'btn-set image-card-remake';
                remakeBtn.textContent = '作り直す';
                remakeBtn.onclick = event => {
                    event.stopPropagation(); // 選択イベントを阻止
                    openMaker(img.build);
                };
                card.appendChild(remakeBtn);
            }
            container.appendChild(card);
        });

    } catch (err) {
        console.error('[ImagePicker] Error loading gallery:', err);
        container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: red;">読み込みエラー</div>';
    }
}

/**
 * デフォルト画像を読み込んで表示
 */
async function loadDefaultImages(modal, onSelect, pickType = 'character') {
    const container = modal.querySelector('#default-images');

    try {
        const response = await fetch(`/api/local_images?type=${pickType}`, {
            credentials: 'include'
        });

        const images = await response.json();

        if (images.length === 0) {
            container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: var(--ui-sub);">デフォルト画像はまだありません</div>';
            return;
        }

        container.innerHTML = '';
        images.forEach(img => {
            const card = createImageCard(img, async () => {
                const selected = await maybeCropImageSelection({ url: img.url, id: img.id, name: img.name }, pickType);
                if (!selected) return;
                onSelect(selected);
                modal.remove();
            }, false); // ★ 削除不可
            container.appendChild(card);
        });

    } catch (err) {
        console.error('[ImagePicker] Error loading defaults:', err);
    }
}

/**
 * 画像カード要素を作成
 * @param {Object} imageData
 * @param {Function} onClickCallback
 * @param {boolean} allowDelete 削除ボタンを表示するかどうか
 */
function createImageCard(imageData, onClickCallback, allowDelete = false) {
    const card = document.createElement('div');
    card.className = 'image-card';
    card.style.cssText = 'position: relative; border: 2px solid #ddd; border-radius: 4px; overflow: hidden; cursor: pointer; transition: all 0.2s; background: #f9f9f9;';

    card.innerHTML = `
        <div style="aspect-ratio: 1; background-image: url('${imageData.url}'); background-size: cover; background-position: center;">
             ${imageData.visibility === 'gm' ? '<div style="position:absolute; top:5px; left:5px; background:rgba(0,0,0,0.6); color:#ffc107; padding:2px 6px; border-radius:4px; font-size:0.8em; font-weight:bold;">🔒 GM</div>' : ''}
        </div>
        <div style="padding: 5px; font-size: 0.8em; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${imageData.name || '無題'}</div>
    `;

    // 工房の絵は全身なので、顔が切れないように上から見せる。
    if (imageData.build) card.firstElementChild.style.background = [`url('${imageData.url}') top / cover no-repeat`,
        PortraitScene.backdrop(imageData.build.scene || '')].filter(Boolean).join(', ');

    card.onclick = onClickCallback;

    card.onmouseenter = () => {
        card.style.borderColor = '#007bff';
        card.style.transform = 'scale(1.05)';
        const delBtn = card.querySelector('.delete-img-btn');
        if (delBtn) delBtn.style.display = 'flex';
    };

    card.onmouseleave = () => {
        card.style.borderColor = '#ddd';
        card.style.transform = 'scale(1)';
        const delBtn = card.querySelector('.delete-img-btn');
        if (delBtn) delBtn.style.display = 'none';
    };

    // ★ 削除ボタン
    if (allowDelete) {
        const delBtn = document.createElement('div');
        delBtn.className = 'delete-img-btn';
        delBtn.innerHTML = '🗑️'; // or ×
        delBtn.title = '削除';
        Object.assign(delBtn.style, {
            position: 'absolute',
            top: '5px',
            right: '5px',
            width: '24px',
            height: '24px',
            background: 'rgba(255, 68, 68, 0.9)',
            color: 'white',
            borderRadius: '4px',
            display: 'none', // Hoverで表示
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '14px',
            cursor: 'pointer',
            zIndex: '10'
        });

        delBtn.onclick = async (e) => {
            e.stopPropagation(); // 選択イベントを阻止
            if (await window.showAppConfirm(`画像「${imageData.name}」を完全に削除しますか？\n(クラウドからも削除されます)`, {
                defaultFocus: 'cancel',
                title: '画像削除',
                confirmText: '削除',
            })) {
                try {
                    const res = await fetch(`/api/images/${imageData.id}`, { method: 'DELETE' });
                    if (res.ok) {
                        card.remove(); // 画面から削除
                    } else {
                        const dat = await res.json();
                        window.showAppNotice('削除に失敗しました: ' + (dat.error || 'Unknown error'), {kind: 'error'});
                    }
                } catch (err) {
                    console.error(err);
                    window.showAppNotice('通信エラーが発生しました', {kind: 'error'});
                }
            }
        };
        card.appendChild(delBtn);
    }

    return card;
}

/**
 * アップロードタブの設定
 */
function setupUploadTab(modal, onSelect, pickType = 'character') {
    const fileInput = modal.querySelector('#picker-file-input');
    const nameInput = modal.querySelector('#picker-image-name');
    const typeSelect = modal.querySelector('#picker-image-type');
    const preview = modal.querySelector('#upload-preview');
    const previewImg = modal.querySelector('#upload-preview-img');
    const statusText = modal.querySelector('#upload-status');
    const dropzone = modal.querySelector('#upload-dropzone');
    const gmOnlyCheck = modal.querySelector('#picker-gm-only');
    const gmOnlyArea = modal.querySelector('#gm-only-option');

    // Show GM option if user is GM
    if (typeof currentUserAttribute !== 'undefined' && currentUserAttribute === 'GM') {
        gmOnlyArea.style.display = 'block';
    }

    // Create Upload Button dynamically
    const uploadBtn = document.createElement('button');
    uploadBtn.textContent = 'アップロード開始';
    uploadBtn.style.cssText = `
        display: none;
        margin-top: 15px;
        background: linear-gradient(135deg, #28a745 0%, #218838 100%);
        color: white;
        padding: 12px 32px;
        border: none;
        border-radius: 8px;
        font-size: 1.1em;
        font-weight: 600;
        cursor: pointer;
        width: 100%;
        max-width: 300px;
    `;
    preview.appendChild(uploadBtn);


    // ドラッグ＆ドロップ
    dropzone.ondragover = (e) => {
        e.preventDefault();
        dropzone.style.background = '#e3f2fd';
    };

    dropzone.ondragleave = () => {
        dropzone.style.background = '#f9f9f9';
    };

    dropzone.ondrop = (e) => {
        e.preventDefault();
        dropzone.style.background = '#f9f9f9';
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            fileInput.files = files;
            handleFileSelect();
        }
    };

    fileInput.onchange = handleFileSelect;

    function handleFileSelect() {
        const file = fileInput.files[0];
        if (!file) return;

        // Reset status
        statusText.textContent = '';
        uploadBtn.style.display = 'block'; // Show upload button

        // プレビュー表示
        const reader = new FileReader();
        reader.onload = (e) => {
            previewImg.src = e.target.result;
            preview.style.display = 'block';
        };
        reader.readAsDataURL(file);

        // 自動的にファイル名をセット（未入力の場合）
        if (!nameInput.value) {
            nameInput.value = file.name.replace(/\.[^/.]+$/, ''); // 拡張子を除去
        }
    }

    // Handle Upload Execution
    uploadBtn.onclick = async () => {
        if (uploadBtn.disabled) return;
        const file = fileInput.files[0];
        if (!file) {
            window.showAppNotice("ファイルが選択されていません", {kind: 'error'});
            return;
        }

        // Disable button to prevent double click
        uploadBtn.disabled = true;
        uploadBtn.textContent = 'アップロード中...';
        uploadBtn.style.opacity = '0.7';
        uploadBtn.style.cursor = 'not-allowed';

        statusText.textContent = 'アップロード中...';
        statusText.style.color = 'var(--ui-sub)';

        const type = typeSelect.value || pickType;
        const name = nameInput.value || file.name;
        const visibility = gmOnlyCheck?.checked ? 'gm' : 'public';
        try {
            const prepared = await preparePickerUpload(file, type);
            const data = await uploadPickerImage(prepared, {name, type, visibility});
            statusText.textContent = '✓ アップロード完了！';
            statusText.style.color = '#28a745';
            uploadBtn.style.display = 'none';
            if (!modal.isConnected) return;
            const selected = await maybeCropImageSelection(data, type);
            if (selected && modal.isConnected) {
                onSelect(selected);
                modal.remove();
            }
        } catch (err) {
            console.error('[ImagePicker] Upload error:', err);
            statusText.textContent = `✗ アップロード失敗: ${err.message}`;
            statusText.style.color = '#dc3545';
        } finally {
            uploadBtn.disabled = false;
            uploadBtn.textContent = 'アップロード開始';
            uploadBtn.style.opacity = '1';
            uploadBtn.style.cursor = 'pointer';
        }
    };
}
