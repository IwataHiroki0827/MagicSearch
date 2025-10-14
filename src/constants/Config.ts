/**
 * MagicSearch configuration constants
 * 設定値の一元管理
 */

export const CONFIG = {
  // 検索パフォーマンス設定
  PERFORMANCE: {
    MAX_FILES: 5000,
    BATCH_SIZE: 20,
    VIRTUAL_SCROLL_THRESHOLD: 200,
    DEBOUNCE_DELAY: 300,
    MAX_VISIBLE_RESULTS: 1000,
    MAX_FILE_SIZE_MB: 10,
  },

  // UI設定
  UI: {
    AUTO_FOCUS_DELAY: 100,
    SCROLL_SAVE_DELAY: 100,
    INDEX_UPDATE_SUPPRESS_TIME: 100,
    DOCUMENT_CHANGE_DEBOUNCE: 300,
  },

  // 検索設定
  SEARCH: {
    DEFAULT_EXCLUDE_PATTERN: '**/{node_modules,*.vsix,*.zip,*.exe,*.dll,*.png,*.jpg,*.jpeg,*.gif,*.bmp,*.ico,*.tiff,*.svg,*.pdf,build,dist,out,coverage,.git,.vscode,temp,tmp}/**',
    BINARY_EXTENSIONS: [
      '.vsix', '.zip', '.exe', '.dll', '.png', '.jpg', '.jpeg', 
      '.gif', '.bmp', '.ico', '.tiff', '.svg', '.pdf', '.bin', 
      '.dat', '.so', '.dylib'
    ] as readonly string[],
  },

  // VSCode連携設定
  VSCODE: {
    WEBVIEW_VIEW_ID: 'MagicSearchView',
    SEARCH_PROGRESS_LOCATION: 'Notification' as const,
  },

  // キャッシュ設定
  CACHE: {
    EXPIRY_TIME_MS: 5 * 60 * 1000, // 5分
    CLEANUP_INTERVAL_MS: 5 * 60 * 1000, // 5分
    MAX_AGE_MS: 30 * 60 * 1000, // 30分
  }
} as const;

export type ConfigType = typeof CONFIG;
