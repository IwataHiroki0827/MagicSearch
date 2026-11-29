// サイドバーの Webview を、VS Code を起動せずにブラウザで開けるプレビューページにする。
// - VS Code のテーマ変数(Dark Modern / Light Modern / High Contrast)を差し込む
// - acquireVsCodeApi() の偽物を差し込み、検索・移動の要求に見本の結果で答える
// 出力: out/preview/<theme>.html(gitignore 済みの out/ 以下)
// 使い方: node scripts/build-webview-preview.js  → ブラウザで out/preview/dark.html を開く
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const htmlDir = path.join(root, 'src', 'view', 'html');
const outDir = path.join(root, 'out', 'preview');

const THEMES = {
  dark: {
    bodyClass: 'vscode-dark',
    vars: {
      'font-family': '-apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", sans-serif',
      'font-size': '13px',
      'editor-font-family': 'Consolas, "Courier New", monospace',
      foreground: '#cccccc', 'editor-foreground': '#cccccc', 'descriptionForeground': '#9d9d9d',
      'sideBar-background': '#181818', 'sideBar-foreground': '#cccccc',
      'editorWidget-background': '#202020', 'editorWidget-border': '#313131',
      'input-background': '#313131', 'input-border': '#3c3c3c', 'input-foreground': '#cccccc',
      'input-placeholderForeground': '#989898',
      'button-background': '#0078d4', 'button-foreground': '#ffffff', 'button-hoverBackground': '#026ec1',
      'button-secondaryBackground': '#313131', 'button-secondaryForeground': '#cccccc',
      'button-secondaryHoverBackground': '#3c3c3c',
      'inputOption-activeBackground': '#2489db82', 'inputOption-activeBorder': '#2488db',
      'inputOption-activeForeground': '#ffffff', 'inputOption-hoverBackground': '#5a5d5e80',
      'toolbar-hoverBackground': '#5a5d5e50',
      'list-activeSelectionBackground': '#04395e', 'list-activeSelectionForeground': '#ffffff',
      'list-hoverBackground': '#2a2d2e', 'list-focusOutline': '#0078d4',
      'focusBorder': '#0078d4', 'widget-border': '#313131',
      'sideBarSectionHeader-foreground': '#cccccc', 'sideBarSectionHeader-border': '#2b2b2b',
      'editor-findMatchHighlightBackground': '#ea5c0055',
      'badge-background': '#616161', 'badge-foreground': '#f8f8f8',
      'progressBar-background': '#0078d4',
      'errorForeground': '#f85149', 'inputValidation-errorBorder': '#be1100',
      'inputValidation-errorBackground': '#5a1d1d',
    },
  },
  light: {
    bodyClass: 'vscode-light',
    vars: {
      'font-family': '-apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", sans-serif',
      'font-size': '13px',
      'editor-font-family': 'Consolas, "Courier New", monospace',
      foreground: '#3b3b3b', 'editor-foreground': '#3b3b3b', 'descriptionForeground': '#3b3b3b',
      'sideBar-background': '#f8f8f8', 'sideBar-foreground': '#3b3b3b',
      'editorWidget-background': '#f8f8f8', 'editorWidget-border': '#c8c8c8',
      'input-background': '#ffffff', 'input-border': '#cecece', 'input-foreground': '#3b3b3b',
      'input-placeholderForeground': '#767676',
      'button-background': '#005fb8', 'button-foreground': '#ffffff', 'button-hoverBackground': '#0258a8',
      'button-secondaryBackground': '#e5e5e5', 'button-secondaryForeground': '#3b3b3b',
      'button-secondaryHoverBackground': '#cccccc',
      'inputOption-activeBackground': '#bed6ed', 'inputOption-activeBorder': '#005fb8',
      'inputOption-activeForeground': '#000000', 'inputOption-hoverBackground': '#b8b8b850',
      'toolbar-hoverBackground': '#b8b8b850',
      'list-activeSelectionBackground': '#e8e8e8', 'list-activeSelectionForeground': '#000000',
      'list-hoverBackground': '#f2f2f2', 'list-focusOutline': '#005fb8',
      'focusBorder': '#005fb8', 'widget-border': '#e5e5e5',
      'sideBarSectionHeader-foreground': '#3b3b3b', 'sideBarSectionHeader-border': '#e5e5e5',
      'editor-findMatchHighlightBackground': '#ea5c0055',
      'badge-background': '#cccccc', 'badge-foreground': '#3b3b3b',
      'progressBar-background': '#005fb8',
      'errorForeground': '#f85149', 'inputValidation-errorBorder': '#be1100',
      'inputValidation-errorBackground': '#f2dede',
    },
  },
  hc: {
    bodyClass: 'vscode-high-contrast',
    vars: {
      'font-family': '-apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", sans-serif',
      'font-size': '13px',
      'editor-font-family': 'Consolas, "Courier New", monospace',
      foreground: '#ffffff', 'editor-foreground': '#ffffff', 'descriptionForeground': '#ffffff',
      'sideBar-background': '#000000', 'sideBar-foreground': '#ffffff',
      'editorWidget-background': '#0c141f', 'editorWidget-border': '#6fc3df',
      'input-background': '#000000', 'input-border': '#6fc3df', 'input-foreground': '#ffffff',
      'input-placeholderForeground': '#ffffffb3',
      'button-background': '#000000', 'button-foreground': '#ffffff', 'button-border': '#6fc3df',
      'button-secondaryBackground': '#000000', 'button-secondaryForeground': '#ffffff',
      'inputOption-activeBackground': '#00000000', 'inputOption-activeBorder': '#6fc3df',
      'inputOption-activeForeground': '#ffffff',
      'list-activeSelectionBackground': '#000000', 'list-focusOutline': '#f38518',
      'contrastBorder': '#6fc3df', 'contrastActiveBorder': '#f38518',
      'focusBorder': '#f38518', 'widget-border': '#6fc3df',
      'sideBarSectionHeader-foreground': '#ffffff', 'sideBarSectionHeader-border': '#6fc3df',
      'editor-findMatchHighlightBackground': '#00000000',
      'badge-background': '#000000', 'badge-foreground': '#ffffff',
      'progressBar-background': '#6fc3df',
      'errorForeground': '#f48771', 'inputValidation-errorBorder': '#f38518',
      'inputValidation-errorBackground': '#000000',
    },
  },
};

// 見本のファイル(検索の対象)
const SAMPLE_FILES = {
  'C:/ws/demo/src/controller/searchController.ts': [
    "import { createSearchRegex } from '../utils/search';",
    '',
    'export class SearchController {',
    '  private results: SearchResult[] = [];',
    '',
    '  async search(query: string): Promise<SearchResult[]> {',
    '    const regex = createSearchRegex(query);',
    '    this.results = await this.runSearch(regex);',
    '    return this.results;',
    '  }',
    '}',
  ],
  'C:/ws/demo/src/utils/search.ts': [
    'export function createSearchRegex(query: string): RegExp {',
    "  return new RegExp(query, 'gi');",
    '}',
    '',
    'export interface SearchResult { file: string; line: number }',
  ],
};

function mockScript() {
  return `
<script>
(function () {
  const FILES = ${JSON.stringify(SAMPLE_FILES)};
  let saved = undefined;
  const last = {};
  function send(msg) { setTimeout(() => window.postMessage(msg, '*'), 30); }
  function runSearch(msg) {
    const matches = [], lines = [];
    if (!msg.text) { return { matches, lines }; }
    const needle = msg.caseSensitive ? msg.text : msg.text.toLowerCase();
    for (const [fileName, fileLines] of Object.entries(FILES)) {
      fileLines.forEach((line, i) => {
        const hay = msg.caseSensitive ? line : line.toLowerCase();
        let at = hay.indexOf(needle);
        while (at !== -1) {
          matches.push({ fileName, line: i, start: at, end: at + needle.length });
          lines.push(line);
          at = hay.indexOf(needle, at + needle.length);
        }
      });
    }
    return { matches, lines };
  }
  // スクリーンショット用の見本操作: 2 つのセクションで検索し、1 つ目は ↓ で 2 件目へ移る
  window.__demo = async function () {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const secs = () => document.querySelectorAll('.section-frame');
    const s1 = secs()[0];
    s1.querySelector('[data-role="query"]').value = 'search';
    s1.querySelector('[data-role="caseBtn"]').click();
    s1.querySelector('[data-role="searchBtn"]').click();
    await wait(150);
    document.querySelector('.add-section-btn').click();
    const s2 = secs()[1];
    s2.querySelector('[data-role="query"]').value = 'results';
    s2.querySelector('[data-role="highlightColor"]').value = '#2ea043';
    s2.querySelector('[data-role="replaceToggleBtn"]').click();
    s2.querySelector('[data-role="searchBtn"]').click();
    await wait(150);
    s1.querySelector('[data-role="searchDown"]').click();
    await wait(300);
    return secs().length;
  };
  window.__previewMessages = [];
  window.acquireVsCodeApi = function () {
    return {
      getState: () => saved,
      setState: (s) => { saved = s; },
      postMessage: (msg) => {
        window.__previewMessages.push(msg);
        if (msg.command === 'search') {
          const r = runSearch(msg);
          last[msg.sectionId] = r;
          send({ command: 'searchStarted', sectionId: msg.sectionId });
          send({ command: 'searchCompleted', sectionId: msg.sectionId });
          send({ command: 'showResults', sectionId: msg.sectionId, currentIndex: 0, searchHash: msg.text, ...r });
        }
        if (msg.command === 'jumpTo' && last[msg.sectionId]) {
          send({ command: 'showResults', sectionId: msg.sectionId, currentIndex: msg.index, ...last[msg.sectionId] });
        }
      },
    };
  };
})();
</script>`;
}

function build() {
  fs.mkdirSync(outDir, { recursive: true });
  const src = fs.readFileSync(path.join(htmlDir, 'sidebar.html'), 'utf-8');
  const stamp = Date.now(); // ブラウザのキャッシュを避ける
  const rel = (p) => path.relative(outDir, path.join(htmlDir, p)).replace(/\\/g, '/') + `?v=${stamp}`;
  const mediaRel = (p) => path.relative(outDir, path.join(root, 'media', p)).replace(/\\/g, '/');
  for (const [name, theme] of Object.entries(THEMES)) {
    const vars = Object.entries(theme.vars).map(([k, v]) => `--vscode-${k}: ${v};`).join(' ');
    // VS Code が Webview に入れる既定のスタイル(要点だけ)
    const defaults = `<style>html { ${vars} } body { background-color: var(--vscode-sideBar-background); color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); margin: 0; padding: 0 20px; }</style>`;
    let html = src
      .replace(/(<link[^>]*href=")sidebar\.css"/, `$1${rel('sidebar.css')}"`)
      .replace(/src="modules\/([^"]+)"/g, (_m, f) => `charset="utf-8" src="${rel('modules/' + f)}"`)
      .replace('src="sidebar_main.js"', `charset="utf-8" src="${rel('sidebar_main.js')}"`)
      .replace('data-role="replaceOneImg"', `data-role="replaceOneImg" src="${mediaRel('ReplaceOne.png')}"`)
      .replace('data-role="replaceAllImg"', `data-role="replaceAllImg" src="${mediaRel('ReplaceAll.png')}"`);
    html = html.replace(/<head>/, `<head><meta charset="utf-8">${defaults}${mockScript()}`);
    html = html.replace(/<body([^>]*)>/, `<body$1 class="${theme.bodyClass}" data-vscode-theme-kind="${theme.bodyClass}">`);
    fs.writeFileSync(path.join(outDir, `${name}.html`), html, 'utf-8');
  }
  console.log(`preview written to ${outDir}`);
}

build();
