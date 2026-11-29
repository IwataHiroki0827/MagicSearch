/**
 * 検索ハンドラーモジュール
 * 検索実行、置換、結果表示の更新を担当
 */

/**
 * ファイルパスを構造化されたHTMLで表示
 */
function createFilePathElement(fullPath) {
  if (!fullPath) return document.createTextNode('');
  
  const normalizedPath = fullPath.replace(/\\/g, '/');
  const fileName = normalizedPath.split('/').pop() || '';
  
  // プロジェクトルートからの相対パスを取得
  let relativePath = normalizedPath;
  
  const patterns = [
    /.*[\/\\]([^\/\\]+[\/\\]src[\/\\].*)/,
    /.*[\/\\]([^\/\\]+[\/\\](?:lib|app|components|modules|pages|views)[\/\\].*)/,
    /.*[\/\\]([^\/\\]+[\/\\][^\/\\]+\.(?:ts|js|tsx|jsx|vue|html|css|scss|json)$)/,
    /.*[\/\\]([^\/\\]+[\/\\].*)/
  ];
  
  for (const pattern of patterns) {
    const match = normalizedPath.match(pattern);
    if (match && match[1]) {
      relativePath = match[1];
      break;
    }
  }
  
  if (!relativePath.endsWith(fileName)) {
    relativePath = relativePath + '/' + fileName;
  }
  
  // 同じ場合はファイル名のみ
  if (fileName === relativePath) {
    const span = document.createElement('span');
    span.className = 'file-name';
    span.textContent = fileName;
    span.style.cssText = `
      display: inline;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `;
    return span;
  }
  
  // ファイル名と相対パスを分けて表示
  const container = document.createElement('span');
  container.style.cssText = `
    display: inline;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `;
  
  const fileNameSpan = document.createElement('span');
  fileNameSpan.className = 'file-name';
  fileNameSpan.textContent = fileName;
  
  const pathSpan = document.createElement('span');
  pathSpan.className = 'file-path';
  pathSpan.textContent = ` (${relativePath})`;
  
  container.appendChild(fileNameSpan);
  container.appendChild(pathSpan);
  
  return container;
}

/**
 * セクションの入力欄とオプションから、拡張へ送る検索メッセージを作る(検索メッセージはここだけで作る)
 */
function buildSearchMessage(sectionId, direction, extra = {}) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
  const value = (role) => section.querySelector(`[data-role="${role}"]`).value;
  return {
    command: 'search',
    sectionId,
    text: value('query'),
    direction,
    color: value('highlightColor'),
    caseSensitive: state.options.case,
    word: state.options.word,
    regex: state.options.regex,
    rangeMode: state.rangeMode,
    rangeStart: state.rangeStart,
    rangeEnd: state.rangeEnd,
    includePattern: value('includePattern').trim(),
    excludePattern: value('excludePattern').trim(),
    tabsOnlyMode: state.tabsOnlyMode,
    ...extra
  };
}

/**
 * 検索実行(elem はセクションの中の要素)
 */
function search(direction, elem) {
  const sectionId = window.StateManager.getSectionIdFromElem(elem);
  vscode.postMessage(buildSearchMessage(sectionId, direction));
}

/**
 * 1 件置換の後、置換した位置の次の一致を「今の位置」にして検索し直す
 */
function searchAfterReplace(sectionId, replacedIndex, replacedPosition, replacedFileName, totalMatches) {
  vscode.postMessage(buildSearchMessage(sectionId, undefined, {
    afterReplace: true,
    replacedIndex,
    replacedPosition,
    replacedFileName,
    originalTotalMatches: totalMatches
  }));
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
        gap: 2px;
        justify-content: flex-start;
      `;
      
      // 表示状態を取得
      const visibilityKey = `${sectionId}-${fileName}`;
      const isVisible = window.StateManager.fileVisibilityStates.get(visibilityKey) ?? true;
      
      const toggleIcon = document.createElement('span');
      toggleIcon.className = 'file-toggle-icon';
      toggleIcon.textContent = isVisible ? '▼' : '▶';
      toggleIcon.style.cssText = `
        font-size: 0.8em;
        min-width: 12px;
        text-align: center;
        flex-shrink: 0;
      `;
      
      const fileNameContainer = document.createElement('div');
      fileNameContainer.style.cssText = `
        display: flex;
        align-items: center;
        flex: 1;
        min-width: 0;
        overflow: hidden;
      `;
      
      const pathElement = createFilePathElement(fileName);
      fileNameContainer.appendChild(pathElement);
      fileNameContainer.title = fileName; // フルパスをツールチップで表示
      
      fileHeader.appendChild(toggleIcon);
      fileHeader.appendChild(fileNameContainer);
      
      // クリックイベントを追加
      fileHeader.onclick = () => window.StateManager.toggleFileVisibility(sectionId, fileName, fileHeader);
      
      fileBlock.appendChild(fileHeader);

      // 各マッチ行（1行表示）
      fileGroups[fileName].forEach(m => {
        const div = document.createElement('div');
        div.className = 'result-item' + (m.matchIndex === currentIndex ? ' active' : '');
        div.dataset.index = String(m.matchIndex);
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
 * 「今の位置」だけが変わったときの軽い更新(↑↓・結果のクリック)。
 * 結果一覧を作り直さず、件数の表示と、今の行の印だけを付け替える
 */
function updateCurrentIndexView(sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = window.StateManager.getSectionState(sectionId);
  if (!section || !state) return;
  const { matches, currentIndex, lines, resultOpen } = state;
  if (matches.length === 0) return;

  section.querySelector('[data-role="resultStatus"]').textContent = `${currentIndex + 1}件目/${matches.length}件`;
  const focusLineElem = section.querySelector('[data-role="focusLine"]');
  focusLineElem.innerHTML = resultOpen || lines[currentIndex] === undefined
    ? ''
    : formatLineText(lines[currentIndex], matches[currentIndex].line + 1);

  if (!resultOpen) return;
  const list = section.querySelector('[data-role="resultList"]');
  const next = list.querySelector(`.result-item[data-index="${currentIndex}"]`);
  if (!next) {
    // 一覧がまだ無い・古いときは作り直す
    updateResultView(sectionId);
    return;
  }
  list.querySelectorAll('.result-item.active').forEach(el => el.classList.remove('active'));
  next.classList.add('active');
}

/**
 * 1件だけ置換
 */
function replaceOne(btn) {
  const sectionId = window.StateManager.getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const replaceText = section.querySelector('[data-role="replaceText"]').value;
  const state = window.StateManager.getSectionState(sectionId);
  vscode.postMessage({
    command: 'replaceOne',
    sectionId,
    replaceText,
    index: state.currentIndex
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
  buildSearchMessage,
  search,
  searchAfterReplace,
  jumpTo,
  updateResultView,
  updateCurrentIndexView,
  replaceOne,
  replaceAll,
  createFilePathElement
};
