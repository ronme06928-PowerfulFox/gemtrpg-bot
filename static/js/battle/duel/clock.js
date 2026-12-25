/** 経過時間とコマの対応。1コマは60分の1秒。 */

export const RATE = .06; // 1ミリ秒に進むコマ数

/** 段が始まってからの時間に当たるコマ。終わりに着いたら、次の合図まで最後の姿勢で待つ。 */
export const frameOf = ([start, end], elapsedMs) => start + Math.min(end - start, Math.max(0, elapsedMs) * RATE);

export const lengthMs = ([start, end]) => (end - start) / RATE;
