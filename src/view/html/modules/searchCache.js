
const searchCache = new Map();

const CACHE_EXPIRY_TIME = 5 * 60 * 1000;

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

function isSearchCacheValid(cachedSearch) {
  const age = Date.now() - cachedSearch.timestamp;
  return age <= CACHE_EXPIRY_TIME;
}

function updateSearchCache(sectionId, searchHash, matches, lines) {
  searchCache.set(sectionId, {
    hash: searchHash,
    matches: matches,
    lines: lines,
    timestamp: Date.now()
  });
  
  console.log(`Search cache updated for section ${sectionId}, ${matches.length} matches`);
}

function invalidateSearchCache(sectionId) {
  searchCache.delete(sectionId);
  console.log(`Search cache invalidated for section ${sectionId}`);
}

function cleanupOldCache() {
  const now = Date.now();
  const maxAge = 30 * 60 * 1000;
  
  for (const [sectionId, cache] of searchCache.entries()) {
    if (now - cache.timestamp > maxAge) {
      searchCache.delete(sectionId);
      console.log(`Cleaned up old cache for section ${sectionId}`);
    }
  }
}

function optimizedSearch(direction, btn, getSectionIdFromElem, getSectionState, updateResultView, jumpTo, performFullSearch) {
  console.log('Optimized search function called - search only (no navigation)');
  const sectionId = getSectionIdFromElem(btn);
  const section = document.querySelector(`.section-frame[data-section-id="${sectionId}"]`);
  const state = getSectionState(sectionId);
  const text = section.querySelector('[data-role="query"]').value;
  const includePattern = section.querySelector('[data-role="includePattern"]').value;
  const excludePattern = section.querySelector('[data-role="excludePattern"]').value;
  
  if (!text || text.trim() === '') {
    window.search(direction, btn);
    return;
  }
  
  const currentHash = generateSearchHash(
    sectionId, text, state.options, state.rangeMode,
    state.rangeStart, state.rangeEnd, includePattern, excludePattern, state.tabsOnlyMode
  );
  
  console.log('Performing search (direction-based search removed)');
  performFullSearch(direction, btn, currentHash);
}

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
    searchHash: searchHash
  };
  
  console.log('Sending full search message:', message);
  vscode.postMessage(message);
}

function debugCacheState(sectionId) {
  const cache = searchCache.get(sectionId);
  if (cache) {
    console.log(`Cache for section ${sectionId}:`, {
      matches: cache.matches.length,
      hash: cache.hash.substring(0, 50) + '...',
      age: Math.floor((Date.now() - cache.timestamp) / 1000) + 's',
      valid: isSearchCacheValid(cache)
    });
  } else {
    console.log(`No cache found for section ${sectionId}`);
  }
}

function clearAllCache() {
  searchCache.clear();
  console.log('All search cache cleared');
}

setInterval(cleanupOldCache, 5 * 60 * 1000);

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
