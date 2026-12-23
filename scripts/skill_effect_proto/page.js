const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const html = text => esc(text).replace(/\[\[[^\]|]*\|(.*?)\]\]/g, '<span class="glossary-term">$1</span>').replace(/\n/g, '<br>');
const hit = '[[W-20|的中時]]';
const list = SKILLS.map(skill => ({ ...skill }));
// 番号なしの的中時を①②に書き分けた形
list.find(s => s.スキルID === 'Ps-04').新効果 = `(①${hit}):[[W-00|出血]]2を付与。(②${hit}):[[W-00|出血]]2を付与。(②${hit}):自分の速度値が8以上なら、このダイスを[[W-58|再使用]](1回まで)。`;
list.push({ スキルID: '仮A', デフォルト名称: '強硬の例', 分類: '物理', チャットパレット: '3+1d6+1d6', コスト: 'FPを3消費', 特記: '([[W-65|強硬スキル]]:②)',
  発動時効果: `(①${hit}):[[W-02|破裂]]3を付与。(②${hit}):[[W-02|破裂]]2を付与。(②破壊されずに的中時):[[W-03|破裂爆発]]。` },
{ スキルID: '仮B', デフォルト名称: '牽制の例', 分類: '物理', チャットパレット: '5+1d5+1d4', コスト: 'FPを2消費', 特記: '([[W-66|牽制スキル]])',
  発動時効果: `(牽制成功時):対象に[[W-11|行動不能]]を付与。(①${hit}):[[W-06|戦慄]]2を付与。(②${hit}):[[W-06|戦慄]]3を付与。` });

const tone = timing => /勝利|牽制成功/.test(timing) ? 'win' : /敗北/.test(timing) ? 'lose' : /的中|一方攻撃/.test(timing) ? 'hit' : 'use';
const row = item => `<div class="fx-row">${item.timing ? `<span class="fx-when ${tone(item.timing)}">${esc(item.timing)}</span>` : ''}<span class="fx-body">${html(item.body)}</span></div>`;
const faces = skill => { const out = []; for (const [, n, f] of skill.チャットパレット.split('【')[0].matchAll(/(\d+)d(\d+)/g)) for (let i = 0; i < n; i += 1) out.push(f); return out; };
const at = die => die.charCodeAt(0) - 0x2460;
function blocks(kind, skill) {
  const { common, dice } = group(skill.新効果 || skill.発動時効果), face = faces(skill);
  const top = common.length ? `<div class="fx-common">${common.map(row).join('')}</div>` : '';
  return `<div class="fx fx-${kind}">${top}${dice.map(({ die, rows }) => `<div class="fx-die"><div class="fx-num"><b>${at(die) + 1}</b><small>1d${face[at(die)] ?? '?'}</small></div><div class="fx-rows">${rows.map(row).join('')}</div></div>`).join('')}</div>`;
}
const kinds = [['now', '今の表示'], ['rail', '案A　罫線'], ['box', '案B　ブロック'], ['table', '案C　表']];
const part = (kind, skill) => kind === 'now' ? html(skill.発動時効果) : blocks(kind, skill);
const section = (label, body) => body ? `<section class="skill-detail-section"><div class="skill-detail-label">【${label}】</div><div class="skill-detail-main">${body}</div></section>` : '';
function show(id) {
  const skill = list.find(s => s.スキルID === id);
  document.querySelector('#name').textContent = `${id} ${skill.デフォルト名称}`;
  document.querySelector('#detail').innerHTML = kinds.map(([kind, title]) => `<article><h3>${title}</h3><div class="book-skill-detail-modal"><div class="skill-detail-card">
    <div class="skill-detail-tags"><span class="skill-detail-pill">${esc(skill.分類)}</span></div>
    <div class="skill-detail-command">${esc(skill.チャットパレット.split('【')[0])}</div><div class="skill-detail-divider"></div>
    ${section('コスト', html(skill.コスト.replace(/^\(.*?\):/, '')))}${section('効果', part(kind, skill))}${section('特記', html(skill.特記))}</div></div></article>`).join('');
  document.querySelector('#tips').innerHTML = kinds.map(([kind, title]) => `<article><h3>${title}</h3><div class="tip"><strong>[${esc(id)}] ${esc(skill.デフォルト名称)}</strong>${kind === 'now' ? `<p>${esc(skill.発動時効果.replace(/\[\[[^\]|]*\|(.*?)\]\]/g, '$1'))}</p>` : blocks(kind, skill)}</div></article>`).join('');
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
}
const nav = document.querySelector('nav');
nav.innerHTML = list.map(s => `<button type="button" data-id="${s.スキルID}">${s.スキルID} ${s.デフォルト名称}</button>`).join('');
nav.addEventListener('click', event => { const b = event.target.closest('button'); if (b) show(b.dataset.id); });
show('Ps-04');
