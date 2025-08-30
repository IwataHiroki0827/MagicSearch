/**
 * MagicSearch メインモジュール
 * 分割されたモジュールを統合し、初期化を担当
 */

// VSCode APIを取得
const vscode = acquireVsCodeApi();

/**
 * 初期表示時の処理
 */
document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM Content Loaded - Initializing MagicSearch');
  
  // メッセージハンドラーを設定
  window.MessageHandlers.setupMessageHandlers();
  
  // まず状態復元を試みる
  const restored = window.StateManager.restoreState();
  
  if (!restored) {
    // 復元できなかった場合はデフォルト初期化
    // VSCodeのCtrl+Fハイライト色を取得
    let rawColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
    let defaultColor = window.EventHandlers.toColorInputValue(rawColor);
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
      window.EventHandlers.bindSectionEvents(section);
    });
  } else {
    // 復元成功時は最初のセクションにもイベントをバインド
    const firstSection = document.querySelector('.section-frame');
    if (firstSection) {
      window.EventHandlers.bindSectionEvents(firstSection);
    }
  }
  
  const addBtn = document.querySelector('.add-section-btn');
  if (addBtn) {
    addBtn.onclick = window.EventHandlers.addSection;
    console.log('Add section button initialized');
  } else {
    console.error('Add section button not found!');
  }
  
  console.log('Initialization complete');
});

// ★ 後方互換性のためのグローバル関数公開
// 既存のコードが動作するよう、主要な関数をグローバルに公開

// 検索関連
window.search = window.SearchHandlers.search;
window.searchWithFilterFlag = window.SearchHandlers.searchWithFilterFlag;
window.searchAfterReplace = window.SearchHandlers.searchAfterReplace;
window.jumpTo = window.SearchHandlers.jumpTo;
window.updateResultView = window.SearchHandlers.updateResultView;
window.replaceOne = window.SearchHandlers.replaceOne;
window.replaceAll = window.SearchHandlers.replaceAll;

// イベントハンドラー関連
window.toggleOption = window.EventHandlers.toggleOption;
window.toggleRangeMode = window.EventHandlers.toggleRangeMode;
window.toggleScopeMode = window.EventHandlers.toggleScopeMode;
window.onHighlightColorChange = window.EventHandlers.onHighlightColorChange;
window.onFilterPatternKeyDown = window.EventHandlers.onFilterPatternKeyDown;
window.toggleReplaceBox = window.EventHandlers.toggleReplaceBox;
window.onQueryKeyDown = window.EventHandlers.onQueryKeyDown;
window.onReplaceKeyDown = window.EventHandlers.onReplaceKeyDown;
window.addSection = window.EventHandlers.addSection;
window.removeSection = window.EventHandlers.removeSection;
window.toggleFileVisibility = window.StateManager.toggleFileVisibility;
window.toggleResultList = window.EventHandlers.toggleResultList;

// 状態管理関連
window.saveState = window.StateManager.saveState;
window.restoreState = window.StateManager.restoreState;

// ★ 最適化関数をグローバル公開
window.optimizedSearch = window.SearchCache.optimizedSearch;
window.performFullSearch = window.SearchCache.performFullSearch;

// ★ デバッグ用関数をグローバル公開
window.clearAllCache = window.SearchCache.clearAllCache;
window.debugCacheState = window.SearchCache.debugCacheState;

console.log('★ MagicSearch modules loaded successfully');
console.log('Available modules:', {
  SearchCache: !!window.SearchCache,
  StateManager: !!window.StateManager,
  SearchHandlers: !!window.SearchHandlers,
  EventHandlers: !!window.EventHandlers,
  MessageHandlers: !!window.MessageHandlers
});
