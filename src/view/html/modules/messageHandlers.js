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
      
      // ★ 検索結果をキャッシュに保存（ハッシュが提供されている場合）
      if (msg.searchHash) {
        window.SearchCache.updateSearchCache(msg.sectionId, msg.searchHash, msg.matches, msg.lines);
        console.log(`★ Cache stored for ${msg.matches.length} matches with hash: ${msg.searchHash.substring(0, 20)}...`);
      }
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
    // ★ フォーカス移動機能を無効化（スクロール位置問題の原因）
    /*
    if (msg.command === 'focusQuery') {
      const section = document.querySelector(`.section-frame[data-section-id="${msg.sectionId}"]`);
      if (section) {
        const input = section.querySelector('[data-role="query"]');
        if (input) input.focus();
      }
    }
    */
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

// エクスポート
window.MessageHandlers = {
  setupMessageHandlers
};
