// 効果文を、発動のタイミングとダイスの番号で分ける。
const HEAD = /[(\[]([①-⑳])?((?:\[\[[^\]|]*\|)?[^()\[\]:：]{2,14}?(?:\]\])?)[)\]][:：]/g;
const ORDER = ['戦闘開始時', '即時発動', '使用時', 'マッチ勝利時', '牽制成功時', 'マッチ敗北時', '一方攻撃時', '的中時'];

export function parse(text) {
  const marks = [...text.matchAll(HEAD)];
  if (!marks.length) return text.trim() ? [{ die: '', timing: '', body: text.trim(), source: text }] : [];
  const rows = marks.map((mark, index) => {
    const end = marks[index + 1]?.index ?? text.length;
    return { die: mark[1] || '', timing: mark[2].replace(/^\[\[[^\]|]*\||\]\]$/g, ''),
      body: text.slice(mark.index + mark[0].length, end).trim(), source: text.slice(mark.index, end) };
  });
  const lead = text.slice(0, marks[0].index);
  return lead.trim() ? [{ die: '', timing: '', body: lead.trim(), source: lead }, ...rows] : rows;
}

/** 番号のない行（発動の順）と、ダイスごとの行に分ける。 */
export function group(text) {
  const rows = parse(text);
  const rank = row => { const at = ORDER.findIndex(name => row.timing.endsWith(name)); return at < 0 ? ORDER.length : at; };
  const common = rows.filter(row => !row.die).sort((a, b) => rank(a) - rank(b));
  const dice = [...new Set(rows.map(row => row.die).filter(Boolean))].sort()
    .map(die => ({ die, rows: rows.filter(row => row.die === die) }));
  return { common, dice };
}
