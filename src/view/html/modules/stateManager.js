/**
 * 状態管理モジュール
 * セクション状態、ファイル表示状態、状態の保存・復元を担当
 */

// セクションごとの状態管理
const sectionStates = new Map();

// ファイルごとの表示状態管理
const fileVisibilityStates = new Map();

// セクションID生成用
let sectionIdSeq = 1;

/**
 * セクションIDを取得
 */
function getSectionIdFromElem(elem) {
  const section = elem.closest('.section-frame');
  return section ? section.dataset.sectionId : null;
}

/**
 * セクションの状態を取得（なければ初期化）
 */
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
      tabsOnlyMode: true,  // デフォルトはタブ表示ファイルのみ
      resultScrollTop: 0   // ★ 結果リストのスクロール位置を保持
    });
  }
  return sectionStates.get(sectionId);
}

/**
 * 状態保存機能
 */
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

/**
 * 状態復元機能
 */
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
        // bindSectionEventsは外部から注入される
        if (window.EventHandlers && window.EventHandlers.bindSectionEvents) {
          window.EventHandlers.bindSectionEvents(section);
        }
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

/**
 * 個別セクションの状態復元
 */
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
      if (window.SearchHandlers && window.SearchHandlers.search) {
        window.SearchHandlers.search(undefined, queryInput);
      }
    }, 100); // DOM更新後に実行
  }
}

/**
 * ファイルブロックの表示/非表示を切り替え
 */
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

// エクスポート
window.StateManager = {
  getSectionIdFromElem,
  getSectionState,
  saveState,
  restoreState,
  restoreSectionState,
  toggleFileVisibility,
  // 状態データへの参照も提供
  get sectionStates() { return sectionStates; },
  get fileVisibilityStates() { return fileVisibilityStates; },
  get sectionIdSeq() { return sectionIdSeq; },
  set sectionIdSeq(value) { sectionIdSeq = value; }
};
