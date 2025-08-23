// VSCode APIを取得
const vscode = acquireVsCodeApi();

// セクションごとの状態管理
const sectionStates = new Map();

// ファイルごとの表示状態管理
const fileVisibilityStates = new Map();

// セクションID生成用
let sectionIdSeq = 1;

// 状態保存機能
function saveState() {
  const sectionsArray = [];
  
  // 現在のセクション情報をDOMから収集
  document.querySelectorAll('.section-frame').forEach(section => {
    const sectionId = section.dataset.sectionId;
    const state = getSectionState(sectionId);
    
    // DOM から現在の入力値を取得
    const queryInput = section.querySelector('[data-role="query"]');
    const replaceInput = section.querySelector('[data-role="replaceText"]');
    const colorInput = section.querySelector('[data-role="highlightColor"]');
    const includeInput = section.querySelector('[data-role="includePattern"]');
    const excludeInput = section.querySelector('[data-role="excludePattern"]');
    const replaceBox = section.querySelector('[data-role="replaceBox"]');
    
    sectionsArray.push({
      id: sectionId,
      query: queryInput ? queryInput.value : '',
      replaceText: replaceInput ? replaceInput.value : '',
      color: colorInput ? colorInput.value : '#ffff00',
      includePattern: includeInput ? includeInput.value : '',
      excludePattern: excludeInput ? excludeInput.value : '',
      options: state.options,
      tabsOnlyMode: state.tabsOnlyMode,
      rangeMode: state.rangeMode,
      resultOpen: state.resultOpen,
      replaceBoxOpen: replaceBox ? (replaceBox.style.display !== 'none') : false
    });
  });
  
  const stateToSave = {
    sections: sectionsArray,
    fileVisibilityStates: Array.from(fileVisibilityStates.entries()),
    sectionIdSeq: sectionIdSeq,
    timestamp: Date.now()
  };
  
  // VSCodeの状態保存APIを使用
  vscode.setState(stateToSave);
  console.log('State saved:', stateToSave);
}

// 状態復元機能
function restoreState() {
  const savedState = vscode.getState();
  if (!savedState || !savedState.sections) {
    console.log('No saved state found, using default');
    return false;
  }
  
  console.log('Restoring state:', savedState);
  
  try {
    // セクションID生成用の値を復元
    sectionIdSeq = savedState.sectionIdSeq || 1;
    
    // ファイル表示状態を復元
    if (savedState.fileVisibilityStates) {
      fileVisibilityStates.clear();
      savedState.fileVisibilityStates.forEach(([key, value]) => {
        fileVisibilityStates.set(key, value);
      });
    }
    
    // 既存のセクションをクリア（最初の1つは残す）
    const existingSections = document.querySelectorAll('.section-frame');
    for (let i = 1; i < existingSections.length; i++) {
      existingSections[i].remove();
    }
    
    // セクションを復元
    const sectionsContainer = document.getElementById('sections');
    const addBtnWrapper = sectionsContainer.querySelector('.add-section-btn-wrapper');
    const firstSection = sectionsContainer.querySelector('.section-frame');
    
    savedState.sections.forEach((sectionData, index) => {
      let section;
      
      if (index === 0 && firstSection) {
        // 最初のセクションは既存のものを使用
        section = firstSection;
        section.dataset.sectionId = sectionData.id;
      } else {
        // 新しいセクションを作成
        section = firstSection.cloneNode(true);
        section.dataset.sectionId = sectionData.id;
        sectionsContainer.insertBefore(section, addBtnWrapper);
        bindSectionEvents(section);
      }
      
      // セクションの状態を復元
      restoreSectionState(section, sectionData);
    });
    
    return true;
  } catch (error) {
    console.error('Failed to restore state:', error);
    return false;
  }
}

// 個別セクションの状態復元
function restoreSectionState(section, sectionData) {
  const sectionId = sectionData.id;
  
  // 入力フィールドの復元
  const queryInput = section.querySelector('[data-role="query"]');
  const replaceInput = section.querySelector('[data-role="replaceText"]');
  const colorInput = section.querySelector('[data-role="highlightColor"]');
  const includeInput = section.querySelector('[data-role="includePattern"]');
  const excludeInput = section.querySelector('[data-role="excludePattern"]');
  
  if (queryInput) queryInput.value = sectionData.query || '';
  if (replaceInput) replaceInput.value = sectionData.replaceText || '';
  if (colorInput) colorInput.value = sectionData.color || '#ffff00';
  if (includeInput) includeInput.value = sectionData.includePattern || '';
  if (excludeInput) excludeInput.value = sectionData.excludePattern || '';
  
  // 内部状態の復元
  const state = getSectionState(sectionId);
  state.options = sectionData.options || { case: false, word: false, regex: false };
  state.tabsOnlyMode = sectionData.tabsOnlyMode !== undefined ? sectionData.tabsOnlyMode : true;
  state.rangeMode = sectionData.rangeMode || false;
  state.resultOpen = sectionData.resultOpen !== undefined ? sectionData.resultOpen : true;
  state.color = sectionData.color || '#ffff00';
  
  // オプションボタンの表示状態を復元
  const caseBtn = section.querySelector('[data-role="caseBtn"]');
  const wordBtn = section.querySelector('[data-role="wordBtn"]');
  const regexBtn = section.querySelector('[data-role="regexBtn"]');
  const rangeBtn = section.querySelector('[data-role="rangeBtn"]');
  const scopeBtn = section.querySelector('[data-role="scopeBtn"]');
  
  // オプションボタンの状態を適用
  [caseBtn, wordBtn, regexBtn, rangeBtn].forEach((btn, index) => {
    if (btn) {
      const optName = ['case', 'word', 'regex', 'range'][index];
      const isActive = optName === 'range' ? state.rangeMode : state.options[optName];
      btn.style.background = isActive ? 'var(--vscode-button-background, #007acc22)' : '';
      btn.style.color = isActive ? 'var(--vscode-button-foreground, #fff)' : '';
    }
  });
  
  // スコープボタンの状態を復元
  if (scopeBtn) {
    if (state.tabsOnlyMode) {
      scopeBtn.textContent = '📄';
      scopeBtn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
      scopeBtn.style.background = 'var(--vscode-button-background, #007acc22)';
      scopeBtn.style.color = 'var(--vscode-button-foreground, #fff)';
    } else {
      scopeBtn.textContent = '🌐';
      scopeBtn.title = '検索対象: プロジェクト全体 (クリックでタブ表示ファイルのみに切り替え)';
      scopeBtn.style.background = '';
      scopeBtn.style.color = '';
    }
  }
  
  // 置換ボックスの表示状態を復元
  const replaceBox = section.querySelector('[data-role="replaceBox"]');
  const replaceToggleBtn = section.querySelector('[data-role="replaceToggleBtn"]');
  if (replaceBox && replaceToggleBtn) {
    if (sectionData.replaceBoxOpen) {
      replaceBox.style.display = 'flex';
      replaceToggleBtn.textContent = '⮝';
    } else {
      replaceBox.style.display = 'none';
      replaceToggleBtn.textContent = '⮟';
    }
  }
  
  // 結果表示の状態を復元
  const toggleIcon = section.querySelector('[data-role="toggleIcon"]');
  const resultList = section.querySelector('[data-role="resultList"]');
  if (toggleIcon && resultList) {
    toggleIcon.textContent = state.resultOpen ? '▼' : '▲';
    resultList.style.display = state.resultOpen ? 'block' : 'none';
  }
  
  // 検索テキストがある場合は再検索を実行
  if (queryInput && queryInput.value.trim()) {
    setTimeout(() => {
      search(undefined, queryInput);
    }, 100); // DOM更新後に実行
  }
}

// セクションIDを取得
function getSectionIdFromElem(elem) {
  const section = elem.closest('.section-frame');
  return section ? section.dataset.sectionId : null;
}

// セクションの状態を取得（なければ初期化）
function getSectionState(sectionId) {
  if (!sectionStates.has(sectionId)) {
    sectionStates.set(sectionId, {
      options: { case: false, word: false, regex: false },
      matches: [],
      currentIndex: 0,
      lines: [],
      resultOpen: true,
      rangeMode: false,
      rangeStart: null,
      rangeEnd: null,
      color: '#ffff00',
      tabsOnlyMode: true  // デフォルトはタブ表示ファイルのみ
    });
  }
  return sectionStates.get(sectionId);
}

// 検索オプションボタンのON/OFF切り替え
function toggleOption(opt, btn) {
  const sectionId = getSectionIdFromElem(btn);
  const state = getSectionState(sectionId);
  state.options[opt] = !state.options[opt];
  btn.style.background = state.options[opt]
    ? 'var(--vscode-button-background, #007acc22)'
    : '';
  btn.style.color = state.options[opt]
    ? 'var(--vscode-button-foreground, #fff)'
    : '';
  saveState(); // 状態保存
}

// 範囲検索モードのON/OFF
function toggleRangeMode(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const state = getSectionState(sectionId);
  state.rangeMode = !state.rangeMode;
  btn.style.background = state.rangeMode ? 'var(--vscode-button-background, #007acc22)' : '';
  btn.style.color = state.rangeMode ? 'var(--vscode-button-foreground, #fff)' : '';
  if (state.rangeMode) {
    vscode.postMessage({ command: 'getSelectionRange', sectionId });
  } else {
    state.rangeStart = null;
    state.rangeEnd = null;
  }
  saveState(); // 状態保存
}

// 検索スコープモードのON/OFF（タブ表示ファイルのみ / プロジェクト全体）
function toggleScopeMode(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const state = getSectionState(sectionId);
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

  // 既に検索テキストが入力されている場合は再検索を実行
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const queryInput = section.querySelector('[data-role="query"]');
  if (queryInput && queryInput.value.trim()) {
    search(undefined, btn);
  }
  saveState(); // 状態保存
}

function toggleResultList(header) {
  const sectionId = getSectionIdFromElem(header);
  const state = getSectionState(sectionId);
  state.resultOpen = !state.resultOpen;
  updateResultView(sectionId);
  saveState(); // 状態保存
}

// 検索実行
function search(direction, btn) {
  console.log('Search function called with direction:', direction);
  const sectionId = getSectionIdFromElem(btn);
  console.log('Section ID:', sectionId);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const text = section.querySelector('[data-role="query"]').value;
  const color = section.querySelector('[data-role="highlightColor"]').value;
  const includePattern = section.querySelector('[data-role="includePattern"]').value;
  const excludePattern = section.querySelector('[data-role="excludePattern"]').value;
  
  const message = {
    command: 'search',
    sectionId,
    text,
    direction,
    color,
    caseSensitive: state.options.case,
    word: state.options.word,
    regex: state.options.regex,
    rangeMode: state.rangeMode,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
    includePattern: includePattern.trim(),
    excludePattern: excludePattern.trim(),
    isFilterChange: false, // 通常の検索はfalse
    tabsOnlyMode: state.tabsOnlyMode // タブ表示ファイルのみモード
  };
  
  console.log('Sending message:', message);
  vscode.postMessage(message);
}

// 置換後の適切な位置への再検索
function searchAfterReplace(sectionId, replacedIndex, replacedPosition, replacedFileName, totalMatches) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const text = section.querySelector('[data-role="query"]').value;
  const color = section.querySelector('[data-role="highlightColor"]').value;
  const includePattern = section.querySelector('[data-role="includePattern"]').value;
  const excludePattern = section.querySelector('[data-role="excludePattern"]').value;
  
  vscode.postMessage({
    command: 'search',
    sectionId,
    text,
    direction: undefined,
    color,
    caseSensitive: state.options.case,
    word: state.options.word,
    regex: state.options.regex,
    rangeMode: state.rangeMode,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
    includePattern: includePattern.trim(),
    excludePattern: excludePattern.trim(),
    isFilterChange: false, // 置換後の検索はfalse
    tabsOnlyMode: state.tabsOnlyMode, // タブ表示ファイルのみモード
    afterReplace: true,
    replacedIndex: replacedIndex,
    replacedPosition: replacedPosition,
    replacedFileName: replacedFileName,
    originalTotalMatches: totalMatches
  });
}

// エディタから範囲情報や検索結果を受け取る
window.addEventListener('message', event => {
  const msg = event.data;
  if (!msg.sectionId) return;
  const state = getSectionState(msg.sectionId);
  if (msg.command === 'setSelectionRange') {
    state.rangeStart = msg.rangeStart;
    state.rangeEnd = msg.rangeEnd;
  }
  if (msg.command === 'showResults') {
    state.matches = msg.matches;
    state.currentIndex = msg.currentIndex;
    state.lines = msg.lines;
    updateResultView(msg.sectionId);
  }
  if (msg.command === 'search') {
    const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
    if (section) {
      search(undefined, section.querySelector('[data-role="query"]'));
    }
  }
  if (msg.command === 'replaceOneComplete') {
    searchAfterReplace(
      msg.sectionId,
      msg.replacedIndex,
      msg.replacedPosition,
      msg.replacedFileName,
      msg.totalMatches
    );
  }
  if (msg.command === 'focusQuery') {
    const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
    if (section) {
      const input = section.querySelector('[data-role="query"]');
      if (input) input.focus();
    }
  }
  if (msg.command === 'focusReplaceText') {
    const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
    if (section) {
      const input = section.querySelector('[data-role="replaceText"]');
      if (input) {
        input.focus();
        input.select(); // テキストを選択状態にして置き換えやすくする
      }
    }
  }
});

// ファイルブロックの表示/非表示を切り替え
function toggleFileVisibility(sectionId, fileName, headerElement) {
  const key = `${sectionId}-${fileName}`;
  const currentState = fileVisibilityStates.get(key) ?? true; // デフォルトは表示
  const newState = !currentState;
  fileVisibilityStates.set(key, newState);
  
  // 同じファイルブロック内のマッチアイテムを取得
  const fileBlock = headerElement.closest('.result-file-block');
  const matchItems = fileBlock.querySelectorAll('.result-item');
  
  // 表示/非表示を切り替え
  matchItems.forEach(item => {
    item.style.display = newState ? 'block' : 'none';
  });
  
  // アイコンを更新
  const icon = headerElement.querySelector('.file-toggle-icon');
  if (icon) {
    icon.textContent = newState ? '▼' : '▶'; // ▼ = 下向き、▶ = 右向き
  }
}

// 検索結果リスト・件数表示の更新
function updateResultView(sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const statusElem = section.querySelector('[data-role="resultStatus"]');
  const focusLineElem = section.querySelector('[data-role="focusLine"]');
  const toggleIconElem = section.querySelector('[data-role="toggleIcon"]');
  const resultList = section.querySelector('[data-role="resultList"]');
  const matches = state.matches;
  const currentIndex = state.currentIndex;
  const lines = state.lines;
  const resultOpen = state.resultOpen;

  const status = (matches.length === 0)
    ? '0件/0件'
    : `${currentIndex + 1}件目/${matches.length}件`;
  statusElem.textContent = status;

  const focusLine =
    (matches.length === 0 || lines.length === 0 || lines[currentIndex] === undefined)
      ? ''
      : `<span>${lines[currentIndex]}</span>
         <span style="float:right; color:#888; font-size:0.9em;">${matches[currentIndex].line + 1}行目</span>`;
  focusLineElem.innerHTML = resultOpen ? '' : focusLine;

  toggleIconElem.textContent = resultOpen ? '▼' : '▲';

  if (resultOpen) {
    resultList.style.display = 'block';
    resultList.innerHTML = '';

    // ファイルごとにグループ化
    const fileGroups = {};
    matches.forEach((m, i) => {
      if (!fileGroups[m.fileName]) fileGroups[m.fileName] = [];
      fileGroups[m.fileName].push({ ...m, matchIndex: i });
    });

    Object.keys(fileGroups).forEach(fileName => {
      // ファイルパスブロック
      const fileBlock = document.createElement('div');
      fileBlock.className = 'result-file-block';
      fileBlock.style.margin = '8px 0 4px 0';
      
      // ファイル名ヘッダー（クリック可能）
      const fileHeader = document.createElement('div');
      fileHeader.className = 'file-header';
      fileHeader.style.cssText = `
        color: #888;
        font-size: 0.95em;
        font-weight: bold;
        margin-bottom: 2px;
        cursor: pointer;
        user-select: none;
        display: flex;
        align-items: center;
        gap: 4px;
      `;
      
      // 表示状態を取得
      const visibilityKey = `${sectionId}-${fileName}`;
      const isVisible = fileVisibilityStates.get(visibilityKey) ?? true;
      
      const toggleIcon = document.createElement('span');
      toggleIcon.className = 'file-toggle-icon';
      toggleIcon.textContent = isVisible ? '▼' : '▶';
      toggleIcon.style.fontSize = '0.8em';
      
      const fileNameSpan = document.createElement('span');
      fileNameSpan.textContent = fileName;
      
      fileHeader.appendChild(toggleIcon);
      fileHeader.appendChild(fileNameSpan);
      
      // クリックイベントを追加
      fileHeader.onclick = () => toggleFileVisibility(sectionId, fileName, fileHeader);
      
      fileBlock.appendChild(fileHeader);

      // 各マッチ行
      fileGroups[fileName].forEach(m => {
        const div = document.createElement('div');
        div.className = 'result-item' + (m.matchIndex === currentIndex ? ' active' : '');
        div.style.marginLeft = '1em';
        
        // 表示状態を反映
        const visibilityKey = `${sectionId}-${fileName}`;
        const isVisible = fileVisibilityStates.get(visibilityKey) ?? true;
        div.style.display = isVisible ? 'block' : 'none';
        
        div.innerHTML = `
          <span>${lines[m.matchIndex]}</span>
          <span style="float:right; color:#888; font-size:0.9em;">${m.line + 1}行目</span>
        `;
        div.onclick = () => jumpTo(m.matchIndex, sectionId);
        fileBlock.appendChild(div);
      });

      resultList.appendChild(fileBlock);
    });
  } else {
    resultList.style.display = 'none';
    resultList.innerHTML = '';
  }
}

// 検索結果クリック時のジャンプ
function jumpTo(idx, sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const color = section.querySelector('[data-role="highlightColor"]').value;
  vscode.postMessage({
    command: 'jumpTo',
    sectionId,
    index: idx,
    color
  });
}

// ハイライト色変更時の再描画
function onHighlightColorChange(input) {
  const sectionId = getSectionIdFromElem(input);
  search(undefined, input);
  saveState(); // 色変更時に状態保存
}

// フィルターパターンでEnterキーが押された時の処理
function onFilterPatternKeyDown(event, input) {
  if (event.key === 'Enter') {
    const sectionId = getSectionIdFromElem(input);
    // 検索テキストがある場合のみ再検索
    const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
    const queryInput = section.querySelector('[data-role="query"]');
    if (queryInput && queryInput.value.trim()) {
      searchWithFilterFlag(undefined, input, true); // フィルター変更フラグをtrueに設定
    }
  }
}

// フィルター変更フラグ付きの検索関数
function searchWithFilterFlag(direction, btn, isFilterChange = false) {
  console.log('Search function called with direction:', direction, 'isFilterChange:', isFilterChange);
  const sectionId = getSectionIdFromElem(btn);
  console.log('Section ID:', sectionId);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const text = section.querySelector('[data-role="query"]').value;
  const color = section.querySelector('[data-role="highlightColor"]').value;
  const includePattern = section.querySelector('[data-role="includePattern"]').value;
  const excludePattern = section.querySelector('[data-role="excludePattern"]').value;
  
  const message = {
    command: 'search',
    sectionId,
    text,
    direction,
    color,
    caseSensitive: state.options.case,
    word: state.options.word,
    regex: state.options.regex,
    rangeMode: state.rangeMode,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
    includePattern: includePattern.trim(),
    excludePattern: excludePattern.trim(),
    isFilterChange: isFilterChange,
    tabsOnlyMode: state.tabsOnlyMode // タブ表示ファイルのみモード
  };
  
  console.log('Sending message:', message);
  vscode.postMessage(message);
}

// 置換UIの表示/非表示切り替え
function toggleReplaceBox(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const box = section.querySelector('[data-role="replaceBox"]');
  if (box.style.display === 'none') {
    box.style.display = 'flex';
    btn.textContent = '⮝';
  } else {
    box.style.display = 'none';
    btn.textContent = '⮟';
  }
  saveState(); // 状態保存
}

// 1件だけ置換
function replaceOne(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const replaceText = section.querySelector('[data-role="replaceText"]').value;
  vscode.postMessage({
    command: 'replaceOne',
    sectionId,
    replaceText
  });
}

// 全件置換
function replaceAll(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const replaceText = section.querySelector('[data-role="replaceText"]').value;
  vscode.postMessage({
    command: 'replaceAll',
    sectionId,
    replaceText
  });
}

// Enterキーで検索実行
function onQueryKeyDown(event, input) {
  if (event.key === 'Enter') {
    if (event.shiftKey) {
      search('up', input);
    } else {
      search('down', input);
    }
  }
}

// 置換テキストボックスでEnterキーで1つ置換
function onReplaceKeyDown(event, input) {
  if (event.key === 'Enter') {
    replaceOne(input);
  }
}

// 色指定の変換
function toColorInputValue(vscodeColor, fallback = '#ffff00') {
  // rgba(255, 255, 0, 0.5) → #ffff00
  if (!vscodeColor) return fallback;
  vscodeColor = vscodeColor.trim();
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

// セクション追加
function addSection() {
  const sections = document.getElementById('sections');
  const firstSection = sections.querySelector('.section-frame');
  const clone = firstSection.cloneNode(true);
  sectionIdSeq += 1;
  const newId = `section-${sectionIdSeq}`;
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
  
  saveState(); // 状態保存
}

// セクション削除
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
  sectionStates.delete(sectionId);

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
    sectionStates.delete(newSectionId); // 古い状態を削除
    getSectionState(newSectionId); // 新しい状態を初期化
  } else {
    // 4. セクションが複数ある場合は通常通り削除
    section.remove();
  }
  
  saveState(); // 状態保存
}

// イベントバインド
function bindSectionEvents(section) {
  console.log('Binding events for section:', section.dataset.sectionId);
  
  section.querySelectorAll('[data-role="query"]').forEach(input => {
    input.onkeydown = function(e) {
      onQueryKeyDown(e, this);
    };
    input.oninput = function() {
      saveState(); // テキスト入力時に状態保存
    };
  });
  section.querySelectorAll('[data-role="replaceText"]').forEach(input => {
    input.onkeydown = function(e) {
      onReplaceKeyDown(e, this);
    };
    input.oninput = function() {
      saveState(); // 置換テキスト入力時に状態保存
    };
  });
  section.querySelectorAll('[data-role="searchDown"]').forEach(btn => {
    btn.onclick = function() {
      console.log('Search down button clicked');
      search('down', this);
    };
  });
  section.querySelectorAll('[data-role="searchUp"]').forEach(btn => {
    btn.onclick = function() {
      console.log('Search up button clicked');
      search('up', this);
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
      replaceOne(this);
    };
  });
  section.querySelectorAll('[data-role="replaceAll"]').forEach(btn => {
    btn.onclick = function() {
      replaceAll(this);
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
      saveState(); // フィルターパターン入力時に状態保存
    };
  });
  section.querySelectorAll('.remove-section-btn').forEach(btn => {
    btn.onclick = function() {
      removeSection(this);
    };
  });
  section.querySelectorAll('[data-role="resultHeader"]').forEach(header => {
    header.onclick = function() {
      toggleResultList(this);
    };
  });
}

// 初期表示時
document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM Content Loaded - Initializing MagicSearch');
  
  // まず状態復元を試みる
  const restored = restoreState();
  
  if (!restored) {
    // 復元できなかった場合はデフォルト初期化
    // VSCodeのCtrl+Fハイライト色を取得
    let rawColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
    let defaultColor = toColorInputValue(rawColor);
    console.log('Default color:', defaultColor);

    document.querySelectorAll('.section-frame').forEach(section => {
      section.querySelectorAll('input[type="color"]').forEach(input => {
        input.value = defaultColor;
      });
      // スコープボタンの初期状態を設定
      section.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
        btn.textContent = '📄'; // デフォルトはタブ表示ファイルのみ
        btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
        btn.style.background = 'var(--vscode-button-background, #007acc22)';
        btn.style.color = 'var(--vscode-button-foreground, #fff)';
      });
      bindSectionEvents(section);
    });
  } else {
    // 復元成功時は最初のセクションにもイベントをバインド
    const firstSection = document.querySelector('.section-frame');
    if (firstSection) {
      bindSectionEvents(firstSection);
    }
  }
  
  const addBtn = document.querySelector('.add-section-btn');
  if (addBtn) {
    addBtn.onclick = addSection;
    console.log('Add section button initialized');
  } else {
    console.error('Add section button not found!');
  }
  
  console.log('Initialization complete');
});

// グローバル公開
window.search = search;
window.searchWithFilterFlag = searchWithFilterFlag;
window.searchAfterReplace = searchAfterReplace;
window.toggleOption = toggleOption;
window.toggleRangeMode = toggleRangeMode;
window.toggleScopeMode = toggleScopeMode;
window.onHighlightColorChange = onHighlightColorChange;
window.onFilterPatternKeyDown = onFilterPatternKeyDown;
window.toggleReplaceBox = toggleReplaceBox;
window.replaceOne = replaceOne;
window.replaceAll = replaceAll;
window.onQueryKeyDown = onQueryKeyDown;
window.onReplaceKeyDown = onReplaceKeyDown;
window.addSection = addSection;
window.removeSection = removeSection;
window.toggleFileVisibility = toggleFileVisibility;
window.toggleResultList = toggleResultList;
// 状態管理関数を公開
window.saveState = saveState;
window.restoreState = restoreState;
