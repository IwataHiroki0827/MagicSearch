/**
 * MagicSearch configuration constants
 * 設定値の一元管理
 */

const DEFAULT_EXCLUDED_DIRS: readonly string[] = [
  'node_modules', 'build', 'dist', 'out', 'coverage', '.git', '.vscode', 'temp', 'tmp'
];

export const CONFIG = {
  // 検索パフォーマンス設定
  PERFORMANCE: {
    MAX_FILES: 5000,
    BATCH_SIZE: 20,
    DEBOUNCE_DELAY: 300,
    /**
     * 1 つのセクションで持つ一致の上限(VS Code の検索の search.maxResults の既定と同じ)。
     * 上限が無いと、40 万件で画面へ 84MB を送り、結果一覧に 120 万の要素を作ってサイドバーが固まった
     */
    MAX_RESULTS: 20000,
    MAX_FILE_SIZE_MB: 10,
    /**
     * 文字コードを VS Code に判定させる(TextDocument として開く)ファイルの、1 回の検索での上限。
     * files.autoGuessEncoding が有効なときの UTF-8 でないファイルなど。超えた分は検索せずに知らせる
     */
    MAX_OPENED_NON_UTF8_FILES: 200,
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
    /**
     * プロジェクト全体の検索で外すフォルダ。名前は大文字小文字を区別しない(`Build`・`TEMP` も外す)。
     * findFiles の除外とリアルタイム検索の対象の判定(FileUtils.isProjectSearchTarget)の両方がこれを使う
     */
    DEFAULT_EXCLUDED_DIRS: DEFAULT_EXCLUDED_DIRS,
    DEFAULT_EXCLUDE_PATTERN: `**/{${DEFAULT_EXCLUDED_DIRS.join(',')}}/**`,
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
