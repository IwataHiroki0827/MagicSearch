const sectionStates = new Map();

const fileVisibilityStates = new Map();
let sectionIdSeq = 1;

/**
 * トグルボタン(Aa・[ab]・.*・☰・📄)の有効/無効を表示する。見た目は CSS が aria-pressed で決める
 */
function setPressed(btn, on) {
  if (!btn) return;
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.classList.toggle('active', !!on);
}

/**
 * 検索対象のボタン(📄 タブのみ / 🌐 プロジェクト全体)の表示
 */
function setScopeButton(btn, tabsOnly) {
  if (!btn) return;
  if (tabsOnly) {
    btn.textContent = '📄';
    btn.title = '検索対象: タブで開いているファイルのみ (クリックでプロジェクト全体に切り替え)';
    btn.setAttribute('aria-label', '検索対象: タブで開いているファイルのみ');
  } else {
    btn.textContent = '🌐';
    btn.title = '検索対象: プロジェクト全体 (クリックでタブで開いているファイルのみに切り替え)';
    btn.setAttribute('aria-label', '検索対象: プロジェクト全体');
  }
  setPressed(btn, tabsOnly);
}

/**
 * 置換欄の表示/非表示
 */
function setReplaceBoxOpen(section, open) {
  const box = section.querySelector('[data-role="replaceBox"]');
  const btn = section.querySelector('[data-role="replaceToggleBtn"]');
  if (box) box.style.display = open ? 'flex' : 'none';
  if (btn) {
    btn.textContent = open ? '⮝' : '⮟';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}

/**
 * セクションの入力・結果・ボタンの表示を既定に戻す(追加したとき・最後の 1 つを削除したとき)
 */
function resetSectionView(section, color) {
  section.querySelectorAll('input').forEach(input => {
    if (input.type === 'text') input.value = '';
    if (input.type === 'color') input.value = color;
  });
  section.querySelectorAll('[data-role="resultList"]').forEach(list => {
    list.innerHTML = '';
    list.style.display = 'block';
  });
  section.querySelectorAll('[data-role="resultStatus"]').forEach(span => {
    span.textContent = '0件/0件';
    span.removeAttribute('title');
  });
  section.querySelectorAll('[data-role="focusLine"]').forEach(span => span.textContent = '');
  section.querySelectorAll('[data-role="toggleIcon"]').forEach(icon => icon.textContent = '▼');
  setReplaceBoxOpen(section, false);
  section.querySelectorAll('[data-role="caseBtn"], [data-role="wordBtn"], [data-role="regexBtn"], [data-role="rangeBtn"]')
    .forEach(btn => setPressed(btn, false));
  setScopeButton(section.querySelector('[data-role="scopeBtn"]'), true);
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
      rangeFileName: null,
      color: '#ffff00',
      tabsOnlyMode: true,
      resultScrollTop: 0
    });
  }
  return sectionStates.get(sectionId);
}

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
      rangeStart: state.rangeStart,
      rangeEnd: state.rangeEnd,
      rangeFileName: state.rangeFileName,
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
  state.rangeStart = state.rangeMode && sectionData.rangeStart != null ? sectionData.rangeStart : null;
  state.rangeEnd = state.rangeMode && sectionData.rangeEnd != null ? sectionData.rangeEnd : null;
  state.rangeFileName = state.rangeMode && sectionData.rangeFileName ? sectionData.rangeFileName : null;
  state.resultOpen = sectionData.resultOpen !== undefined ? sectionData.resultOpen : true;
  state.color = sectionData.color || '#ffff00';
  
  // ボタンと置換欄の表示を復元
  ['case', 'word', 'regex'].forEach(opt => {
    setPressed(section.querySelector(`[data-role="${opt}Btn"]`), state.options[opt]);
  });
  setPressed(section.querySelector('[data-role="rangeBtn"]'), state.rangeMode);
  setScopeButton(section.querySelector('[data-role="scopeBtn"]'), state.tabsOnlyMode);
  setReplaceBoxOpen(section, !!sectionData.replaceBoxOpen);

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
  } else {
    // 検索欄が空のセクションは、拡張側に残っているハイライトを消す(画面を作り直す前の検索が残っていることがある)
    vscode.postMessage({ command: 'clearHighlight', sectionId });
  }
}

/**
 * ファイルブロックの表示/非表示を切り替え
 */
function toggleFileVisibility(sectionId, fileName, headerElement) {
  const key = `${sectionId}-${fileName}`;
  const currentState = fileVisibilityStates.get(key) ?? true; // デフォルトは表示
  const newState = !currentState;
  // 既定(表示)に戻ったものは覚えない(保存する状態を増やさない)
  if (newState) {
    fileVisibilityStates.delete(key);
  } else {
    fileVisibilityStates.set(key, newState);
  }
  
  // 同じファイルブロック内のマッチアイテムを取得
  const fileBlock = headerElement.closest('.result-file-block');
  const matchItems = fileBlock.querySelectorAll('.result-item');
  
  // 表示/非表示を切り替え
  matchItems.forEach(item => {
    item.style.display = newState ? '' : 'none';
  });
  
  // アイコンを更新
  const icon = headerElement.querySelector('.file-toggle-icon');
  if (icon) {
    icon.textContent = newState ? '▼' : '▶'; // ▼ = 下向き、▶ = 右向き
  }
  headerElement.setAttribute('aria-expanded', newState ? 'true' : 'false');
}

// エクスポート
window.StateManager = {
  getSectionIdFromElem,
  getSectionState,
  saveState,
  restoreState,
  restoreSectionState,
  toggleFileVisibility,
  setPressed,
  setScopeButton,
  setReplaceBoxOpen,
  resetSectionView,
  // 状態データへの参照も提供
  get sectionStates() { return sectionStates; },
  get fileVisibilityStates() { return fileVisibilityStates; },
  get sectionIdSeq() { return sectionIdSeq; },
  set sectionIdSeq(value) { sectionIdSeq = value; }
};
