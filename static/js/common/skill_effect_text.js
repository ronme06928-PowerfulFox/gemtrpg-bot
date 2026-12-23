// スキルの効果文を、発動のタイミングとダイスの番号で分けて①②ごとに括る（E02 Part 15 追補）。
(function () {
  // 発動する順。ここに無い名前の見出しは分けず、文のまま出す。
  const TIMINGS = ['戦闘開始時', '即時発動', 'ラウンド開始時', '使用時', 'マッチ勝利時', '牽制成功時', 'マッチ敗北時', '一方攻撃時', '的中時', '破壊されずに的中時', 'マッチ終了時', 'ラウンド終了時'];
  const HEAD = new RegExp(`[(\\[]([①-⑳]?)((?:\\[\\[[^\\]|]*\\|)?(${TIMINGS.join('|')})(?:\\]\\])?)[)\\]][ :：]*`, 'g');
  const HITS = ['的中時', '破壊されずに的中時'];
  const TONES = { マッチ勝利時: 'is-win', 牽制成功時: 'is-win', マッチ敗北時: 'is-lose', 的中時: 'is-hit', 破壊されずに的中時: 'is-hit' };
  const markOf = index => String.fromCharCode(0x2460 + index);

  function parse(text) {
    const heads = [...text.matchAll(HEAD)];
    const rows = heads.map((head, index) => ({ die: head[1], timing: head[2], name: head[3],
      body: text.slice(head.index + head[0].length, heads[index + 1]?.index).trim() }));
    const lead = text.slice(0, heads[0]?.index).trim();
    return lead ? [{ die: '', timing: '', name: '', body: lead }, ...rows] : rows;
  }

  function group(text, command) {
    const rows = parse(String(text || ''));
    const faces = [...String(command || '').split('【')[0].matchAll(/(\d+)d(\d+)/g)]
      .flatMap(([, count, face]) => Array(Number(count)).fill(`1d${face}`));
    // 番号のない的中時は毎回発動する。技ダイスのない技も1個として扱う。
    const every = Array.from({ length: Math.max(1, faces.length) }, (_, index) => markOf(index));
    const marksOf = row => row.die ? [row.die] : HITS.includes(row.name) ? every : [];
    const common = rows.filter(row => !marksOf(row).length)
      .sort((a, b) => TIMINGS.indexOf(a.name) - TIMINGS.indexOf(b.name));
    const dice = [...new Set(rows.flatMap(marksOf))].sort().map(die => ({
      die, face: faces[die.charCodeAt(0) - 0x2460] || '', rows: rows.filter(row => marksOf(row).includes(die)),
    }));
    return { common, dice };
  }

  function html(text, { command, markupToHtml }) {
    const { common, dice } = group(text, command);
    if (!common.length && !dice.length) return '';
    const row = ({ timing, name, body }) => `<div class="fx-row">${timing ? `<span class="fx-when ${TONES[name] || ''}">${markupToHtml(timing)}</span>` : ''}<span class="fx-body">${markupToHtml(body)}</span></div>`;
    return `<div class="fx-effect">${common.map(row).join('')}${dice.map(({ die, face, rows }) =>
      `<div class="fx-die"><div class="fx-num"><b>${die.charCodeAt(0) - 0x245f}</b><small>${face}</small></div><div class="fx-rows">${rows.map(row).join('')}</div></div>`).join('')}</div>`;
  }

  window.SkillEffectText = { group, html };
})();
