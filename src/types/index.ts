import * as vscode from 'vscode';

/**
 * MagicSearch関連の型定義
 */

/**
 * セクション状態の型定義
 */
export interface SectionState {
  sectionId: string;
  matchPositions: SearchMatch[];
  currentIndex: number;
  currentDecoration?: vscode.TextEditorDecorationType;
  highlightDecoration?: vscode.TextEditorDecorationType;
  color?: string;
  isSearching?: boolean;
  partialResult?: PartialSearchResult;
  searchParams?: {
    query: string;
    caseSensitive?: boolean;
    word?: boolean;
    regex?: boolean;
  };
}

/**
 * 検索結果の型定義
 */
export interface SearchMatch {
  fileName: string;
  range: vscode.Range;
}

/**
 * 部分的検索結果の型定義
 */
export interface PartialSearchResult {
  matches: SearchMatch[];
  processedFiles: number;
  totalFiles: number;
  isComplete: boolean;
  cancelToken?: vscode.CancellationToken;
}

/**
 * 検索パラメータの型定義
 */
export interface SearchOptions {
  sectionId: string;
  query: string;
  direction?: 'up' | 'down';
  color?: string;
  caseSensitive?: boolean;
  word?: boolean;
  regex?: boolean;
  text?: string;
  baseOffset?: number;
  rangeMode?: boolean;
  afterReplace?: boolean;
  replacedIndex?: number;
  replacedPosition?: { line: number; character: number };
  replacedFileName?: string;
  originalTotalMatches?: number;
  includePattern?: string;
  excludePattern?: string;
  tabsOnlyMode?: boolean;
}

/**
 * プログレスコールバックの型定義
 */
export type ProgressCallback = (processed: number, total: number) => void;

/**
 * キャンセレーションチェック関数の型定義
 */
export type CancellationCheck = () => void;

/**
 * Webviewメッセージの基本型
 */
export interface WebviewMessage {
  command: string;
  sectionId?: string;
  [key: string]: any;
}

/**
 * 検索実行メッセージの型定義
 */
export interface SearchMessage extends WebviewMessage {
  command: 'search';
  sectionId: string;
  text: string;
  direction?: 'up' | 'down';
  color: string;
  caseSensitive?: boolean;
  word?: boolean;
  regex?: boolean;
  rangeMode?: boolean;
  rangeStart?: number;
  rangeEnd?: number;
  includePattern?: string;
  excludePattern?: string;
  isFilterChange?: boolean;
  tabsOnlyMode?: boolean;
  afterReplace?: boolean;
  replacedIndex?: number;
  replacedPosition?: { line: number; character: number };
  replacedFileName?: string;
  originalTotalMatches?: number;
}

/**
 * 結果表示メッセージの型定義
 */
export interface ShowResultsMessage extends WebviewMessage {
  command: 'showResults';
  sectionId: string;
  matches: Array<{
    fileName: string;
    line: number;
    start: number;
    end: number;
  }>;
  currentIndex: number;
  lines: string[];
  error?: string;
  searchHash?: string;
}
