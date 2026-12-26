/**
 * フロントエンドのバンドルビルド (esbuild)
 *
 * 出力:
 *   static/dist/app.bundle.js      … クラシック(グローバル共有)スクリプトを
 *                                     CLASSIC_SCRIPTS の順に連結 + minify
 *   static/dist/battle.bundle.js   … ESモジュール battle/index.js の import ツリーを
 *                                     bundle + minify
 *
 * 連結バンドルはグローバルスコープ共有方式のため、識別子の mangling は無効化し
 * (トップレベル名を壊さない)、空白・構文圧縮のみを行う。
 * battle 側は正規の ES モジュールなので完全圧縮で問題ない。
 *
 * ビルド後、static/index.html の `?v=` を成果物のコンテンツハッシュで書き換える
 * (キャッシュバスティング)。Render は Python 環境で Node を持たないため、
 * 立ち絵の工房 (static/portrait_maker/) にも同じ印を付ける。
 * 成果物 (static/dist/*) はリポジトリにコミットして運用する。
 */
import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const STATIC = path.join(ROOT, 'static');
const JS = path.join(STATIC, 'js');
const DIST = path.join(STATIC, 'dist');
const INDEX_HTML = path.join(STATIC, 'index.html');

// === クラシックスクリプトの読み込み順 ===
// これがバンドル順序の単一の正。index.html には個別の <script> を書かない。
const CLASSIC_SCRIPTS = [
  'js/buff_data.js',
  'js/common/glossary_ui.js',
  'js/common/log_core.js',
  'js/common/char_json.js',
  'js/common/speed_range.js',
  'js/common/skill_effect_text.js',
  'js/common/system_window.js',
  'js/common/loading_screen.js',
  'js/sound_fx.js',
  'js/fx/fx_core.js',
  'js/fx/fx_effects.js',
  'js/fx/hidden_passive_fx.js',
  'js/fx/fx_player.js',
  'js/legacy_globals.js',
  'js/action_dock.js',
  'js/exploration/check_stage.js',
  'js/exploration/check_board.js',
  'js/exploration/check_window.js',
  'js/exploration/exploration_view.js',
  'js/exploration/exploration_dock.js',
  'js/visual/visual_globals.js',
  'js/visual/visual_layout.js',
  'js/visual/visual_ui.js',
  'js/visual/visual_combat_session.js',
  'js/visual/visual_socket.js',
  'js/visual/visual_main.js',
  'portrait_maker/figure.js',
  'portrait_maker/scene.js',
  'js/common/character_parts.js',
  'js/modals.js',
  'js/modals/behavior_flow_editor_modal.js',
  'js/modals/preset_deployment_browser.js',
  'js/modals/owned_characters_modal.js',
  'js/image_picker.js',
  'js/item_modal.js',
  'js/user_management.js',
  'js/master_data/json.js',
  'js/master_data/catalog_api.js',
  'js/master_data/glossary.js',
  'js/master_data/text_tools.js',
  'js/master_data/buff.js',
  'js/master_data/resources.js',
  'js/master_data/skill_text_help.js',
  'js/master_data/skill_notes.js',
  'js/master_data/skill_dice.js',
  'js/master_data/skill_text.js',
  'js/master_data/skill_effects.js',
  'js/master_data/skill_inputs.js',
  'js/master_data/editor.js',
  'js/master_data/info.js',
  'js/master_data/skill.js',
  'js/master_data/review.js',
  'js/master_data/power.js',
  'js/master_data/effect_requests.js',
  'js/master_data/workspace_parts.js',
  'js/master_data/bulk.js',
  'js/master_data/change_set.js',
  'js/master_data/workspace.js',
  'js/units/api.js',
  'js/units/patterns.js',
  'js/units/forms.js',
  'js/units/hollow_floors.js',
  'js/units/hollow_rewards.js',
  'js/units/hollow_event_forms.js',
  'js/units/views.js',
  'js/units/workspace.js',
  'js/main.js',
  'js/hollow/finish.js',
  'js/hollow/party.js',
  'js/hollow/pins.js',
  'js/hollow/relics.js',
  'js/hollow/shop.js',
  'js/hollow/events.js',
  'js/hollow/map.js',
  'js/hollow/dungeon.js',
  'js/hollow/playtest.js',
  'js/app_screens.js',
  'js/encyclopedia/data.js',
  'js/encyclopedia/art.js',
  'js/encyclopedia/template.js',
  'js/encyclopedia/view.js',
  'js/encyclopedia/workspace.js',
  'js/encyclopedia/room.js',
  'js/drill/data.js',
  'js/drill/calculation.js',
  'js/drill/view.js',
  'js/drill/detail.js',
  'js/drill/workspace.js',
  'js/drill/practice_room.js',
];

const BATTLE_ENTRY = path.join(JS, 'battle', 'index.js');

// import パスに付く `?v=...` クエリを除去して解決する esbuild プラグイン。
// 例: import { store } from './core/BattleStore.js?v=20260204_2'
const stripQueryPlugin = {
  name: 'strip-import-query',
  setup(b) {
    b.onResolve({ filter: /\?/ }, (args) => {
      const clean = args.path.replace(/\?.*$/, '');
      if (clean.startsWith('.') || clean.startsWith('/')) {
        const resolved = path.resolve(path.dirname(args.importer), clean);
        return { path: resolved };
      }
      return undefined;
    });
  },
};

function shortHash(content) {
  return createHash('sha256').update(content).digest('hex').slice(0, 12);
}

// 立ち絵の工房（独立ページ）は束ねず、キャッシュを切るための版の印だけ付ける。
async function markPortraitMaker() {
  const dir = path.join(STATIC, 'portrait_maker');
  let html = await readFile(path.join(dir, 'index.html'), 'utf8');
  for (const name of ['maker.css', 'maker.js', 'figure.js', 'scene.js']) {
    const hash = shortHash(await readFile(path.join(dir, name)));
    html = html.replace(new RegExp(`${name}\\?v=[^"]*`), `${name}?v=${hash}`);
  }
  await writeFile(path.join(dir, 'index.html'), html, 'utf8');
  return shortHash(html);
}

async function buildClassicBundle(makerHash) {
  const notes = await readFile(path.join(ROOT, 'data/skill_no_correction_notes.json'), 'utf8');
  const tagNames = await readFile(path.join(ROOT, 'data/skill_tag_names.json'), 'utf8');
  const parts = [`const catalogNoCorrectionNotes = ${notes};`, `const skillTagNames = ${tagNames};`,
    `const portraitMakerVersion = '${makerHash}';`];
  for (const rel of CLASSIC_SCRIPTS) {
    const abs = path.join(STATIC, rel);
    const src = await readFile(abs, 'utf8');
    // ファイル境界に `;` と改行を挟んで ASI/行コメントの事故を防ぐ
    parts.push(`/* === ${rel} === */\n${src}\n;\n`);
  }
  const concatenated = parts.join('\n');

  const result = await transform(concatenated, {
    loader: 'js',
    minify: true,
    minifyIdentifiers: false, // グローバル名(トップレベル)を壊さないため無効
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: 'none',
    sourcemap: 'external',
    sourcefile: 'app.bundle.src.js',
  });

  const hash = shortHash(result.code);
  const outJs = path.join(DIST, 'app.bundle.js');
  const codeWithMapRef = `${result.code}\n//# sourceMappingURL=app.bundle.js.map\n`;
  await writeFile(outJs, codeWithMapRef, 'utf8');
  await writeFile(path.join(DIST, 'app.bundle.js.map'), result.map, 'utf8');
  console.log(`[build] app.bundle.js  (${CLASSIC_SCRIPTS.length} files, ${(codeWithMapRef.length / 1024).toFixed(1)} KB, v=${hash})`);
  return hash;
}

async function buildBattleBundle() {
  const outJs = path.join(DIST, 'battle.bundle.js');
  await build({
    entryPoints: [BATTLE_ENTRY],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2019',
    legalComments: 'none',
    sourcemap: true,
    plugins: [stripQueryPlugin],
    outfile: outJs,
  });
  const code = await readFile(outJs, 'utf8');
  const hash = shortHash(code);
  console.log(`[build] battle.bundle.js  (${(code.length / 1024).toFixed(1)} KB, v=${hash})`);
  return hash;
}

async function buildCssBundle() {
  // styles.css の @import 群を esbuild がインライン化 + minify する。
  // Flask が配信する画像は、出力先にかかわらず同じ URL を使う。
  const outCss = path.join(DIST, 'app.bundle.css');
  await build({
    entryPoints: [path.join(STATIC, 'styles.css')],
    bundle: true,
    minify: true,
    loader: { '.css': 'css' },
    external: ['/static/images/*'],
    legalComments: 'none',
    sourcemap: true,
    outfile: outCss,
  });
  const code = await readFile(outCss, 'utf8');
  const hash = shortHash(code);
  console.log(`[build] app.bundle.css  (${(code.length / 1024).toFixed(1)} KB, v=${hash})`);
  return hash;
}

async function updateIndexHtmlVersions(appHash, battleHash, cssHash) {
  let html = await readFile(INDEX_HTML, 'utf8');
  html = html.replace(/dist\/app\.bundle\.js\?v=[^"']*/g, `dist/app.bundle.js?v=${appHash}`);
  html = html.replace(/dist\/battle\.bundle\.js\?v=[^"']*/g, `dist/battle.bundle.js?v=${battleHash}`);
  html = html.replace(/dist\/app\.bundle\.css\?v=[^"']*/g, `dist/app.bundle.css?v=${cssHash}`);
  await writeFile(INDEX_HTML, html, 'utf8');
  console.log(`[build] index.html updated (app v=${appHash}, battle v=${battleHash}, css v=${cssHash})`);
}

async function main() {
  await mkdir(DIST, { recursive: true });
  const appHash = await buildClassicBundle(await markPortraitMaker());
  const battleHash = await buildBattleBundle();
  const cssHash = await buildCssBundle();
  await updateIndexHtmlVersions(appHash, battleHash, cssHash);
  console.log('[build] done.');
}

main().catch((err) => {
  console.error('[build] FAILED:', err);
  process.exit(1);
});
