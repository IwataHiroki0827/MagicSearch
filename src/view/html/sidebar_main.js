
const vscode = acquireVsCodeApi();

document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM Content Loaded - Initializing MagicSearch');

  window.MessageHandlers.setupMessageHandlers();
  
  const restored = window.StateManager.restoreState();
  
  if (!restored) {
    let rawColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--vscode-editor-findMatchHighlightBackground');
    let defaultColor = window.EventHandlers.toColorInputValue(rawColor);
    console.log('Default color:', defaultColor);

    document.querySelectorAll('.section-frame').forEach(section => {
      section.querySelectorAll('input[type="color"]').forEach(input => {
        input.value = defaultColor;
      });
      section.querySelectorAll('[data-role="scopeBtn"]').forEach(btn => {
        btn.textContent = '📄';
        btn.title = 'Search target: Tab files only (click to switch to entire project)';
        btn.style.background = 'var(--vscode-button-background, #007acc22)';
        btn.style.color = 'var(--vscode-button-foreground, #fff)';
      });
      window.EventHandlers.bindSectionEvents(section);
    });
  } else {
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
  
  // セクションの復元とイベントの登録が終わってから、拡張に準備完了を知らせる
  // (先に知らせると、預かっていた右クリック検索が復元の途中に届く)
  vscode.postMessage({ command: 'webviewReady' });

  console.log('Initialization complete');
});


window.search = window.SearchHandlers.search;
window.searchWithFilterFlag = window.SearchHandlers.searchWithFilterFlag;
window.searchAfterReplace = window.SearchHandlers.searchAfterReplace;
window.jumpTo = window.SearchHandlers.jumpTo;
window.updateResultView = window.SearchHandlers.updateResultView;
window.replaceOne = window.SearchHandlers.replaceOne;
window.replaceAll = window.SearchHandlers.replaceAll;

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

window.saveState = window.StateManager.saveState;
window.restoreState = window.StateManager.restoreState;

window.optimizedSearch = window.SearchCache.optimizedSearch;
window.performFullSearch = window.SearchCache.performFullSearch;

window.clearAllCache = window.SearchCache.clearAllCache;
window.debugCacheState = window.SearchCache.debugCacheState;

console.log('MagicSearch modules loaded successfully');
console.log('Available modules:', {
  SearchCache: !!window.SearchCache,
  StateManager: !!window.StateManager,
  SearchHandlers: !!window.SearchHandlers,
  EventHandlers: !!window.EventHandlers,
  MessageHandlers: !!window.MessageHandlers
});
