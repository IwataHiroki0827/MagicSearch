import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { isSupportedScheme, isBinaryFile } from '../../utils/FileUtils';
import type { SearchMessage, ShowResultsMessage, WebviewMessage } from '../../types';

/**
 * 検索コマンドを受け取り、最適化された検索を実行し、
 * 検索結果をWebview側に送信する（リファクタリング版）
 */
export async function handleSearch(view: vscode.WebviewView, msg: SearchMessage | WebviewMessage): Promise<void> {
  // 型ガードを使用して適切な型にキャスト
  if (!isSearchMessage(msg)) {
    console.error('Invalid search message format:', msg);
    return;
  }

  const searchMsg = msg as SearchMessage;

  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    console.log('No active text editor');
    return;
  }

  const document = editor.document;
  if (!document) {
    console.log('No document in active editor');
    return;
  }

  // ファイルサポートチェック
  if (!isSupportedScheme(document.uri)) {
    sendErrorResult(view, searchMsg.sectionId, 'サポートされていないファイルタイプです');
    return;
  }

  if (isBinaryFile(document.uri)) {
    sendErrorResult(view, searchMsg.sectionId, 'バイナリファイルでは検索できません');
    return;
  }

  console.log('Searching in file:', document.uri.fsPath);

  // 検索ワードが空の場合はリセット
  if (!searchMsg.text?.trim()) {
    MagicSearchController.clearHighlight(searchMsg.sectionId);
    sendEmptyResult(view, searchMsg.sectionId);
    return;
  }

  // 既に検索中の場合はキャンセル
  if (MagicSearchController.isSearching(searchMsg.sectionId)) {
    MagicSearchController.cancelSearch(searchMsg.sectionId);
  }

  // 検索テキストを準備
  const { text, baseOffset } = prepareSearchText(document, searchMsg);

  // プログレス報告のコールバック
  const progressCallback = (processed: number, total: number) => {
    view.webview.postMessage({
      command: 'searchProgress',
      sectionId: searchMsg.sectionId,
      processed,
      total,
      percentage: total > 0 ? Math.round((processed / total) * 100) : 0
    });
  };

  // 検索開始をWebviewに通知
  view.webview.postMessage({
    command: 'searchStarted',
    sectionId: searchMsg.sectionId
  });

  try {
    // 検索実行
    await MagicSearchController.search(
      searchMsg.sectionId,
      searchMsg.text,
      searchMsg.direction,
      searchMsg.color,
      searchMsg.caseSensitive,
      searchMsg.word,
      searchMsg.regex,
      text,
      baseOffset,
      searchMsg.rangeMode,
      searchMsg.afterReplace,
      searchMsg.replacedIndex,
      searchMsg.replacedPosition,
      searchMsg.replacedFileName,
      searchMsg.originalTotalMatches,
      searchMsg.includePattern,
      searchMsg.excludePattern,
      searchMsg.tabsOnlyMode,
      progressCallback
    );

    // 検索完了後の処理
    await handleSearchCompletion(view, searchMsg);

  } catch (error) {
    handleSearchError(view, searchMsg.sectionId, error);
  }
}

/**
 * SearchMessage型かどうかを検証する型ガード
 */
function isSearchMessage(msg: WebviewMessage): msg is SearchMessage {
  return msg.command === 'search' && 
         typeof msg.text === 'string' && 
         typeof msg.color === 'string' &&
         typeof msg.sectionId === 'string';
}

/**
 * 検索テキストを準備
 */
function prepareSearchText(document: vscode.TextDocument, msg: SearchMessage): { text: string; baseOffset: number } {
  let text = document.getText();
  let baseOffset = 0;

  if (msg.rangeMode && msg.rangeStart != null && msg.rangeEnd != null) {
    try {
      const start = document.positionAt(msg.rangeStart);
      const end = document.positionAt(msg.rangeEnd);
      text = document.getText(new vscode.Range(start, end));
      baseOffset = msg.rangeStart;
    } catch (error) {
      console.error('Error reading range text:', error);
    }
  }

  return { text, baseOffset };
}

/**
 * 検索完了後の処理
 */
async function handleSearchCompletion(view: vscode.WebviewView, msg: SearchMessage): Promise<void> {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (state) {
    state.color = msg.color;
  }

  // 検索完了をWebviewに通知
  view.webview.postMessage({
    command: 'searchCompleted',
    sectionId: msg.sectionId
  });

  // 検索結果が0件の場合
  if (!state?.matchPositions || state.matchPositions.length === 0) {
    MagicSearchController.clearHighlight(msg.sectionId);
    sendEmptyResult(view, msg.sectionId);
    return;
  }

  // 検索結果を変換
  const { matches, lines } = await convertSearchResults(state);

  // 他のセクションのハイライトも適用（非同期）
  setImmediate(() => {
    applyOtherSectionHighlights(msg.sectionId);
  });

  // 結果をWebviewに送信
  const resultMessage: ShowResultsMessage = {
    command: 'showResults',
    sectionId: msg.sectionId,
    matches: matches.map(item => ({
      fileName: item.fileName,
      line: item.range.start.line,
      start: item.range.start.character,
      end: item.range.end.character
    })),
    currentIndex: state.currentIndex,
    lines,
    searchHash: msg.text // 検索ハッシュとして使用
  };

  view.webview.postMessage(resultMessage);
}

/**
 * 検索結果を変換
 */
async function convertSearchResults(state: any): Promise<{ matches: any[]; lines: string[] }> {
  const matches = state.matchPositions || [];
  const lines: string[] = [];

  for (const match of matches) {
    if (!match?.fileName || !match.range) {
      lines.push('');
      continue;
    }

    // 既に取得済みの行テキストを使用
    if (match.lineText !== undefined) {
      lines.push(match.lineText);
    } else {
      // フォールバック: 必要時のみファイルを再オープン
      try {
        const doc = await vscode.workspace.openTextDocument(match.fileName);
        const lineNum = match.range.start.line;
        if (lineNum >= 0 && lineNum < doc.lineCount) {
          lines.push(doc.lineAt(lineNum).text);
        } else {
          lines.push('');
        }
      } catch {
        lines.push('');
      }
    }
  }

  return { matches, lines };
}

/**
 * 他のセクションのハイライトを適用
 */
function applyOtherSectionHighlights(currentSectionId: string): void {
  const allStates = MagicSearchController.getAllSectionStates();
  for (const [sectionId, sectionState] of allStates.entries()) {
    if (sectionId !== currentSectionId) {
      const color = sectionState.color || '#ffff00';
      MagicSearchController.applyHighlightToAllEditors(color, sectionState);
    }
  }
}

/**
 * エラー結果を送信
 */
function sendErrorResult(view: vscode.WebviewView, sectionId: string, error: string): void {
  view.webview.postMessage({
    command: 'showResults',
    sectionId,
    matches: [],
    currentIndex: 0,
    lines: [],
    error
  });
}

/**
 * 空の結果を送信
 */
function sendEmptyResult(view: vscode.WebviewView, sectionId: string): void {
  view.webview.postMessage({
    command: 'showResults',
    sectionId,
    matches: [],
    currentIndex: 0,
    lines: []
  });
}

/**
 * 検索エラーを処理
 */
function handleSearchError(view: vscode.WebviewView, sectionId: string, error: unknown): void {
  console.error('Search error:', error);

  view.webview.postMessage({
    command: 'searchError',
    sectionId,
    error: error instanceof Error ? error.message : 'Unknown error'
  });

  sendErrorResult(view, sectionId, '検索中にエラーが発生しました');
}
