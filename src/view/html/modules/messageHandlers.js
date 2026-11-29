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

    if (msg.command === 'setSelectionRange') {
      state.rangeStart = msg.rangeStart;
      state.rangeEnd = msg.rangeEnd;
      // ★ 範囲が変更されたのでキャッシュを無効化
      window.SearchCache.invalidateSearchCache(msg.sectionId);
    }

    if (msg.command === 'showResults') {
      state.matches = msg.matches;
      state.currentIndex = msg.currentIndex;
      state.lines = msg.lines;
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

      // ★ 検索結果をキャッシュに保存（ハッシュが提供されている場合）
      if (msg.searchHash) {
        window.SearchCache.updateSearchCache(msg.sectionId, msg.searchHash, msg.matches, msg.lines);
        console.log(`★ Cache stored for ${msg.matches.length} matches with hash: ${msg.searchHash.substring(0, 20)}...`);
      }
    }

    // ↑↓・結果のクリックで「今の位置」だけが変わった
    if (msg.command === 'setCurrentIndex') {
      state.currentIndex = msg.currentIndex;
      window.SearchHandlers.updateCurrentIndexView(msg.sectionId);
    }

    // リアルタイム更新：差分のみ更新
    if (msg.command === 'updateResults') {
      handleIncrementalUpdate(msg.sectionId, msg.matches, msg.totalMatches, msg.currentIndex, msg.lines);
    }

    if (msg.command === 'search') {
      const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (section) {
        window.SearchHandlers.search(undefined, section.querySelector('[data-role="query"]'));
      }
    }
    if (msg.command === 'replaceOneComplete') {
      // 置換後はキャッシュを無効化
      window.SearchCache.invalidateSearchCache(msg.sectionId);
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

  // キャッシュを無効化（変更があったため）
  window.SearchCache.invalidateSearchCache(sectionId);

  // 結果表示を更新
  window.SearchHandlers.updateResultView(sectionId);
}

/**
 * 選択テキストで新しいセクションを追加し、検索を実行する
 */
function addSectionWithSelectedText(selectedText, color) {
  console.log(`Adding new section with selected text: "${selectedText}" and color: ${color}`);

  // 新しいセクションを追加
  window.EventHandlers.addSection();

  // 最後に追加されたセクションを取得
  const sections = document.querySelectorAll('.section-frame');
  const newSection = sections[sections.length - 1];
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

  // スコープボタンの表示を更新
  const scopeBtn = newSection.querySelector('[data-role="scopeBtn"]');
  if (scopeBtn) {
    scopeBtn.textContent = '📄';
    scopeBtn.title = '検索対象: タブ表示ファイルのみ (クリックでプロジェクト全体に切り替え)';
    scopeBtn.style.background = 'var(--vscode-button-background, #007acc22)';
    scopeBtn.style.color = 'var(--vscode-button-foreground, #fff)';
  }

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
