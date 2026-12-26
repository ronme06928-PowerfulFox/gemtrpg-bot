// アプリ本番の盤面を、外の何にも頼らない1枚のHTMLにする（計画54 N3）。動画の部品 m-battle-board が iframe で開く。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const video = path.resolve('typst_manual/動画');
const read = file => fs.readFileSync(file, 'utf8');
// 本番の app.bundle.js のうち、盤面を描くのに要る分。
const CLASSIC = ['buff_data', 'common/glossary_ui', 'common/char_json', 'common/speed_range', 'common/skill_effect_text', 'master_data/skill_notes', 'fx/fx_core', 'fx/fx_effects',
  'fx/hidden_passive_fx', 'fx/fx_player', 'legacy_globals', 'action_dock', 'visual/visual_globals', 'visual/visual_layout', 'visual/visual_ui', 'common/character_parts'];
const DENSITY = 2; // 寄った時に粗く見えないよう、画面の2倍の細かさで描く
// 塵は実時間で動くので出さない。操作の道具は、手札の場面でも出さない。
const HIDDEN = '#action-dock, #battle-bar, #map-motes, #map-near, #visual-sidebar, #exploration-viewport, #battle-canopy, .hand-round, .hand-head > button { display: none !important; }';
const STILL = '*, *::before, *::after { will-change: auto !important; animation: none !important; transition: none !important; }'; // 動きは時刻だけで決め、寄った倍率に合わせて描き直させる
// 手札は字幕の上まで上げ、題字は段階表示の下へ下げる。敵の点線は、動画で見える太さにする。
const VIDEO = '#battle-hand { bottom: 132px; } #video-page { position: absolute; left: 50%; top: 78px; z-index: 20; } .opening-title.is-round { margin-top: calc(6vh + 36px); } .arrow.is-enemy { --arrow-width: 4; opacity: 1; } .arrow.is-enemy .arrow-line { stroke-dasharray: 5 9; } .arrow.is-enemy .arrow-edge { stroke-width: 8; }';
const FILL = 'html, body, #visual-battle-container, #battle-stage, #map-viewport { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; min-height: 0; overflow: hidden; }';

const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const dataUri = file => `data:${MIME[path.extname(file)]};base64,${fs.readFileSync(file).toString('base64')}`;
const escaped = text => text.replace(/[^\x00-\x7f]/g, c => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
const inScript = text => text.replace(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--');

function fonts(chars, work) {
  const list = path.join(work, 'chars.txt');
  fs.writeFileSync(list, chars);
  const face = (family, source, weight) => {
    const out = path.join(work, `${path.basename(source, '.ttf')}.woff2`);
    const made = spawnSync('C:/Users/yharu/anaconda3/python.exe', ['-m', 'fontTools.subset', source, `--text-file=${list}`, '--flavor=woff2', '--layout-features=*', `--output-file=${out}`]);
    if (made.status !== 0) throw new Error(made.stderr.toString());
    return `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;src:url(${dataUri(out)}) format('woff2')}`;
  };
  const css = face('Cinzel', path.join(video, 'common/fonts/Cinzel-wght.ttf'), 900) + face('Zen Antique', path.join(video, 'common/fonts/ZenAntique-Regular.ttf'), 400);
  fs.rmSync(list);
  return css;
}

/** round は record-round.py の記録。work は途中のファイルの置き場所。 */
export async function buildBoardHost(round, work) {
  fs.mkdirSync(work, { recursive: true });
  const { outputFiles: [bundle] } = await build({ entryPoints: [path.join(video, 'common/board/host.js')], bundle: true, write: false,
    format: 'iife', target: 'es2022', minifyWhitespace: true, minifySyntax: true });
  const ruin = '/static/images/backgrounds/暗い遺跡洞窟.webp', pictures = new Set([ruin, ...round.before.characters.map(char => char.image)]);
  const names = Object.fromEntries([...pictures].map((url, n) => [url, `__PICTURE_${n}__`]));
  const swap = text => Object.entries(names).reduce((all, [url, name]) => all.replaceAll(url, name), text);
  const classic = CLASSIC.map(name => `${read(`static/js/${name}.js`)}\n;`).join('\n');
  const body = read('static/4_visual_battle.html').replace(/<script\b[\s\S]*?<\/script>|<(?:img|link)\b[^>]*>/g, ''); // 操作の道具の絵は、動画では出さない
  const plain = bundle.text.replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
  const chars = [...new Set(plain + JSON.stringify(round) + body)].join('');
  const uris = Object.fromEntries([...pictures].map(url => [names[url], dataUri(`.${decodeURI(url)}`)]));
  // 状態の絵は、名前から場所を組み立てて読む所があるので、名前で引けるようにする。
  const icons = Object.fromEntries(fs.readdirSync('static/images').filter(file => file.endsWith('.svg')).map(file => [file, dataUri(`static/images/${file}`)]));
  // 絵は1回だけ埋め込み、使う所で差し替える。
  const setup = `const PICTURES=${JSON.stringify(uris)};const RUIN=PICTURES[${JSON.stringify(names[ruin])}];window.RUIN=RUIN;const ICONS=${JSON.stringify(icons)};`
    + `window.ROUND=JSON.parse(${JSON.stringify(swap(JSON.stringify(round)))}.replace(/__PICTURE_\\d+__/g,name=>PICTURES[name]));`
    + `Object.defineProperty(window,'devicePixelRatio',{get:()=>${DENSITY}});`
    + "Object.assign(window,{currentUserId:'video',currentUsername:'video',currentUserAttribute:'GM',currentRoomName:'video',allSkillData:{},allItemData:{},allPassiveData:{},glossaryData:{},battleState:{},socket:{on(){},off(){},emit(){}}});";
  const code = swap(bundle.text.replaceAll(escaped(ruin), ruin)).replace(/(["'`])(__PICTURE_\d+__)\1/g, 'PICTURES["$2"]')
    .replace(/`\/static\/images\/\$\{([^}]+)\}`/g, 'ICONS[$1]');
  const css = swap(read('static/dist/app.bundle.css')).replace(/url\((["']?)__PICTURE_\d+__\1\)/g, 'none');
  const script = text => `<script>${inScript(text)}</script>`;
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}</style><style>${fonts(chars, work)}${FILL}${HIDDEN}${STILL}${VIDEO}</style></head><body>${body}${script(setup)}${script(classic)}${script(code)}</body></html>`;
}
