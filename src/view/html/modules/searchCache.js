/**
 * 検索キャッシュ管理モジュール
 * 検索結果のキャッシュ、ハッシュ生成、最適化処理を担当
 */

// 検索結果キャッシュ
const searchCache = new Map();

// キャッシュ有効期限（5分）
const CACHE_EXPIRY_TIME = 5 * 60 * 1000;

/**
 * 検索パラメータのハッシュを生成する関数
 */
function generateSearchHash(sectionId, text, options, rangeMode, rangeStart, rangeEnd, includePattern, excludePattern, tabsOnlyMode) {
  const params = {
    sectionId,
    text: text.trim(),
    caseSensitive: options.case,
    word: options.word,
    regex: options.regex,
    rangeMode,
    rangeStart,
    rangeEnd,
    includePattern: includePattern.trim(),
    excludePattern: excludePattern.trim(),
    tabsOnlyMode
  };
  return JSON.stringify(params);
}

/**
 * キャッシュの有効性をチェックする関数
 */
function isSearchCacheValid(cachedSearch) {
  const age = Date.now() - cachedSearch.timestamp;
  return age <= CACHE_EXPIRY_TIME;
}

/**
 * 検索結果受信時にキャッシュを更新
 */
function updateSearchCache(sectionId, searchHash, matches, lines) {
  searchCache.set(sectionId, {
    hash: searchHash,
    matches: matches,
    lines: lines,
    timestamp: Date.now()
  });
  
  console.log(`★ Search cache updated for section ${sectionId}, ${matches.length} matches`);
}

/**
 * キャッシュを無効化する関数（オプション変更時など）
 */
function invalidateSearchCache(sectionId) {
  searchCache.delete(sectionId);
  console.log(`★ Search cache invalidated for section ${sectionId}`);
}

/**
 * メモリ使用量の最適化（古いキャッシュの定期削除）
 */
function cleanupOldCache() {
  const now = Date.now();
  const maxAge = 30 * 60 * 1000; // 30分
  
  for (const [sectionId, cache] of searchCache.entries()) {
    if (now - cache.timestamp > maxAge) {
      searchCache.delete(sectionId);
      console.log(`Cleaned up old cache for section ${sectionId}`);
    }
  }
}

/**
 * 最適化された検索関数
 */
function optimizedSearch(direction, btn, getSectionIdFromElem, getSectionState, updateResultView, jumpTo, performFullSearch) {
  console.log('Optimized search function called with direction:', direction);
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const text = section.querySelector('[data-role="query"]').value;
  const color = section.querySelector('[data-role="highlightColor"]').value;
  const includePattern = section.querySelector('[data-role="includePattern"]').value;
  const excludePattern = section.querySelector('[data-role="excludePattern"]').value;
  
  // 検索テキストが空の場合は通常通り処理
  if (!text || text.trim() === '') {
    // 通常の検索関数を呼び出し（メインモジュールから）
    window.search(direction, btn);
    return;
  }
  
  // 現在の検索パラメータのハッシュを生成
  const currentHash = generateSearchHash(
    sectionId, text, state.options, state.rangeMode,
    state.rangeStart, state.rangeEnd, includePattern, excludePattern, state.tabsOnlyMode
  );
  
  // キャッシュされた情報を取得
  const cachedSearch = searchCache.get(sectionId);
  
  // キャッシュが存在し、パラメータが変わっていない場合
  if (cachedSearch && 
      cachedSearch.hash === currentHash && 
      cachedSearch.matches.length > 0 &&
      isSearchCacheValid(cachedSearch)) {
    
    console.log('★ Using cached search results, moving index only');
    
    // インデックスのみ移動
    const matches = cachedSearch.matches;
    let newIndex = state.currentIndex;
    
    if (direction === 'down') {
      newIndex = (state.currentIndex + 1) % matches.length;
    } else if (direction === 'up') {
      newIndex = (state.currentIndex - 1 + matches.length) % matches.length;
    }
    
    // 状態を更新
    state.currentIndex = newIndex;
    state.matches = matches;
    state.lines = cachedSearch.lines;
    
    // 結果表示を更新（検索処理なし）
    updateResultView(sectionId);
    
    // 既存のjumpTo関数を使用して確実にジャンプと強調表示を実行
    jumpTo(newIndex, sectionId);
    
    // フォーカスを検索ボックスに戻す（少し遅らせる）
    setTimeout(() => {
      const queryInput = section.querySelector('[data-role="query"]');
      if (queryInput) queryInput.focus();
    }, 100);
    
  } else {
    if (cachedSearch && !isSearchCacheValid(cachedSearch)) {
      console.log('★ Cache expired, performing full search');
    } else {
      console.log('Cache miss or parameters changed, performing full search');
    }
    
    // キャッシュが無効な場合は通常の検索を実行
    performFullSearch(direction, btn, currentHash);
  }
}

/**
 * 完全な検索を実行し、結果をキャッシュする
 */
function performFullSearch(direction, btn, searchHash, getSectionIdFromElem, getSectionState) {
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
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
    isFilterChange: false,
    tabsOnlyMode: state.tabsOnlyMode,
    // キャッシュ用のハッシュも送信
    searchHash: searchHash
  };
  
  console.log('Sending full search message:', message);
  vscode.postMessage(message);
}

/**
 * デバッグ用：キャッシュの状態を確認する関数
 */
function debugCacheState(sectionId) {
  const cache = searchCache.get(sectionId);
  if (cache) {
    console.log(`★ Cache for section ${sectionId}:`, {
      matches: cache.matches.length,
      hash: cache.hash.substring(0, 50) + '...',
      age: Math.floor((Date.now() - cache.timestamp) / 1000) + 's',
      valid: isSearchCacheValid(cache)
    });
  } else {
    console.log(`★ No cache found for section ${sectionId}`);
  }
}

/**
 * 手動でキャッシュをクリアする機能（デバッグ用）
 */
function clearAllCache() {
  searchCache.clear();
  console.log('★ All search cache cleared');
}

// 定期的なクリーンアップを設定
setInterval(cleanupOldCache, 5 * 60 * 1000); // 5分おきに実行

// エクスポート
window.SearchCache = {
  generateSearchHash,
  isSearchCacheValid,
  updateSearchCache,
  invalidateSearchCache,
  cleanupOldCache,
  optimizedSearch,
  performFullSearch,
  debugCacheState,
  clearAllCache
};
