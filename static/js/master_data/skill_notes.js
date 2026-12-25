(function () {
  const sentences = /(?:\[\[[^\]\n]+\]\]|[^。\n])+。?/g;
  function matches(category, sentence) {
    if (!Object.hasOwn(catalogNoCorrectionNotes, category)) return false;
    const plain = sentence.replace(/\[\[[^|\]\n]+\|([^\]\n]+)\]\]/g, '$1').trim();
    return plain.replace(/。$/, '') === catalogNoCorrectionNotes[category].replace(/。$/, '');
  }
  function omitsCorrection(category, notes) {
    return typeof notes === 'string' && (notes.match(sentences) || []).some(sentence => matches(category, sentence));
  }
  // ①の面数に足す補正。足さない技は null。計算は manager/battle/stat_correction.py と同じ。
  const stats = {
    物理: {param: '物理補正', label: '物理補正', per: 1}, 魔法: {param: '魔法補正', label: '魔法補正', per: 1},
    回避: {param: '敏捷', label: '敏捷÷4', per: 4}, 防御: {param: '生命力', label: '生命力÷4', per: 4},
  };
  function correctionOf(skill) {
    return omitsCorrection(skill.分類, skill.特記) ? null : stats[skill.分類] || null;
  }
  function withoutCorrectionNote(category, notes) {
    return notes.replace(sentences, sentence => matches(category, sentence) ? '' : sentence);
  }
  window.CatalogSkillNotes = {omitsCorrection, correctionOf, withoutCorrectionNote};
})();
