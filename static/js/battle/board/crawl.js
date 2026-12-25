/** 収まらない文を自動で送る。少し待ってゆっくり下へ流し、最後で止めて先頭へ戻る。動きを減らす設定では3行ずつ切り替える。 */

const WAIT = 1500, SPEED = .024, HOLD = 1800, PAGE = 3500, STEP = 54;
const running = new WeakMap();

export function crawl(box) {
    cancelAnimationFrame(running.get(box));
    box.scrollTop = 0;
    const room = box.scrollHeight - box.clientHeight;
    if (!box.clientHeight || room <= 2) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || window.Fx?.getLevel() === 'light';
    const pages = Math.ceil(room / STEP) + 1, start = performance.now();
    const frame = now => {
        if (!box.isConnected) return;
        const t = now - start;
        if (calm) box.scrollTop = Math.min(room, Math.floor(t / PAGE) % pages * STEP);
        else {
            const u = t % (WAIT + room / SPEED + HOLD);
            box.scrollTop = u < WAIT ? 0 : Math.min(room, (u - WAIT) * SPEED);
        }
        running.set(box, requestAnimationFrame(frame));
    };
    running.set(box, requestAnimationFrame(frame));
}

export const stopCrawl = box => cancelAnimationFrame(running.get(box));
