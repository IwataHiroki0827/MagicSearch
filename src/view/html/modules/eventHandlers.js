/**
 * イベントハンドラーモジュール
 * セクションのボタン・入力欄の操作と、セクションの追加・削除を担当する
 */

function sectionOf(elem) {
  return elem.closest('.section-frame');
}

/** 検索語が入っていれば検索し直す(オプションや対象を変えたとき) */
function researchIfQuery(elem) {
  const query = sectionOf(elem).querySelector('[data-role="query"]');
  if (query && query.value.trim()) {
    window.SearchHandlers.search(undefined, elem);
  }
}

/**
 * Aa・[ab]・.* の切り替え
 */
function toggleOption(opt, btn) {
  const state = window.StateManager.getSectionState(window.StateManager.getSectionIdFromElem(btn));
  state.options[opt] = !state.options[opt];
  window.StateManager.setPressed(btn, state.options[opt]);
  researchIfQuery(btn);
  window.StateManager.saveState();
}

/**
 * 範囲検索(☰)の切り替え。オンにしたときのエディタの選択範囲を範囲にする
 */
function toggleRangeMode(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const state = window.StateManager.getSectionState(sectionId);
  state.rangeMode = !state.rangeMode;
  window.StateManager.setPressed(btn, state.rangeMode);
  if (state.rangeMode) {
    // 範囲(setSelectionRange)が届いたら、messageHandlers が検索し直す
    vscode.postMessage({ command: 'getSelectionRange', sectionId });
  } else {
    state.rangeStart = null;
    state.rangeEnd = null;
    state.rangeFileName = null;
    researchIfQuery(btn);
  }
  window.StateManager.saveState();
}

/**
 * 検索対象(📄 タブのみ / 🌐 プロジェクト全体)の切り替え
 */
function toggleScopeMode(btn) {
  const state = window.StateManager.getSectionState(window.StateManager.getSectionIdFromElem(btn));
  state.tabsOnlyMode = !state.tabsOnlyMode;
  window.StateManager.setScopeButton(btn, state.tabsOnlyMode);
  researchIfQuery(btn);
  window.StateManager.saveState();
}

/**
 * 結果一覧の表示/非表示
 */
function toggleResultList(header, event) {
  if (event) {
    // 既定の動作(スクロールの移動)を止める
    event.preventDefault();
    event.stopPropagation();
  }
  const sectionId = window.StateManager.getSectionIdFromElem(header);
  const state = window.StateManager.getSectionState(sectionId);
  state.resultOpen = !state.resultOpen;
  window.SearchHandlers.updateResultView(sectionId);
  window.StateManager.saveState();
  return false;
}

/**
 * 置換欄の表示/非表示
 */
function toggleReplaceBox(btn) {
  const section = sectionOf(btn);
  const box = section.querySelector('[data-role="replaceBox"]');
  window.StateManager.setReplaceBoxOpen(section, box.style.display === 'none');
  window.StateManager.saveState();
}

/**
 * 検索欄の Enter / Shift+Enter(VS Code の検索窓と同じ)。
 * 語・オプション・対象を変えた後の最初の Enter は検索だけする(今の位置は動かさない)。
 * 同じ条件の結果が出ていれば、Enter で次の一致、Shift+Enter で前の一致へ移る
 */
function onQueryKeyDown(event, input) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const sectionId = window.StateManager.getSectionIdFromElem(input);
  const state = window.StateManager.getSectionState(sectionId);
  const sameSearch = state.lastSearchKey !== undefined &&
    state.lastSearchKey === window.SearchHandlers.searchKey(sectionId);
  if (sameSearch && state.matches && state.matches.length > 0) {
    moveCurrent(input, event.shiftKey ? -1 : 1);
    return;
  }
  window.SearchHandlers.search(undefined, input);
}

/**
 * 検索欄の入力。空にしたら、Enter を待たずに結果とハイライトを消す(VS Code の検索窓と同じ)。
 * 消さないと、欄は空なのに前の語のハイライトが残り、リアルタイム検索で付け直され続ける。
 * サイドバーを隠して開き直すと欄は空で復元されるので、何がハイライトされているかも分からなくなる
 */
function onQueryInput(input) {
  window.StateManager.saveState();
  if (!input.value.trim()) {
    // 空の検索は、拡張側で結果とハイライトを消すだけ
    window.SearchHandlers.search(undefined, input);
  }
}

/**
 * 置換欄の Enter: 1 件置換
 */
function onReplaceKeyDown(event, input) {
  if (event.key === 'Enter') {
    window.SearchHandlers.replaceOne(input);
  }
}

/**
 * ハイライトの色を変えたら描き直す
 */
function onHighlightColorChange(input) {
  window.SearchHandlers.search(undefined, input);
  window.StateManager.saveState();
}

/**
 * include / exclude 欄の Enter: 検索語があれば検索し直す
 */
function onFilterPatternKeyDown(event, input) {
  if (event.key === 'Enter') {
    researchIfQuery(input);
  }
}

/**
 * ↑↓: 結果の中で今の位置を動かす(検索し直さない)
 */
function moveCurrent(btn, step) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const state = window.StateManager.getSectionState(sectionId);
  if (!state.matches || state.matches.length === 0) {
    // 結果が無ければ検索欄へ
    const queryInput = sectionOf(btn).querySelector('[data-role="query"]');
    if (queryInput) queryInput.focus();
    return;
  }
  state.currentIndex = (state.currentIndex + step + state.matches.length) % state.matches.length;
  // 件数と今の行の印だけを更新する(一覧は作り直さない)
  window.SearchHandlers.updateCurrentIndexView(sectionId);
  window.SearchHandlers.jumpTo(state.currentIndex, sectionId);
}

/**
 * VS Code のテーマ色(rgba / #RRGGBBAA)を input[type=color] の #RRGGBB に変換する
 */
function toColorInputValue(vscodeColor, fallback = '#ffff00') {
  if (!vscodeColor) return fallback;
  vscodeColor = vscodeColor.trim();
  // 透明な色(ハイコントラストテーマの検索色など)は、ハイライトが見えなくなるので使わない
  if (/^#[0-9a-fA-F]{6}00$/.test(vscodeColor) || /^rgba\([^)]*,\s*0(\.0+)?\s*\)$/.test(vscodeColor) || vscodeColor === 'transparent') {
    return fallback;
  }
  if (vscodeColor.startsWith('rgba')) {
    const m = vscodeColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) {
      const r = (+m[1]).toString(16).padStart(2, '0');
      const g = (+m[2]).toString(16).padStart(2, '0');
      const b = (+m[3]).toString(16).padStart(2, '0');
      return `#${r}${g}${b}`;
    }
  }
  if (/^#[0-9a-fA-F]{8}$/.test(vscodeColor)) {
    return vscodeColor.slice(0, 7);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(vscodeColor)) {
    return vscodeColor;
  }
  return fallback;
}

/**
 * 同じ色相で、彩度と明るさを最大にした色(カラーピッカーの四角の右上の色)。
 * テーマの検索の色は半透明の前提で暗めなので、透明度を捨てるとハイライトが暗く見える
 */
function toVividColor(hex) {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!m) return hex;
  const [r, g, b] = [m[1], m[2], m[3]].map(v => parseInt(v, 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0; // 灰色(色相が無い)は赤にする(ピッカーの既定の色相と同じ)
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  // 色相 h(0〜6)の、彩度 1・明るさ 1 の色
  const channel = n => {
    const k = (n + h) % 6;
    const v = 1 - Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** セクションの既定の色。VS Code の Ctrl+F のハイライト色の色相で、いちばん鮮やかな色 */
function defaultHighlightColor() {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
  return toVividColor(toColorInputValue(raw));
}

/**
 * セクション追加(1 つ目のセクションを複製し、中身と表示を既定に戻す)
 */
function addSection() {
  const sections = document.getElementById('sections');
  const clone = sections.querySelector('.section-frame').cloneNode(true);
  window.StateManager.sectionIdSeq += 1;
  clone.dataset.sectionId = `section-${window.StateManager.sectionIdSeq}`;

  window.StateManager.resetSectionView(clone, defaultHighlightColor());
  bindSectionEvents(clone);
  sections.insertBefore(clone, sections.querySelector('.add-section-btn-wrapper'));

  window.StateManager.saveState();
}

/**
 * セクション削除。最後の 1 つは消さずに空に戻す
 */
function removeSection(btn) {
  const section = sectionOf(btn);
  const sectionId = section.dataset.sectionId;

  // エディタのハイライトを消す
  vscode.postMessage({ command: 'clearHighlight', sectionId });
  window.StateManager.sectionStates.delete(sectionId);
  // このセクションのファイルの折りたたみ状態も忘れる
  for (const key of [...window.StateManager.fileVisibilityStates.keys()]) {
    if (key.startsWith(`${sectionId}-`)) {
      window.StateManager.fileVisibilityStates.delete(key);
    }
  }

  if (document.querySelectorAll('.section-frame').length <= 1) {
    window.StateManager.resetSectionView(section, defaultHighlightColor());
    window.StateManager.getSectionState(sectionId);
  } else {
    section.remove();
  }

  window.StateManager.saveState();
}

/**
 * セクションの中のボタン・入力欄にイベントを付ける
 */
function bindSectionEvents(section) {
  const on = (role, type, handler) => {
    section.querySelectorAll(`[data-role="${role}"]`).forEach(el => { el[`on${type}`] = handler; });
  };
  const save = () => window.StateManager.saveState();

  on('query', 'keydown', function (e) { onQueryKeyDown(e, this); });
  on('query', 'input', function () { onQueryInput(this); });
  on('replaceText', 'keydown', function (e) { onReplaceKeyDown(e, this); });
  on('replaceText', 'input', save);
  on('includePattern', 'keydown', function (e) { onFilterPatternKeyDown(e, this); });
  on('includePattern', 'input', save);
  on('excludePattern', 'keydown', function (e) { onFilterPatternKeyDown(e, this); });
  on('excludePattern', 'input', save);
  on('highlightColor', 'change', function () { onHighlightColorChange(this); });

  on('searchBtn', 'click', function () { window.SearchHandlers.search(undefined, this); });
  on('searchDown', 'click', function () { moveCurrent(this, 1); });
  on('searchUp', 'click', function () { moveCurrent(this, -1); });
  on('caseBtn', 'click', function () { toggleOption('case', this); });
  on('wordBtn', 'click', function () { toggleOption('word', this); });
  on('regexBtn', 'click', function () { toggleOption('regex', this); });
  on('rangeBtn', 'click', function () { toggleRangeMode(this); });
  on('scopeBtn', 'click', function () { toggleScopeMode(this); });
  on('replaceToggleBtn', 'click', function () { toggleReplaceBox(this); });
  on('replaceOne', 'click', function () { window.SearchHandlers.replaceOne(this); });
  on('replaceAll', 'click', function () { window.SearchHandlers.replaceAll(this); });
  on('resultHeader', 'click', function (event) { return toggleResultList(this, event); });
  on('resultHeader', 'keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') {
      toggleResultList(this, event);
    }
  });

  // F3 / Shift+F3: セクションの中のどこにフォーカスがあっても、次 / 前の一致へ(VS Code の検索と同じ)
  section.onkeydown = function (event) {
    if (event.key !== 'F3') return;
    event.preventDefault();
    const btn = section.querySelector(event.shiftKey ? '[data-role="searchUp"]' : '[data-role="searchDown"]');
    if (btn) moveCurrent(btn, event.shiftKey ? -1 : 1);
  };
  section.querySelectorAll('.remove-section-btn').forEach(btn => {
    btn.onclick = function () { removeSection(this); };
  });

  // 結果一覧のスクロール位置を覚える(作り直したときに戻す)
  section.querySelectorAll('[data-role="resultList"]').forEach(resultList => {
    let scrollTimeout;
    resultList.addEventListener('scroll', function () {
      const state = window.StateManager.getSectionState(window.StateManager.getSectionIdFromElem(this));
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => { state.resultScrollTop = this.scrollTop; }, 100);
    });
  });
}

window.EventHandlers = {
  toggleOption,
  toggleRangeMode,
  toggleScopeMode,
  toggleResultList,
  toggleReplaceBox,
  onQueryKeyDown,
  onReplaceKeyDown,
  onHighlightColorChange,
  onFilterPatternKeyDown,
  moveCurrent,
  toColorInputValue,
  toVividColor,
  defaultHighlightColor,
  addSection,
  removeSection,
  bindSectionEvents
};
