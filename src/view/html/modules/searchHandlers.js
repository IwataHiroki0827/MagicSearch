/**
 * 検索ハンドラーモジュール
 * 検索実行、置換、結果表示の更新を担当
 */

/**
 * 検索実行
 */
function search(direction, btn) {
  console.log('Search function called with direction:', direction);
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  console.log('Section ID:', sectionId);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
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

/**
 * 置換後の適切な位置への再検索
 */
function searchAfterReplace(sectionId, replacedIndex, replacedPosition, replacedFileName, totalMatches) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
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

/**
 * フィルター変更フラグ付きの検索関数
 */
function searchWithFilterFlag(direction, btn, isFilterChange = false) {
  console.log('Search function called with direction:', direction, 'isFilterChange:', isFilterChange);
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  console.log('Section ID:', sectionId);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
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

/**
 * 検索結果クリック時のジャンプ
 */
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

/**
 * テキストを1行に制限し、行番号を付与
 */
function formatLineText(text, lineNumber) {
  if (!text || typeof text !== 'string') {
    return `<span style="color:#666; font-style:italic;">(空行)</span> <span style="color:#888; font-size:0.9em;">${lineNumber}行目</span>`;
  }
  
  // 改行を削除し、先頭・末尾の空白をトリム
  const singleLine = text.replace(/\r?\n/g, ' ').trim();
  
  // 長すぎる場合は省略
  const maxLength = 80;
  const displayText = singleLine.length > maxLength 
    ? singleLine.substring(0, maxLength) + '...' 
    : singleLine;
  
  // HTMLエスケープ
  const escapedText = displayText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  
  return `<span>${escapedText}</span> <span style="color:#888; font-size:0.9em;">${lineNumber}行目</span>`;
}

/**
 * 検索結果リスト・件数表示の更新（1行表示対応）
 */
function updateResultView(sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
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

  // フォーカス行の表示（1行形式）
  const focusLine = (matches.length === 0 || lines.length === 0 || lines[currentIndex] === undefined)
    ? ''
    : formatLineText(lines[currentIndex], matches[currentIndex].line + 1);
  focusLineElem.innerHTML = resultOpen ? '' : focusLine;

  toggleIconElem.textContent = resultOpen ? '▼' : '▲';

  if (resultOpen) {
    // スクロール位置を状態から取得（既存の位置を保持）
    const currentScrollTop = resultList.scrollTop || state.resultScrollTop || 0;
    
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
      const isVisible = window.StateManager.fileVisibilityStates.get(visibilityKey) ?? true;
      
      const toggleIcon = document.createElement('span');
      toggleIcon.className = 'file-toggle-icon';
      toggleIcon.textContent = isVisible ? '▼' : '▶';
      toggleIcon.style.fontSize = '0.8em';
      
      const fileNameSpan = document.createElement('span');
      fileNameSpan.textContent = fileName;
      
      fileHeader.appendChild(toggleIcon);
      fileHeader.appendChild(fileNameSpan);
      
      // クリックイベントを追加
      fileHeader.onclick = () => window.StateManager.toggleFileVisibility(sectionId, fileName, fileHeader);
      
      fileBlock.appendChild(fileHeader);

      // 各マッチ行（1行表示）
      fileGroups[fileName].forEach(m => {
        const div = document.createElement('div');
        div.className = 'result-item' + (m.matchIndex === currentIndex ? ' active' : '');
        div.style.marginLeft = '1em';
        div.style.whiteSpace = 'nowrap';
        div.style.overflow = 'hidden';
        div.style.textOverflow = 'ellipsis';
        
        // 表示状態を反映
        const visibilityKey = `${sectionId}-${fileName}`;
        const isVisible = window.StateManager.fileVisibilityStates.get(visibilityKey) ?? true;
        div.style.display = isVisible ? 'block' : 'none';
        
        // 1行形式でテキストを表示
        div.innerHTML = formatLineText(lines[m.matchIndex], m.line + 1);
        div.onclick = () => jumpTo(m.matchIndex, sectionId);
        fileBlock.appendChild(div);
      });

      resultList.appendChild(fileBlock);
    });
    
    // スクロール位置を復元し、状態に保存（非同期で実行してDOM更新完了後に適用）
    setTimeout(() => {
      resultList.scrollTop = currentScrollTop;
      state.resultScrollTop = currentScrollTop; // 状態に保存
    }, 0);
  } else {
    resultList.style.display = 'none';
    resultList.innerHTML = '';
  }
}

/**
 * 1件だけ置換
 */
function replaceOne(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const replaceText = section.querySelector('[data-role="replaceText"]').value;
  vscode.postMessage({
    command: 'replaceOne',
    sectionId,
    replaceText
  });
}

/**
 * 全件置換
 */
function replaceAll(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const replaceText = section.querySelector('[data-role="replaceText"]').value;
  vscode.postMessage({
    command: 'replaceAll',
    sectionId,
    replaceText
  });
}

// エクスポート
window.SearchHandlers = {
  search,
  searchAfterReplace,
  searchWithFilterFlag,
  jumpTo,
  updateResultView,
  replaceOne,
  replaceAll
};
