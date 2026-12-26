/**
 * 立ち絵の見分け。外周が透明な絵は余白を切って枠なしで立て、それ以外は立て札に入れる。
 * 工房の絵は記録から描き、背景を選んでいれば立て札に入れて後ろに重ねる。
 */

const SAMPLE = 128;
const HEIGHT = 640;

// 切り出しの端のにじみ（わずかな半透明）では枠なしにしない。
export function transparentEdge(pixels, w, h) {
    const clear = (x, y) => pixels[(y * w + x) * 4 + 3] < 128;
    for (let x = 0; x < w; x++) if (clear(x, 0) || clear(x, h - 1)) return true;
    for (let y = 0; y < h; y++) if (clear(0, y) || clear(w - 1, y)) return true;
    return false;
}

export function opaqueBounds(pixels, w, h) {
    let left = w, top = h, right = -1, bottom = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (pixels[(y * w + x) * 4 + 3] < 16) continue;
            left = Math.min(left, x); right = Math.max(right, x);
            top = Math.min(top, y); bottom = y;
        }
    }
    return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function drawn(img, limit) {
    const scale = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
}

const browser = {
    load(url, cors) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            if (cors) img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
    },
    read(img) {
        const canvas = drawn(img, SAMPLE), { width: w, height: h } = canvas;
        return { pixels: canvas.getContext('2d').getImageData(0, 0, w, h).data, w, h };
    },
    // box は見本の大きさでの範囲。元の絵の大きさへ戻して切る。
    trim(img, box, sample) {
        const kx = img.naturalWidth / sample.w, ky = img.naturalHeight / sample.h;
        const [x, y, w, h] = [box.x * kx, box.y * ky, box.w * kx, box.h * ky];
        const scale = Math.min(1, HEIGHT / h);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext('2d').drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
        return new Promise((resolve, reject) => canvas.toBlob(
            blob => blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('trim failed'))));
    },
};

async function inspect(url, tools) {
    const picture = await window.PortraitFigure.draw(url);
    if (window.PortraitScene.of(url)) return { kind: 'plate', src: url };
    try {
        const img = await tools.load(picture, true);
        const sample = tools.read(img);
        const box = transparentEdge(sample.pixels, sample.w, sample.h)
            && opaqueBounds(sample.pixels, sample.w, sample.h);
        // 工房の絵は上の余白を残し、体格による背の差を出す。
        if (box && window.PortraitFigure.read(url)) { box.h += box.y; box.y = 0; }
        return box ? { kind: 'cutout', src: await tools.trim(img, box, sample) } : { kind: 'plate', src: picture };
    } catch {
        // 画素を読む許可がない絵も、そのまま表示することはできる。
        await tools.load(picture, false);
        return { kind: 'plate', src: picture };
    }
}

const known = new Map();

export function portraitOf(url, tools = browser) {
    if (!url) return Promise.resolve({ kind: 'initial' });
    if (!known.has(url)) {
        known.set(url, inspect(url, tools).catch(() => {
            known.delete(url);
            return { kind: 'initial' };
        }));
    }
    return known.get(url);
}
