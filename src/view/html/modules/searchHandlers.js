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
    return span;
  }
  
  // ファイル名と相対パスを分けて表示
  const container = document.createElement('span');
  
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
    rangeFileName: state.rangeFileName,
    includePattern: value('includePattern').trim(),
    excludePattern: value('excludePattern').trim(),
    tabsOnlyMode: state.tabsOnlyMode,
    ...extra
  };
}

/**
 * 検索の条件(語・オプション・対象)を 1 つの文字列にする。
 * 検索欄の Enter で、出ている結果が今の条件のものか(次の一致へ移ってよいか)を見分けるのに使う
 */
function searchKey(sectionId) {
  const m = buildSearchMessage(sectionId, undefined);
  return JSON.stringify([
    m.text, m.caseSensitive, m.word, m.regex, m.rangeMode, m.rangeStart, m.rangeEnd, m.rangeFileName,
    m.includePattern, m.excludePattern, m.tabsOnlyMode
  ]);
}

/**
 * 送った検索の条件を覚える。結果(showResults)が届くまでは lastSearchKey を空にしておき、
 * 検索の途中の Enter が前の語の結果の中で移動しないようにする
 */
function rememberSearchKey(sectionId) {
  const state = window.StateManager.getSectionState(sectionId);
  state.sentSearchKey = searchKey(sectionId);
  state.lastSearchKey = undefined;
}

/**
 * 検索実行(elem はセクションの中の要素)
 */
function search(direction, elem) {
  const sectionId = window.StateManager.getSectionIdFromElem(elem);
  rememberSearchKey(sectionId);
  vscode.postMessage(buildSearchMessage(sectionId, direction));
}

/**
 * 1 件置換の後、置換した位置の次の一致を「今の位置」にして検索し直す
 */
function searchAfterReplace(sectionId, replacedIndex, replacedPosition, replacedFileName, totalMatches) {
  rememberSearchKey(sectionId);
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
  const lineLabel = `<span class="line-number">${lineNumber}行目</span>`;
  if (!text || typeof text !== 'string' || !text.trim()) {
    return `<span class="line-text empty-line">(空行)</span>${lineLabel}`;
  }
  // 改行を空白にし、前後の空白を除く。表示しきれない分は CSS が … で省く
  const singleLine = text.replace(/\r?\n/g, ' ').trim();
  const maxLength = 300;
  const displayText = singleLine.length > maxLength ? singleLine.substring(0, maxLength) + '…' : singleLine;
  const escapedText = displayText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  return `<span class="line-text">${escapedText}</span>${lineLabel}`;
}

/**
 * 検索結果の件数・一覧の描画(一覧は作り直す)
 */
/** Enter / Space で押せるようにする(div を role="button" にしたとき) */
function onActivateKey(elem, handler) {
  elem.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handler();
    }
  });
}

function updateResultView(sectionId) {
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  if (!section) return; // 削除したセクションに遅れて届いた結果
  const state = window.StateManager.getSectionState(sectionId);
  const statusElem = section.querySelector('[data-role="resultStatus"]');
  const focusLineElem = section.querySelector('[data-role="focusLine"]');
  const toggleIconElem = section.querySelector('[data-role="toggleIcon"]');
  const headerElem = section.querySelector('[data-role="resultHeader"]');
  const resultList = section.querySelector('[data-role="resultList"]');
  const matches = state.matches;
  const currentIndex = state.currentIndex;
  const lines = state.lines;
  const resultOpen = state.resultOpen;

  setStatusText(statusElem, state);

  // 一覧を閉じているときは、見出しに今の行を出す
  const focusLine = (matches.length === 0 || lines.length === 0 || lines[currentIndex] === undefined)
    ? ''
    : formatLineText(lines[currentIndex], matches[currentIndex].line + 1);
  focusLineElem.innerHTML = resultOpen ? '' : focusLine;

  toggleIconElem.textContent = resultOpen ? '▼' : '▲';
  if (headerElem) headerElem.setAttribute('aria-expanded', resultOpen ? 'true' : 'false');

  if (!resultOpen) {
    resultList.style.display = 'none';
    resultList.innerHTML = '';
    state.resultItems = null;
    state.activeItem = null;
    return;
  }

  // スクロール位置を状態から取得（既存の位置を保持）
  const currentScrollTop = resultList.scrollTop || state.resultScrollTop || 0;
  resultList.style.display = 'block';
  resultList.innerHTML = '';
  // 一致の番号 → 一覧の要素。「今の位置」の付け替え(updateCurrentIndexView)で探さずに引く
  state.resultItems = new Array(matches.length);
  state.activeItem = null;

  // ファイルごとにグループ化
  const fileGroups = {};
  matches.forEach((m, i) => {
    if (!fileGroups[m.fileName]) fileGroups[m.fileName] = [];
    fileGroups[m.fileName].push({ ...m, matchIndex: i });
  });

  Object.keys(fileGroups).forEach(fileName => {
    const fileBlock = document.createElement('div');
    fileBlock.className = 'result-file-block';

    const isVisible = window.StateManager.fileVisibilityStates.get(`${sectionId}-${fileName}`) ?? true;

    // ファイル名の見出し(クリック・Enter で、そのファイルの一致を畳む/開く)
    const fileHeader = document.createElement('div');
    fileHeader.className = 'file-header';
    fileHeader.setAttribute('role', 'button');
    fileHeader.tabIndex = 0;
    fileHeader.setAttribute('aria-expanded', isVisible ? 'true' : 'false');
    fileHeader.title = fileName; // フルパスをツールチップで表示

    const toggleIcon = document.createElement('span');
    toggleIcon.className = 'file-toggle-icon';
    toggleIcon.setAttribute('aria-hidden', 'true');
    toggleIcon.textContent = isVisible ? '▼' : '▶';

    const fileNameContainer = document.createElement('span');
    fileNameContainer.className = 'file-path-container';
    fileNameContainer.appendChild(createFilePathElement(fileName));

    fileHeader.appendChild(toggleIcon);
    fileHeader.appendChild(fileNameContainer);
    const toggleFile = () => window.StateManager.toggleFileVisibility(sectionId, fileName, fileHeader);
    fileHeader.onclick = toggleFile;
    onActivateKey(fileHeader, toggleFile);
    fileBlock.appendChild(fileHeader);

    // 一致した行(クリック・Enter でその位置へ移る)
    fileGroups[fileName].forEach(m => {
      const div = document.createElement('div');
      div.className = 'result-item' + (m.matchIndex === currentIndex ? ' active' : '');
      div.dataset.index = String(m.matchIndex);
      div.setAttribute('role', 'button');
      div.tabIndex = 0;
      if (!isVisible) div.style.display = 'none';
      div.innerHTML = formatLineText(lines[m.matchIndex], m.line + 1);
      const jump = () => {
        state.currentIndex = m.matchIndex;
        updateCurrentIndexView(sectionId);
        jumpTo(m.matchIndex, sectionId);
      };
      div.onclick = jump;
      onActivateKey(div, jump);
      fileBlock.appendChild(div);
      state.resultItems[m.matchIndex] = div;
      if (m.matchIndex === currentIndex) state.activeItem = div;
    });

    resultList.appendChild(fileBlock);
  });

  // スクロール位置を復元し、状態に保存（非同期で実行してDOM更新完了後に適用）
  setTimeout(() => {
    resultList.scrollTop = currentScrollTop;
    state.resultScrollTop = currentScrollTop;
  }, 0);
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

  setStatusText(section.querySelector('[data-role="resultStatus"]'), state);
  const focusLineElem = section.querySelector('[data-role="focusLine"]');
  focusLineElem.innerHTML = resultOpen || lines[currentIndex] === undefined
    ? ''
    : formatLineText(lines[currentIndex], matches[currentIndex].line + 1);

  if (!resultOpen) return;
  // 一覧を作ったときの要素の表を使う(セレクタで探すと、件数に比例して ↑↓ が遅くなる。2 万件で 0.3 秒)
  const items = state.resultItems;
  const next = items && items[currentIndex];
  if (!next || !next.isConnected) {
    // 一覧がまだ無い・古いときは作り直す
    updateResultView(sectionId);
    return;
  }
  if (state.activeItem && state.activeItem !== next) {
    state.activeItem.classList.remove('active');
  }
  next.classList.add('active');
  state.activeItem = next;
}

/**
 * 件数の表示。上限で切ったときは「(上限)」を付け、理由をツールチップに出す
 */
function setStatusText(statusElem, state) {
  const { matches, currentIndex } = state;
  if (matches.length === 0) {
    statusElem.textContent = '0件/0件';
    statusElem.removeAttribute('title');
    return;
  }
  statusElem.textContent = `${currentIndex + 1}件目/${matches.length}件${state.truncated ? '(上限)' : ''}`;
  if (state.truncated) {
    statusElem.title = `一致が多すぎるため、${state.limit || matches.length} 件で検索を止めました。include / exclude で対象を絞ってください`;
  } else {
    statusElem.removeAttribute('title');
  }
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
  searchKey,
  search,
  searchAfterReplace,
  jumpTo,
  updateResultView,
  updateCurrentIndexView,
  replaceOne,
  replaceAll,
  createFilePathElement
};
