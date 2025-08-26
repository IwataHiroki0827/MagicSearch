// VSCode APIを取得
const vscode = acquireVsCodeApi();

// セクションごとの状態管理
const sectionStates = new Map();

// ファイルごとの表示状態管理
const fileVisibilityStates = new Map();

// セクションID生成用
let sectionIdSeq = 1;

// パフォーマンス設定
const PERFORMANCE_CONFIG = {
  VIRTUAL_SCROLL_THRESHOLD: 200, // この件数以上で仮想スクロール
  BATCH_SIZE: 50, // 一度に表示する件数
  DEBOUNCE_DELAY: 300, // 入力デバウンス時間（ms）
  MAX_VISIBLE_RESULTS: 1000 // 最大表示件数
};

// デバウンス用タイマー
const debounceTimers = new Map();

// プログレス表示管理
const progressStates = new Map();

/**
 * デバウンス処理
 */
function debounce(sectionId, func, delay = PERFORMANCE_CONFIG.DEBOUNCE_DELAY) {
  if (debounceTimers.has(sectionId)) {
    clearTimeout(debounceTimers.get(sectionId));
  }

  const timer = setTimeout(() => {
    func();
    debounceTimers.delete(sectionId);
  }, delay);

  debounceTimers.set(sectionId, timer);
}

/**
 * プログレス表示の更新
 */
function updateProgressDisplay(sectionId, processed, total, percentage) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  if (!section) return;

  let progressBar = section.querySelector('.search-progress');
  if (!progressBar) {
    progressBar = document.createElement('div');
    progressBar.className = 'search-progress';

    const progressFill = document.createElement('div');
    progressFill.className = 'progress-fill';

    const progressText = document.createElement('div');
    progressText.className = 'progress-text';

    progressBar.appendChild(progressFill);
    progressBar.appendChild(progressText);

    const resultFrame = section.querySelector('.result-frame');
    resultFrame.insertBefore(progressBar, resultFrame.firstChild);
  }

  const progressFill = progressBar.querySelector('.progress-fill');
  const progressText = progressBar.querySelector('.progress-text');

  if (progressFill && progressText) {
    progressFill.style.width = `${percentage}%`;
    progressText.textContent = `検索中... ${processed}/${total} ファイル (${percentage}%)`;
  }
}

/**
 * プログレス表示を隠す
 */
function hideProgressDisplay(sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  if (!section) return;

  const progressBar = section.querySelector('.search-progress');
  if (progressBar) {
    setTimeout(() => {
      progressBar.remove();
    }, 500);
  }
}

/**
 * バッチ処理による結果表示
 */
function displayResultsInBatches(sectionId, matches, lines, currentIndex) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const resultList = section.querySelector('[data-role="resultList"]');

  const fileGroups = {};
  matches.forEach((m, i) => {
    if (!fileGroups[m.fileName]) fileGroups[m.fileName] = [];
    fileGroups[m.fileName].push({ ...m, matchIndex: i, lineText: lines[i] || '' });
  });

  resultList.innerHTML = '';

  const fileNames = Object.keys(fileGroups);
  if (matches.length > PERFORMANCE_CONFIG.MAX_VISIBLE_RESULTS) {
    const limitMessage = document.createElement('div');
    limitMessage.className = 'large-results-warning';
    limitMessage.innerHTML = `
      <strong>⚠️ 大量の検索結果</strong><br>
      ${matches.length}件の結果が見つかりました。表示は${PERFORMANCE_CONFIG.MAX_VISIBLE_RESULTS}件に制限されています。<br>
      フィルターパターンを使用してより具体的な検索を行うことをお勧めします。
    `;
    resultList.appendChild(limitMessage);
  }

  let displayedCount = 0;
  for (const fileName of fileNames.slice(0, 50)) {
    if (displayedCount >= PERFORMANCE_CONFIG.MAX_VISIBLE_RESULTS) break;

    const fileBlock = document.createElement('div');
    fileBlock.className = 'result-file-block';

    const fileHeader = document.createElement('div');
    fileHeader.className = 'file-header';

    const visibilityKey = `${sectionId}-${fileName}`;
    const isVisible = fileVisibilityStates.get(visibilityKey) ?? true;

    const toggleIcon = document.createElement('span');
    toggleIcon.className = 'file-toggle-icon';
    toggleIcon.textContent = isVisible ? '▼' : '▶';

    const fileNameSpan = document.createElement('span');
    fileNameSpan.textContent = fileName;

    const countSpan = document.createElement('span');
    countSpan.className = 'result-count';
    countSpan.textContent = ` (${fileGroups[fileName].length}件)`;

    fileHeader.appendChild(toggleIcon);
    fileHeader.appendChild(fileNameSpan);
    fileHeader.appendChild(countSpan);

    fileHeader.onclick = () => toggleFileVisibility(sectionId, fileName, fileHeader);
    fileBlock.appendChild(fileHeader);

    const fileMatches = fileGroups[fileName].slice(0, 100);
    fileMatches.forEach(m => {
      if (displayedCount >= PERFORMANCE_CONFIG.MAX_VISIBLE_RESULTS) return;

      const div = document.createElement('div');
      div.className = 'result-item' + (m.matchIndex === currentIndex ? ' active' : '');
      div.style.marginLeft = '1em';
      div.style.display = isVisible ? 'block' : 'none';

      div.innerHTML = `
        <span>${m.lineText}</span>
        <span style="float:right; color:#888; font-size:0.9em;">${m.line + 1}行目</span>
      `;
      div.onclick = () => jumpTo(m.matchIndex, sectionId);
      fileBlock.appendChild(div);

      displayedCount++;
    });

    resultList.appendChild(fileBlock);
  }
}

// メッセージハンドリング
window.addEventListener('message', event => {
  const msg = event.data;
  if (!msg.sectionId && !['restoreState'].includes(msg.command)) return;

  const state = msg.sectionId ? getSectionState(msg.sectionId) : null;

  switch (msg.command) {
    case 'searchStarted':
      progressStates.set(msg.sectionId, { isSearching: true });
      break;

    case 'searchProgress':
      updateProgressDisplay(msg.sectionId, msg.processed, msg.total, msg.percentage);
      break;

    case 'searchCompleted':
      progressStates.delete(msg.sectionId);
      hideProgressDisplay(msg.sectionId);
      break;

    case 'searchError':
      progressStates.delete(msg.sectionId);
      hideProgressDisplay(msg.sectionId);
      console.error('Search error:', msg.error);
      break;

    case 'setSelectionRange':
      if (state) {
        state.rangeStart = msg.rangeStart;
        state.rangeEnd = msg.rangeEnd;
      }
      break;

    case 'showResults':
      if (state) {
        state.matches = msg.matches;
        state.currentIndex = msg.currentIndex;
        state.lines = msg.lines;
        updateResultViewOptimized(msg.sectionId);
      }
      break;

    case 'search':
      const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (section) {
        search(undefined, section.querySelector('[data-role="query"]'));
      }
      break;

    case 'replaceOneComplete':
      searchAfterReplace(
        msg.sectionId,
        msg.replacedIndex,
        msg.replacedPosition,
        msg.replacedFileName,
        msg.totalMatches
      );
      break;

    case 'focusQuery':
      const querySection = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (querySection) {
        const input = querySection.querySelector('[data-role="query"]');
        if (input) input.focus();
      }
      break;

    case 'focusReplaceText':
      const replaceSection = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (replaceSection) {
        const input = replaceSection.querySelector('[data-role="replaceText"]');
        if (input) {
          input.focus();
          input.select();
        }
      }
      break;

    case 'restoreState':
      restoreState();
      break;
  }
});

/**
 * 最適化された結果表示更新
 */
function updateResultViewOptimized(sectionId) {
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

  const status = (matches.length === 0) ? '0件/0件' : `${currentIndex + 1}件目/${matches.length}件`;
  statusElem.textContent = status;

  const focusLine = (matches.length === 0 || lines.length === 0 || lines[currentIndex] === undefined)
    ? ''
    : `<span>${lines[currentIndex]}</span>
       <span style="float:right; color:#888; font-size:0.9em;">${matches[currentIndex].line + 1}行目</span>`;
  focusLineElem.innerHTML = resultOpen ? '' : focusLine;

  toggleIconElem.textContent = resultOpen ? '▼' : '▲';

  if (resultOpen) {
    resultList.style.display = 'block';
    displayResultsInBatches(sectionId, matches, lines, currentIndex);
  } else {
    resultList.style.display = 'none';
    resultList.innerHTML = '';
  }
}

/**
 * 入力イベントの最適化
 */
function onQueryInput(input) {
  const sectionId = getSectionIdFromElem(input);

  debounce(`input-${sectionId}`, () => {
    if (input.value.trim()) {
      search(undefined, input);
    } else {
      vscode.postMessage({
        command: 'clearHighlight',
        sectionId
      });
      const section = input.closest('.section-frame');
      const resultList = section.querySelector('[data-role="resultList"]');
      const statusElem = section.querySelector('[data-role="resultStatus"]');
      resultList.innerHTML = '';
      statusElem.textContent = '0件/0件';
    }
    saveState();
  });
}

// 状態管理関数（既存のsidebar.jsから継承）
function saveState() {
  const sectionsArray = [];

  document.querySelectorAll('.section-frame').forEach(section => {
    const sectionId = section.dataset.sectionId;
    const state = getSectionState(sectionId);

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

  vscode.setState(stateToSave);
  console.log('State saved:', stateToSave);
}

function restoreState() {
  const savedState = vscode.getState();
  if (!savedState || !savedState.sections) {
    console.log('No saved state found, using default');
    return false;
  }

  console.log('Restoring state:', savedState);

  try {
    sectionIdSeq = savedState.sectionIdSeq || 1;

    if (savedState.fileVisibilityStates) {
      fileVisibilityStates.clear();
      savedState.fileVisibilityStates.forEach(([key, value]) => {
        fileVisibilityStates.set(key, value);
      });
    }

    const existingSections = document.querySelectorAll('.section-frame');
    for (let i = 1; i < existingSections.length; i++) {
      existingSections[i].remove();
    }

    const sectionsContainer = document.getElementById('sections');
    const addBtnWrapper = sectionsContainer.querySelector('.add-section-btn-wrapper');
    const firstSection = sectionsContainer.querySelector('.section-frame');

    savedState.sections.forEach((sectionData, index) => {
      let section;

      if (index === 0 && firstSection) {
        section = firstSection;
        section.dataset.sectionId = sectionData.id;
      } else {
        section = firstSection.cloneNode(true);
        section.dataset.sectionId = sectionData.id;
        sectionsContainer.insertBefore(section, addBtnWrapper);
        bindSectionEvents(section);
      }

      restoreSectionState(section, sectionData);
    });

    return true;
  } catch (error) {
    console.error('Failed to restore state:', error);
    return false;
  }
}

function restoreSectionState(section, sectionData) {
  const sectionId = sectionData.id;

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

  const state = getSectionState(sectionId);
  state.options = sectionData.options || { case: false, word: false, regex: false };
  state.tabsOnlyMode = sectionData.tabsOnlyMode !== undefined ? sectionData.tabsOnlyMode : true;
  state.rangeMode = sectionData.rangeMode || false;
  state.resultOpen = sectionData.resultOpen !== undefined ? sectionData.resultOpen : true;
  state.color = sectionData.color || '#ffff00';

  const caseBtn = section.querySelector('[data-role="caseBtn"]');
  const wordBtn = section.querySelector('[data-role="wordBtn"]');
  const regexBtn = section.querySelector('[data-role="regexBtn"]');
  const rangeBtn = section.querySelector('[data-role="rangeBtn"]');
  const scopeBtn = section.querySelector('[data-role="scopeBtn"]');

  [caseBtn, wordBtn, regexBtn, rangeBtn].forEach((btn, index) => {
    if (btn) {
      const optName = ['case', 'word', 'regex', 'range'][index];
      const isActive = optName === 'range' ? state.rangeMode : state.options[optName];
      btn.style.background = isActive ? 'var(--vscode-button-background, #007acc22)' : '';
      btn.style.color = isActive ? 'var(--vscode-button-foreground, #fff)' : '';
    }
  });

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

  const toggleIcon = section.querySelector('[data-role="toggleIcon"]');
  const resultList = section.querySelector('[data-role="resultList"]');
  if (toggleIcon && resultList) {
    toggleIcon.textContent = state.resultOpen ? '▼' : '▲';
    resultList.style.display = state.resultOpen ? 'block' : 'none';
  }

  if (queryInput && queryInput.value.trim()) {
    setTimeout(() => {
      search(undefined, queryInput);
    }, 100);
  }
}

function getSectionIdFromElem(elem) {
  const section = elem.closest('.section-frame');
  return section ? section.dataset.sectionId : null;
}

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
      tabsOnlyMode: true
    });
  }
  return sectionStates.get(sectionId);
}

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
  saveState();
}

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
  saveState();
}

function toggleScopeMode(btn) {
  const sectionId = getSectionIdFromElem(btn);
  const state = getSectionState(sectionId);
  state.tabsOnlyMode = !state.tabsOnlyMode;

  if (state.tabsOnlyMode) {
    btn.textContent = '📄';
    btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
    btn.style.background = 'var(--vscode-button-background, #007acc22)';
    btn.style.color = 'var(--vscode-button-foreground, #fff)';
  } else {
    btn.textContent = '🌐';
    btn.title = '検索対象: プロジェクト全体 (クリックでタブ表示ファイルのみに切り替え)';
btn.style.background = '';
    btn.style.color = '';
  }

  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const queryInput = section.querySelector('[data-role="query"]');
  if (queryInput && queryInput.value.trim()) {
    search(undefined, btn);
  }
  saveState();
}

function toggleResultList(header) {
  const sectionId = getSectionIdFromElem(header);
  const state = getSectionState(sectionId);
  state.resultOpen = !state.resultOpen;
  updateResultViewOptimized(sectionId);
  saveState();
}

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
    isFilterChange: false,
    tabsOnlyMode: state.tabsOnlyMode
  };

  console.log('Sending message:', message);
  vscode.postMessage(message);
}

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
    isFilterChange: false,
    tabsOnlyMode: state.tabsOnlyMode,
    afterReplace: true,
    replacedIndex: replacedIndex,
    replacedPosition: replacedPosition,
    replacedFileName: replacedFileName,
    originalTotalMatches: totalMatches
  });
}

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
    tabsOnlyMode: state.tabsOnlyMode
  };

  console.log('Sending message:', message);
  vscode.postMessage(message);
}

function toggleFileVisibility(sectionId, fileName, headerElement) {
  const key = `${sectionId}-${fileName}`;
  const currentState = fileVisibilityStates.get(key) ?? true;
  const newState = !currentState;
  fileVisibilityStates.set(key, newState);

  const fileBlock = headerElement.closest('.result-file-block');
  const matchItems = fileBlock.querySelectorAll('.result-item');

  matchItems.forEach(item => {
    item.style.display = newState ? 'block' : 'none';
  });

  const icon = headerElement.querySelector('.file-toggle-icon');
  if (icon) {
    icon.textContent = newState ? '▼' : '▶';
  }
}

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

function onHighlightColorChange(input) {
  const sectionId = getSectionIdFromElem(input);
  search(undefined, input);
  saveState();
}

function onFilterPatternKeyDown(event, input) {
  if (event.key === 'Enter') {
    const sectionId = getSectionIdFromElem(input);
    const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
    const queryInput = section.querySelector('[data-role="query"]');
    if (queryInput && queryInput.value.trim()) {
      searchWithFilterFlag(undefined, input, true);
    }
  }
}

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
  saveState();
}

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

function onQueryKeyDown(event, input) {
  if (event.key === 'Enter') {
    if (event.shiftKey) {
      search('up', input);
    } else {
      search('down', input);
    }
  }
}

function onReplaceKeyDown(event, input) {
  if (event.key === 'Enter') {
    replaceOne(input);
  }
}

function toColorInputValue(vscodeColor, fallback = '#ffff00') {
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
  if (/^#[0-9a-fA-F]{8}$/.test(vscodeColor)) {
    return vscodeColor.slice(0, 7);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(vscodeColor)) {
    return vscodeColor;
  }
  return fallback;
}

function addSection() {
  const sections = document.getElementById('sections');
  const firstSection = sections.querySelector('.section-frame');
  const clone = firstSection.cloneNode(true);
  sectionIdSeq += 1;
  const newId = `section-${sectionIdSeq}`;
  clone.dataset.sectionId = newId;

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

  clone.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
    btn.textContent = '📄';
    btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
    btn.style.background = 'var(--vscode-button-background, #007acc22)';
    btn.style.color = 'var(--vscode-button-foreground, #fff)';
  });

  bindSectionEvents(clone);

  const addBtnWrapper = sections.querySelector('.add-section-btn-wrapper');
  sections.insertBefore(clone, addBtnWrapper);

  saveState();
}

function removeSection(btn) {
  const section = btn.closest('.section-frame');
  const sections = document.getElementById('sections');
  const sectionId = section.dataset.sectionId;
  const sectionFrames = sections.querySelectorAll('.section-frame');

  vscode.postMessage({
    command: 'clearHighlight',
    sectionId
  });

  sectionStates.delete(sectionId);

  if (sectionFrames.length <= 1) {
    const queryInput = section.querySelector('[data-role="query"]');
    const replaceInput = section.querySelector('[data-role="replaceText"]');
    const includeInput = section.querySelector('[data-role="includePattern"]');
    const excludeInput = section.querySelector('[data-role="excludePattern"]');

    if (queryInput) queryInput.value = '';
    if (replaceInput) replaceInput.value = '';
    if (includeInput) includeInput.value = '';
    if (excludeInput) excludeInput.value = '';

    const resultList = section.querySelector('[data-role="resultList"]');
    const resultStatus = section.querySelector('[data-role="resultStatus"]');
    const focusLine = section.querySelector('[data-role="focusLine"]');

    if (resultList) resultList.innerHTML = '';
    if (resultStatus) resultStatus.textContent = '0件/0件';
    if (focusLine) focusLine.textContent = '';

    const replaceBox = section.querySelector('[data-role="replaceBox"]');
    const replaceToggleBtn = section.querySelector('[data-role="replaceToggleBtn"]');
    if (replaceBox) replaceBox.style.display = 'none';
    if (replaceToggleBtn) replaceToggleBtn.textContent = '⮟';

    section.querySelectorAll('[data-role="caseBtn"], [data-role="wordBtn"], [data-role="regexBtn"], [data-role="rangeBtn"]').forEach(optBtn => {
      optBtn.style.background = '';
      optBtn.style.color = '';
    });

    section.querySelectorAll('[data-role="scopeBtn"]').forEach(scopeBtn => {
      scopeBtn.textContent = '📄';
      scopeBtn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
      scopeBtn.style.background = 'var(--vscode-button-background, #007acc22)';
      scopeBtn.style.color = 'var(--vscode-button-foreground, #fff)';
    });

    const newSectionId = section.dataset.sectionId;
    sectionStates.delete(newSectionId);
    getSectionState(newSectionId);
  } else {
    section.remove();
  }

  saveState();
}

function bindSectionEvents(section) {
  console.log('Binding events for section:', section.dataset.sectionId);

  section.querySelectorAll('[data-role="query"]').forEach(input => {
    input.onkeydown = function(e) {
      onQueryKeyDown(e, this);
    };
    input.oninput = function() {
      onQueryInput(this); // 最適化版の入力イベントを使用
    };
  });

  section.querySelectorAll('[data-role="replaceText"]').forEach(input => {
    input.onkeydown = function(e) {
      onReplaceKeyDown(e, this);
    };
    input.oninput = function() {
      saveState();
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
      saveState();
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

document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM Content Loaded - Initializing MagicSearch');

  const restored = restoreState();

  if (!restored) {
    let rawColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
    let defaultColor = toColorInputValue(rawColor);
    console.log('Default color:', defaultColor);

    document.querySelectorAll('.section-frame').forEach(section => {
      section.querySelectorAll('input[type="color"]').forEach(input => {
        input.value = defaultColor;
      });
      section.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
        btn.textContent = '📄';
        btn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
        btn.style.background = 'var(--vscode-button-background, #007acc22)';
        btn.style.color = 'var(--vscode-button-foreground, #fff)';
      });
      bindSectionEvents(section);
    });
  } else {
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
window.saveState = saveState;
window.restoreState = restoreState;
