function toggleOption(opt, btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const state = window.StateManager.getSectionState(sectionId);
  state.options[opt] = !state.options[opt];
  btn.style.background = state.options[opt]
    ? 'var(--vscode-button-background, #007acc22)'
    : '';
  btn.style.color = state.options[opt]
    ? 'var(--vscode-button-foreground, #fff)'
    : '';

  // ★ キャッシュを無効化
  window.SearchCache.invalidateSearchCache(sectionId);

  // ★ 検索テキストがある場合は再検索を実行
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const queryInput = section.querySelector('[data-role="query"]');
  if (queryInput && queryInput.value.trim()) {
    window.SearchHandlers.search(undefined, btn);
  }

  window.StateManager.saveState(); // 状態保存
}

/**
 * 範囲検索モードのON/OFF（キャッシュ無効化付き）
 */
function toggleRangeMode(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const state = window.StateManager.getSectionState(sectionId);
  state.rangeMode = !state.rangeMode;
  btn.style.background = state.rangeMode ? 'var(--vscode-button-background, #007acc22)' : '';
  btn.style.color = state.rangeMode ? 'var(--vscode-button-foreground, #fff)' : '';
  if (state.rangeMode) {
    vscode.postMessage({ command: 'getSelectionRange', sectionId });
  } else {
    state.rangeStart = null;
    state.rangeEnd = null;
  }

  // ★ キャッシュを無効化
  window.SearchCache.invalidateSearchCache(sectionId);

  // ★ 検索テキストがある場合は再検索を実行
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const queryInput = section.querySelector('[data-role="query"]');
  if (queryInput && queryInput.value.trim()) {
    window.SearchHandlers.search(undefined, btn);
  }
  window.StateManager.saveState(); // 状態保存
}

/**
 * 検索スコープモードのON/OFF（キャッシュ無効化付き）
 */
function toggleScopeMode(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const state = window.StateManager.getSectionState(sectionId);
  state.tabsOnlyMode = !state.tabsOnlyMode;

  // ボタンの表示状態を変更
  if (state.tabsOnlyMode) {
    btn.textContent = '📄'; // タブ表示ファイルのみ
    btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
    btn.style.background = 'var(--vscode-button-background, #007acc22)';
    btn.style.color = 'var(--vscode-button-foreground, #fff)';
  } else {
    btn.textContent = '🌐'; // プロジェクト全体
    btn.title = '検索対象: プロジェクト全体 (クリックでタブ表示ファイルのみに切り替え)';
    btn.style.background = '';
    btn.style.color = '';
  }

  // ★ キャッシュを無効化
  window.SearchCache.invalidateSearchCache(sectionId);

  // 既に検索テキストが入力されている場合は再検索を実行
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const queryInput = section.querySelector('[data-role="query"]');
  if (queryInput && queryInput.value.trim()) {
    window.SearchHandlers.search(undefined, btn);
  }
  window.StateManager.saveState(); // 状態保存
}

function toggleResultList(header, event) {
  // Prevent default behavior and stop event propagation to avoid scroll jumping
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const sectionId = window.StateManager.getSectionIdFromElem(header);
  const state = window.StateManager.getSectionState(sectionId);
  state.resultOpen = !state.resultOpen;
  window.SearchHandlers.updateResultView(sectionId);
  window.StateManager.saveState(); // 状態保存

  // Return false to ensure no default browser behavior
  return false;
}

/**
 * 置換UIの表示/非表示切り替え
 */
function toggleReplaceBox(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const box = section.querySelector('[data-role="replaceBox"]');
  if (box.style.display === 'none') {
    box.style.display = 'flex';
    btn.textContent = '⮝';
  } else {
    box.style.display = 'none';
    btn.textContent = '⮟';
  }
  window.StateManager.saveState(); // 状態保存
}

/**
 * ★ 修正されたEnterキー処理（検索のみ、インデックス移動なし）
 */
function onQueryKeyDown(event, input) {
  if (event.key === 'Enter') {
    // Shift+Enterは廃止、Enterは検索のみ（方向指定なし）
    const sectionId = window.StateManager.getSectionIdFromElem(input);
    const section = input.closest('.section-frame');
    const state = window.StateManager.getSectionState(sectionId);

    // 検索のみ実行（directionをundefinedで明示的に指定）
    const message = {
      command: 'search',
      sectionId,
      text: input.value,
      direction: undefined, // 方向指定なし
      color: section.querySelector('[data-role="highlightColor"]').value,
      caseSensitive: state.options.case,
      word: state.options.word,
      regex: state.options.regex,
      rangeMode: state.rangeMode,
      rangeStart: state.rangeStart,
      rangeEnd: state.rangeEnd,
      includePattern: section.querySelector('[data-role="includePattern"]').value.trim(),
      excludePattern: section.querySelector('[data-role="excludePattern"]').value.trim(),
      isFilterChange: false,
      tabsOnlyMode: state.tabsOnlyMode
    };

    console.log('Sending search-only message from Enter key:', message);
    vscode.postMessage(message);
  }
}

/**
 * 置換テキストボックスでEnterキーで1つ置換
 */
function onReplaceKeyDown(event, input) {
  if (event.key === 'Enter') {
    window.SearchHandlers.replaceOne(input);
  }
}

/**
 * ハイライト色変更時の再描画
 */
function onHighlightColorChange(input) {
  const sectionId = window.StateManager.getSectionIdFromElem(input);
  window.SearchHandlers.search(undefined, input);
  window.StateManager.saveState(); // 色変更時に状態保存
}

/**
 * フィルターパターンでEnterキーが押された時の処理
 */
function onFilterPatternKeyDown(event, input) {
  if (event.key === 'Enter') {
    const sectionId = window.StateManager.getSectionIdFromElem(input);
    // 検索テキストがある場合のみ再検索
    const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
    const queryInput = section.querySelector('[data-role="query"]');
    if (queryInput && queryInput.value.trim()) {
      window.SearchHandlers.searchWithFilterFlag(undefined, input, true); // フィルター変更フラグをtrueに設定
    }
  }
}

/**
 * 色指定の変換
 */
function toColorInputValue(vscodeColor, fallback = '#ffff00') {
  // rgba(255, 255, 0, 0.5) → #ffff00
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
  // #RRGGBBAA → #RRGGBB
  if (/^#[0-9a-fA-F]{8}$/.test(vscodeColor)) {
    return vscodeColor.slice(0, 7);
  }
  // #RRGGBB
  if (/^#[0-9a-fA-F]{6}$/.test(vscodeColor)) {
    return vscodeColor;
  }
  // その他はフォールバック
  return fallback;
}

/**
 * セクション追加
 */
function addSection() {
  const sections = document.getElementById('sections');
  const firstSection = sections.querySelector('.section-frame');
  const clone = firstSection.cloneNode(true);
  window.StateManager.sectionIdSeq += 1;
  const newId = `section-${window.StateManager.sectionIdSeq}`;
  clone.dataset.sectionId = newId;

  // VSCodeのCtrl+Fハイライト色を取得し、input[type="color"]用に変換
  let rawColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
  let defaultColor = toColorInputValue(rawColor);

  clone.querySelectorAll('input').forEach(input => {
    if (input.type === 'text') input.value = '';
    if (input.type === 'color') input.value = defaultColor;
  });
  clone.querySelectorAll('[data-role="resultList"]').forEach(list => list.innerHTML = '');
  clone.querySelectorAll('[data-role="resultStatus"]').forEach(span => span.textContent = '0件/0件');
  clone.querySelectorAll('[data-role="focusLine"]').forEach(span => span.textContent = '');
  const replaceBox = clone.querySelector('[data-role="replaceBox"]');
  if (replaceBox) replaceBox.style.display = 'none';
  const replaceToggleBtn = clone.querySelector('[data-role="replaceToggleBtn"]');
  if (replaceToggleBtn) replaceToggleBtn.textContent = '⮟';

  // 複製元の Aa/[ab]/.*/☰ の有効表示を写さない(新しいセクションの設定はすべてオフ)
  clone.querySelectorAll('[data-role="caseBtn"], [data-role="wordBtn"], [data-role="regexBtn"], [data-role="rangeBtn"]').forEach(optBtn => {
    optBtn.style.background = '';
    optBtn.style.color = '';
  });
  clone.querySelectorAll('[data-role="resultStatus"]').forEach(span => span.removeAttribute('title'));
  clone.querySelectorAll('[data-role="toggleIcon"]').forEach(icon => icon.textContent = '▼');
  clone.querySelectorAll('[data-role="resultList"]').forEach(list => list.style.display = 'block');

  // スコープボタンの初期状態を設定（新しいセクション）
  clone.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
    btn.textContent = '📄'; // デフォルトはタブ表示ファイルのみ
    btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
    btn.style.background = 'var(--vscode-button-background, #007acc22)';
    btn.style.color = 'var(--vscode-button-foreground, #fff)';
  });

  bindSectionEvents(clone);

  const addBtnWrapper = sections.querySelector('.add-section-btn-wrapper');
  sections.insertBefore(clone, addBtnWrapper);

  window.StateManager.saveState(); // 状態保存
}

/**
 * セクション削除
 */
function removeSection(btn) {
  const section = btn.closest('.section-frame');
  const sections = document.getElementById('sections');
  const sectionId = section.dataset.sectionId;
  const sectionFrames = sections.querySelectorAll('.section-frame');

  // 1. VSCodeエディタ上のハイライトを解除
  vscode.postMessage({
    command: 'clearHighlight',
    sectionId
  });

  // 2. 状態を削除
  window.StateManager.sectionStates.delete(sectionId);
  // ★ キャッシュも削除
  window.SearchCache.invalidateSearchCache(sectionId);

  // 3. セクションが1つだけの場合は、削除後に新しい空のセクションを作成
  if (sectionFrames.length <= 1) {
    // 現在のセクションをクリア（削除の代わり）
    const queryInput = section.querySelector('[data-role="query"]');
    const replaceInput = section.querySelector('[data-role="replaceText"]');
    const includeInput = section.querySelector('[data-role="includePattern"]');
    const excludeInput = section.querySelector('[data-role="excludePattern"]');

    if (queryInput) queryInput.value = '';
    if (replaceInput) replaceInput.value = '';
    if (includeInput) includeInput.value = '';
    if (excludeInput) excludeInput.value = '';

    // 検索結果表示もクリア
    const resultList = section.querySelector('[data-role="resultList"]');
    const resultStatus = section.querySelector('[data-role="resultStatus"]');
    const focusLine = section.querySelector('[data-role="focusLine"]');

    if (resultList) resultList.innerHTML = '';
    if (resultStatus) resultStatus.textContent = '0件/0件';
    if (focusLine) focusLine.textContent = '';

    // 置換ボックスを閉じる
    const replaceBox = section.querySelector('[data-role="replaceBox"]');
    const replaceToggleBtn = section.querySelector('[data-role="replaceToggleBtn"]');
    if (replaceBox) replaceBox.style.display = 'none';
    if (replaceToggleBtn) replaceToggleBtn.textContent = '⮟';

    // オプションボタンをリセット
    section.querySelectorAll('[data-role="caseBtn"], [data-role="wordBtn"], [data-role="regexBtn"], [data-role="rangeBtn"]').forEach(optBtn => {
      optBtn.style.background = '';
      optBtn.style.color = '';
    });

    // スコープボタンをデフォルトに戻す
    section.querySelectorAll('[data-role="scopeBtn"]').forEach(scopeBtn => {
      scopeBtn.textContent = '📄';
      scopeBtn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
      scopeBtn.style.background = 'var(--vscode-button-background, #007acc22)';
      scopeBtn.style.color = 'var(--vscode-button-foreground, #fff)';
    });

    // 新しい状態で初期化
    const newSectionId = section.dataset.sectionId;
    window.StateManager.sectionStates.delete(newSectionId); // 古い状態を削除
    window.StateManager.getSectionState(newSectionId); // 新しい状態を初期化
  } else {
    // 4. セクションが複数ある場合は通常通り削除
    section.remove();
  }

  window.StateManager.saveState(); // 状態保存
}

function toggleResultList(header, event) {
  // Prevent default behavior and stop event propagation to avoid scroll jumping
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const sectionId = window.StateManager.getSectionIdFromElem(header);
  const state = window.StateManager.getSectionState(sectionId);
  state.resultOpen = !state.resultOpen;
  window.SearchHandlers.updateResultView(sectionId);
  window.StateManager.saveState(); // 状態保存

  // Return false to ensure no default browser behavior
  return false;
}

/**
 * 置換UIの表示/非表示切り替え
 */
function toggleReplaceBox(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const box = section.querySelector('[data-role="replaceBox"]');
  if (box.style.display === 'none') {
    box.style.display = 'flex';
    btn.textContent = '⮝';
  } else {
    box.style.display = 'none';
    btn.textContent = '⮟';
  }
  window.StateManager.saveState(); // 状態保存
}

/**
 * ★ 修正されたEnterキー処理（検索のみ、インデックス移動なし）
 */
function onQueryKeyDown(event, input) {
  if (event.key === 'Enter') {
    // Shift+Enterは廃止、Enterは検索のみ（方向指定なし）
    const sectionId = window.StateManager.getSectionIdFromElem(input);
    const section = input.closest('.section-frame');
    const state = window.StateManager.getSectionState(sectionId);

    // 検索のみ実行（directionをundefinedで明示的に指定）
    const message = {
      command: 'search',
      sectionId,
      text: input.value,
      direction: undefined, // 方向指定なし
      color: section.querySelector('[data-role="highlightColor"]').value,
      caseSensitive: state.options.case,
      word: state.options.word,
      regex: state.options.regex,
      rangeMode: state.rangeMode,
      rangeStart: state.rangeStart,
      rangeEnd: state.rangeEnd,
      includePattern: section.querySelector('[data-role="includePattern"]').value.trim(),
      excludePattern: section.querySelector('[data-role="excludePattern"]').value.trim(),
      isFilterChange: false,
      tabsOnlyMode: state.tabsOnlyMode
    };

    console.log('Sending search-only message from Enter key:', message);
    vscode.postMessage(message);
  }
}

/**
 * 置換テキストボックスでEnterキーで1つ置換
 */
function onReplaceKeyDown(event, input) {
  if (event.key === 'Enter') {
    window.SearchHandlers.replaceOne(input);
  }
}

/**
 * ハイライト色変更時の再描画
 */
function onHighlightColorChange(input) {
  const sectionId = window.StateManager.getSectionIdFromElem(input);
  window.SearchHandlers.search(undefined, input);
  window.StateManager.saveState(); // 色変更時に状態保存
}

/**
 * フィルターパターンでEnterキーが押された時の処理
 */
function onFilterPatternKeyDown(event, input) {
  if (event.key === 'Enter') {
    const sectionId = window.StateManager.getSectionIdFromElem(input);
    // 検索テキストがある場合のみ再検索
    const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
    const queryInput = section.querySelector('[data-role="query"]');
    if (queryInput && queryInput.value.trim()) {
      window.SearchHandlers.searchWithFilterFlag(undefined, input, true); // フィルター変更フラグをtrueに設定
    }
  }
}

/**
 * イベントバインド
 */
function bindSectionEvents(section) {
  console.log('Binding events for section:', section.dataset.sectionId);

  section.querySelectorAll('[data-role="query"]').forEach(input => {
    input.onkeydown = function(e) {
      onQueryKeyDown(e, this);
    };
    input.oninput = function() {
      window.StateManager.saveState(); // テキスト入力時に状態保存
    };
  });
  section.querySelectorAll('[data-role="replaceText"]').forEach(input => {
    input.onkeydown = function(e) {
      onReplaceKeyDown(e, this);
    };
    input.oninput = function() {
      window.StateManager.saveState(); // 置換テキスト入力時に状態保存
    };
  });

  // ★ 結果リストのスクロールイベントをリスニング
  section.querySelectorAll('[data-role="resultList"]').forEach(resultList => {
    let scrollTimeout;
    resultList.addEventListener('scroll', function() {
      const sectionId = window.StateManager.getSectionIdFromElem(this);
      const state = window.StateManager.getSectionState(sectionId);

      // デバウンス処理（頻繁な更新を防ぐ）
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        state.resultScrollTop = this.scrollTop;
        console.log(`Scroll position saved: ${this.scrollTop}`);
      }, 100);
    });
  });

  // ★ 新しい検索ボタン（Enterキーと同じ動作）
  section.querySelectorAll('[data-role="searchBtn"]').forEach(btn => {
    btn.onclick = function() {
      console.log('Search button clicked');
      const sectionId = window.StateManager.getSectionIdFromElem(this);
      const section = this.closest('.section-frame');
      const state = window.StateManager.getSectionState(sectionId);

      // 検索のみ実行（directionをundefinedで明示的に指定）
      const message = {
        command: 'search',
        sectionId,
        text: section.querySelector('[data-role="query"]').value,
        direction: undefined, // 方向指定なし
        color: section.querySelector('[data-role="highlightColor"]').value,
        caseSensitive: state.options.case,
        word: state.options.word,
        regex: state.options.regex,
        rangeMode: state.rangeMode,
        rangeStart: state.rangeStart,
        rangeEnd: state.rangeEnd,
        includePattern: section.querySelector('[data-role="includePattern"]').value.trim(),
        excludePattern: section.querySelector('[data-role="excludePattern"]').value.trim(),
        isFilterChange: false,
        tabsOnlyMode: state.tabsOnlyMode
      };

      console.log('Sending search-only message from search button:', message);
      vscode.postMessage(message);
    };
  });

  // ★ ↓ボタン（純粋なインデックス移動のみ）
  section.querySelectorAll('[data-role="searchDown"]').forEach(btn => {
    btn.onclick = function() {
      console.log('Index down button clicked (pure navigation only)');
      const sectionId = window.StateManager.getSectionIdFromElem(this);
      const state = window.StateManager.getSectionState(sectionId);

      // 検索結果がない場合は何もしない
      if (!state.matches || state.matches.length === 0) {
        console.warn('検索結果がありません。まず🔍ボタンまたはEnterキーで検索を実行してください。');
        // フォーカスを検索ボックスに合わせる
        const queryInput = this.closest('.section-frame').querySelector('[data-role="query"]');
        if (queryInput) queryInput.focus();
        return;
      }

      // 純粋なインデックス移動のみ実行
      const newIndex = (state.currentIndex + 1) % state.matches.length;
      state.currentIndex = newIndex;

      // 件数と今の行の印だけを更新する(一覧は作り直さない)
      window.SearchHandlers.updateCurrentIndexView(sectionId);

      // ジャンプと強調表示を実行
      window.SearchHandlers.jumpTo(newIndex, sectionId);

      // ★ フォーカス移動機能を削除（スクロール位置問題の原因）
      // setTimeout(() => {
      //   const queryInput = this.closest('.section-frame').querySelector('[data-role="query"]');
      //   if (queryInput) queryInput.focus();
      // }, 100);
    };
  });

  // ★ ↑ボタン（純粋なインデックス移動のみ）
  section.querySelectorAll('[data-role="searchUp"]').forEach(btn => {
    btn.onclick = function() {
      console.log('Index up button clicked (pure navigation only)');
      const sectionId = window.StateManager.getSectionIdFromElem(this);
      const state = window.StateManager.getSectionState(sectionId);

      // 検索結果がない場合は何もしない
      if (!state.matches || state.matches.length === 0) {
        console.warn('検索結果がありません。まず🔍ボタンまたはEnterキーで検索を実行してください。');
        // フォーカスを検索ボックスに合わせる
        const queryInput = this.closest('.section-frame').querySelector('[data-role="query"]');
        if (queryInput) queryInput.focus();
        return;
      }

      // 純粋なインデックス移動のみ実行
      const newIndex = (state.currentIndex - 1 + state.matches.length) % state.matches.length;
      state.currentIndex = newIndex;

      // 件数と今の行の印だけを更新する(一覧は作り直さない)
      window.SearchHandlers.updateCurrentIndexView(sectionId);

      // ジャンプと強調表示を実行
      window.SearchHandlers.jumpTo(newIndex, sectionId);

      // ★ フォーカス移動機能を削除（スクロール位置問題の原因）
      // setTimeout(() => {
      //   const queryInput = this.closest('.section-frame').querySelector('[data-role="query"]');
      //   if (queryInput) queryInput.focus();
      // }, 100);
    };
  });

  section.querySelectorAll('[data-role="caseBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleOption('case', this);
    };
  });
  section.querySelectorAll('[data-role="wordBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleOption('word', this);
    };
  });
  section.querySelectorAll('[data-role="regexBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleOption('regex', this);
    };
  });
  section.querySelectorAll('[data-role="rangeBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleRangeMode(this);
    };
  });
  section.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleScopeMode(this);
    };
  });
  section.querySelectorAll('[data-role="replaceToggleBtn"]').forEach(btn => {
    btn.onclick = function() {
      toggleReplaceBox(this);
    };
  });
  section.querySelectorAll('[data-role="replaceOne"]').forEach(btn => {
    btn.onclick = function() {
      window.SearchHandlers.replaceOne(this);
    };
  });
  section.querySelectorAll('[data-role="replaceAll"]').forEach(btn => {
    btn.onclick = function() {
      window.SearchHandlers.replaceAll(this);
    };
  });
  section.querySelectorAll('[data-role="highlightColor"]').forEach(input => {
    input.onchange = function() {
      onHighlightColorChange(this);
    };
  });
  section.querySelectorAll('[data-role="includePattern"], [data-role="excludePattern"]').forEach(input => {
    input.onkeydown = function(e) {
      onFilterPatternKeyDown(e, this);
    };
    input.oninput = function() {
      window.StateManager.saveState(); // フィルターパターン入力時に状態保存
    };
  });
  section.querySelectorAll('.remove-section-btn').forEach(btn => {
    btn.onclick = function() {
      removeSection(this);
    };
  });
  section.querySelectorAll('[data-role="resultHeader"]').forEach(header => {
    header.onclick = function(event) {
      return toggleResultList(this, event);
    };
  });
}

// エクスポート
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
  toColorInputValue,
  addSection,
  removeSection,
  bindSectionEvents
};
