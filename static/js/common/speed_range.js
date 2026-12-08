(() => {
  const styleLabel = '速度スタイル';
  const styles = Object.freeze(['標準', '堅実', '奔放']);
  const overrideLabels = Object.freeze(['速度最小値', '速度最大値']);

  function integer(value) {
    const number = typeof value === 'number' ? Math.trunc(value)
      : /^[+-]?\d+$/.test(String(value).trim()) ? Number(value) : NaN;
    return Number.isFinite(number) ? number : undefined;
  }

  function getStyle(params, selectedStyle) {
    const rows = Array.isArray(params) ? params : [];
    const rawStyle = selectedStyle ?? rows.find(row => row?.label === styleLabel)?.value;
    return styles.includes(rawStyle) ? rawStyle : styles[0];
  }

  function calculate(params, selectedStyle) {
    const rows = Array.isArray(params) ? params : [];
    const readNumber = matchesLabel => rows
      .filter(row => matchesLabel(row?.label))
      .map(row => integer(row.value))
      .find(value => value !== undefined);
    const agility = readNumber(label => ['敏捷', '速度'].includes(String(label ?? '').trim())) ?? 0;
    const style = getStyle(rows, selectedStyle);
    const minimumOverride = readNumber(label => label === overrideLabels[0]);
    const maximumOverride = readNumber(label => label === overrideLabels[1]);
    let minimum = Math.max(1, minimumOverride ?? (2 + Math.floor(agility / 6)));
    let maximum = maximumOverride ?? (5 + Math.floor((agility + 3) / 6));
    const reversed = minimum > maximum ? {minimum, maximum} : null;

    maximum = Math.max(minimum, maximum);
    if (style === '堅実' && maximum - minimum >= 3) {
      minimum += 1;
      maximum -= 1;
    } else if (style === '奔放') {
      minimum = Math.max(1, minimum - 1);
      maximum += 1;
    }

    return {minimum, maximum, style, reversed};
  }

  const options = style => styles.map(value =>
    `<option value="${value}"${value === style ? ' selected' : ''}>${value}</option>`).join('');
  const describe = ({minimum, maximum, style}) => `速度範囲 ${minimum}〜${maximum}（${style}）`;
  globalThis.SpeedRange = {styleLabel, overrideLabels, getStyle, calculate, describe, options};
})();
