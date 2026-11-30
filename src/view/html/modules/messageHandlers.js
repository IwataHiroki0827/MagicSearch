/**
 * メッセージハンドラーモジュール
 * VSCode拡張機能との通信、メッセージ受信処理を担当
 */

/**
 * メッセージイベントリスナーの設定
 */
function setupMessageHandlers() {
  // エディタから範囲情報や検索結果を受け取る
  window.addEventListener('message', event => {
    const msg = event.data;

    // 選択テキストで新しいセクションを追加する処理
    if (msg.command === 'addSectionWithSearch') {
      addSectionWithSelectedText(msg.selectedText, msg.color);
      return;
    }

    if (!msg.sectionId) return;
    const state = window.StateManager.getSectionState(msg.sectionId);

    // 編集で範囲がずれた。覚えるだけで、検索はしない(拡張側がリアルタイム検索で更新する)
    if (msg.command === 'rangeChanged') {
      if (state && state.rangeMode) {
        state.rangeStart = msg.rangeStart;
        state.rangeEnd = msg.rangeEnd;
        state.rangeFileName = msg.rangeFileName || null;
        window.StateManager.saveState();
      }
      return;
    }

    if (msg.command === 'setSelectionRange') {
      state.rangeStart = msg.rangeStart;
      state.rangeEnd = msg.rangeEnd;
      state.rangeFileName = msg.rangeFileName || null;
      window.StateManager.saveState();
      // ☰ をオンにしたときの検索は、範囲が届いてからする(先に検索すると文書全体を検索してしまう)
      const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      const query = section && section.querySelector('[data-role="query"]');
      if (query && query.value.trim()) {
        window.SearchHandlers.search(undefined, query);
      }
    }

    if (msg.command === 'showResults') {
      state.matches = msg.matches;
      state.currentIndex = msg.currentIndex;
      state.lines = msg.lines;
      state.truncated = !!msg.truncated;
      state.limit = msg.limit;
      // 結果が届いた検索の条件。検索欄の Enter は、これと同じ条件なら次の一致へ移る
      state.lastSearchKey = state.sentSearchKey;
      window.SearchHandlers.updateResultView(msg.sectionId);

      // 検索できなかった理由(壊れた正規表現など)を件数の欄に出す
      if (msg.error) {
        const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
        const statusElem = section && section.querySelector('[data-role="resultStatus"]');
        if (statusElem) {
          statusElem.textContent = `⚠ ${msg.error}`;
          statusElem.title = msg.error;
        }
      }
    }

    // ↑↓・結果のクリックで「今の位置」だけが変わった
    if (msg.command === 'setCurrentIndex') {
      state.currentIndex = msg.currentIndex;
      window.SearchHandlers.updateCurrentIndexView(msg.sectionId);
    }

    // リアルタイム更新：差分のみ更新
    if (msg.command === 'updateResults') {
      state.truncated = !!msg.truncated;
      state.limit = msg.limit;
      handleIncrementalUpdate(msg.sectionId, msg.matches, msg.totalMatches, msg.currentIndex, msg.lines);
    }

    if (msg.command === 'search') {
      const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (section) {
        window.SearchHandlers.search(undefined, section.querySelector('[data-role="query"]'));
      }
    }
    if (msg.command === 'replaceOneComplete') {
      window.SearchHandlers.searchAfterReplace(
        msg.sectionId,
        msg.replacedIndex,
        msg.replacedPosition,
        msg.replacedFileName,
        msg.totalMatches
      );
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
}

/**
 * リアルタイム検索による差分更新を処理
 * メモリ効率を重視し、既存のDOMを再利用
 */
function handleIncrementalUpdate(sectionId, matches, totalMatches, currentIndex, lines) {
  const state = window.StateManager.getSectionState(sectionId);
  if (!state) {
    console.warn(`State not found for section: ${sectionId}`);
    return;
  }

  // 件数が同じでも位置(行番号)や行の文字列が変わるので、毎回差し替える
  state.matches = matches || [];
  state.lines = lines || [];
  state.currentIndex = currentIndex || 0;

  // 結果表示を更新
  window.SearchHandlers.updateResultView(sectionId);
}

/**
 * 使っていないセクション(検索語・置換・include/exclude が空で、結果が無く、オプションが既定のまま)。
 * 右クリック検索は、これがあれば新しいセクションを足さずにここを使う(空のセクションが上に残らないように)
 */
function findUnusedSection() {
  return [...document.querySelectorAll('.section-frame')].find(section => {
    const state = window.StateManager.getSectionState(section.dataset.sectionId);
    const value = role => {
      const input = section.querySelector(`[data-role="${role}"]`);
      return input ? input.value.trim() : '';
    };
    const optionsOff = !state.options.case && !state.options.word && !state.options.regex;
    return !value('query') && !value('replaceText') && !value('includePattern') && !value('excludePattern') &&
      (!state.matches || state.matches.length === 0) && optionsOff && !state.rangeMode && state.tabsOnlyMode;
  });
}

/**
 * 選択テキストで検索する。使っていないセクションがあればそこを使い、無ければセクションを足す
 */
function addSectionWithSelectedText(selectedText, color) {
  let newSection = findUnusedSection();
  if (!newSection) {
    window.EventHandlers.addSection();
    const sections = document.querySelectorAll('.section-frame');
    newSection = sections[sections.length - 1];
  }
  const sectionId = newSection.dataset.sectionId;

  // 検索テキストと色を設定
  const queryInput = newSection.querySelector('[data-role="query"]');
  const colorInput = newSection.querySelector('[data-role="highlightColor"]');

  if (queryInput) {
    queryInput.value = selectedText;
  }

  if (colorInput) {
    colorInput.value = color;
  }

  // 状態を取得してタブ表示ファイルのみモードに設定
  const state = window.StateManager.getSectionState(sectionId);
  state.tabsOnlyMode = true; // アクティブファイルのみモード

  window.StateManager.setScopeButton(newSection.querySelector('[data-role="scopeBtn"]'), true);

  // 状態を保存
  window.StateManager.saveState();

  // 検索を実行
  setTimeout(() => {
    if (window.SearchHandlers && window.SearchHandlers.search) {
      window.SearchHandlers.search(undefined, queryInput);
    }
  }, 100); // DOM更新完了後に実行

  // 新しいセクションの検索ボックスにフォーカス
  setTimeout(() => {
    if (queryInput) {
      queryInput.focus();
      // カーソルを末尾に移動
      queryInput.setSelectionRange(selectedText.length, selectedText.length);
    }
  }, 200);
}

// エクスポート
window.MessageHandlers = {
  setupMessageHandlers,
  addSectionWithSelectedText,
  handleIncrementalUpdate
};
