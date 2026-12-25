/** 駒のドラッグ。離した時に、同じ場所に並ぶほかの駒へ重なっていれば onDrop に渡す。 */

const DRAG = 6; // これより動かしたらドラッグ（px）

/** canDrag()：掴めるか、scale()：置き場所の拡大率（省けば1）、onDrop(駒 | undefined)、accepts(駒)：重ねた時に光らせる相手。 */
export function bindDrag(el, { canDrag, scale = () => 1, onDrop, accepts }) {
    const under = (x, y) => document.elementsFromPoint(x, y).map(node => node.closest('.map-token'))
        .find(piece => piece && piece !== el && piece.parentElement === el.parentElement);

    el.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || !canDrag()) return;
        const from = { x: event.clientX, y: event.clientY };
        let moved = false, lit = null;
        const light = piece => {
            lit?.classList.remove('is-target');
            lit = piece && accepts?.(piece) ? piece : null;
            lit?.classList.add('is-target');
        };
        el.setPointerCapture(event.pointerId);
        el.onpointermove = ({ clientX, clientY }) => {
            const x = clientX - from.x, y = clientY - from.y;
            if (!moved && Math.hypot(x, y) < DRAG) return;
            moved = true;
            el.classList.add('is-held');
            el.style.translate = `${x / scale()}px ${y / scale()}px`;
            if (accepts) light(under(clientX, clientY));
        };
        el.onpointerup = el.onpointercancel = ({ type, clientX, clientY }) => {
            el.onpointermove = el.onpointerup = el.onpointercancel = null;
            el.classList.remove('is-held');
            el.style.translate = '';
            light(null);
            if (!moved) return;
            // 離した時の click を、駒を押した操作として扱わない。
            const stop = click => click.stopImmediatePropagation();
            el.addEventListener('click', stop, { capture: true, once: true });
            setTimeout(() => el.removeEventListener('click', stop, { capture: true }));
            onDrop(type === 'pointerup' ? under(clientX, clientY) : undefined);
        };
    });
}
