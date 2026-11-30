import * as vscode from 'vscode';
import * as path from 'path';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { CONFIG } from '../../constants/Config';
import { isSupportedScheme, isBinaryFile } from '../../utils/FileUtils';
import { buildSearchRegex } from '../../core/regex';
import { getLineTexts } from '../../utils/SearchUtils';
import type { SearchMessage, ShowResultsMessage, WebviewMessage, SectionState, SearchMatch } from '../../types';

export async function handleSearch(view: vscode.WebviewView, msg: SearchMessage | WebviewMessage): Promise<void> {
  if (!isSearchMessage(msg)) {
    console.error('Invalid search message format:', msg);
    return;
  }

  const searchMsg = msg as SearchMessage;

  if (!searchMsg.text?.trim()) {
    MagicSearchController.clearHighlight(searchMsg.sectionId);
    sendEmptyResult(view, searchMsg.sectionId);
    return;
  }

  // 壊れた正規表現は検索を始める前に知らせ、前の結果とハイライトを消す
  const compiled = buildSearchRegex({
    query: searchMsg.text,
    caseSensitive: searchMsg.caseSensitive,
    word: searchMsg.word,
    regex: searchMsg.regex
  });
  if (!compiled.ok) {
    MagicSearchController.resetSection(searchMsg.sectionId);
    sendErrorResult(view, searchMsg.sectionId, `正規表現が正しくありません: ${compiled.error}`);
    return;
  }

  // テキストのエディタが要るのは範囲検索だけ。タブ・プロジェクト全体の検索は、
  // 出力パネルなどにフォーカスがあっても検索する
  const editor = vscode.window.activeTextEditor;
  const document = editor && isSupportedScheme(editor.document.uri) ? editor.document : undefined;
  if (searchMsg.rangeMode) {
    if (!document) {
      sendErrorResult(view, searchMsg.sectionId, '範囲検索は、テキストのエディタを開いてから使ってください');
      return;
    }
    if (isBinaryFile(document.uri)) {
      sendErrorResult(view, searchMsg.sectionId, 'Cannot search in binary files');
      return;
    }
    // 空の範囲(カーソルだけ)で文書全体を検索しない。別のファイルで選んだ範囲を今のファイルに当てない。
    // 前の結果のハイライトが画面の一覧とずれないよう、どちらも結果を消してから理由を返す
    const rangeError = checkRange(searchMsg, document);
    if (rangeError) {
      MagicSearchController.resetSection(searchMsg.sectionId);
      sendErrorResult(view, searchMsg.sectionId, rangeError);
      return;
    }
  }

  if (MagicSearchController.isSearching(searchMsg.sectionId)) {
    MagicSearchController.cancelSearch(searchMsg.sectionId);
  }

  const { text, baseOffset } = document
    ? prepareSearchText(document, searchMsg)
    : { text: undefined, baseOffset: 0 };

  const progressCallback = (processed: number, total: number) => {
    view.webview.postMessage({
      command: 'searchProgress',
      sectionId: searchMsg.sectionId,
      processed,
      total,
      percentage: total > 0 ? Math.round((processed / total) * 100) : 0
    });
  };

  view.webview.postMessage({
    command: 'searchStarted',
    sectionId: searchMsg.sectionId
  });

  try {
    const outcome = await MagicSearchController.search({
      sectionId: searchMsg.sectionId,
      query: searchMsg.text,
      direction: searchMsg.direction,
      color: searchMsg.color,
      caseSensitive: searchMsg.caseSensitive,
      word: searchMsg.word,
      regex: searchMsg.regex,
      text,
      baseOffset,
      rangeMode: searchMsg.rangeMode,
      afterReplace: searchMsg.afterReplace,
      replacedIndex: searchMsg.replacedIndex,
      replacedPosition: searchMsg.replacedPosition,
      replacedFileName: searchMsg.replacedFileName,
      originalTotalMatches: searchMsg.originalTotalMatches,
      includePattern: searchMsg.includePattern,
      excludePattern: searchMsg.excludePattern,
      tabsOnlyMode: searchMsg.tabsOnlyMode
    }, progressCallback);

    // 後から始まった検索・セクションの削除で取り消されたときは何も送らない(後の検索が送る)
    if (outcome === 'cancelled') {
      return;
    }
    if (outcome === 'userCancelled') {
      // 通知の「キャンセル」で止めたときは、画面の語と結果が食い違わないよう結果を消して知らせる
      MagicSearchController.resetSection(searchMsg.sectionId);
      sendErrorResult(view, searchMsg.sectionId, '検索を中断しました');
      return;
    }

    await handleSearchCompletion(view, searchMsg);

  } catch (error) {
    handleSearchError(view, searchMsg.sectionId, error);
  }
}

function isSearchMessage(msg: WebviewMessage): msg is SearchMessage {
  return msg.command === 'search' &&
         typeof msg.text === 'string' &&
         typeof msg.color === 'string' &&
         typeof msg.sectionId === 'string';
}

function checkRange(msg: SearchMessage, document: vscode.TextDocument): string | undefined {
  if (msg.rangeStart === null || msg.rangeStart === undefined ||
      msg.rangeEnd === null || msg.rangeEnd === undefined || msg.rangeEnd <= msg.rangeStart) {
    return '範囲検索は、エディタで範囲を選んでから ☰ を押してください';
  }
  if (msg.rangeFileName && msg.rangeFileName !== document.fileName) {
    return `範囲を選んだファイル(${path.basename(msg.rangeFileName)})をエディタで開いてから検索してください`;
  }
  return undefined;
}

function prepareSearchText(document: vscode.TextDocument, msg: SearchMessage): { text: string; baseOffset: number } {
  let text = document.getText();
  let baseOffset = 0;

  if (msg.rangeMode && typeof msg.rangeStart === 'number' && typeof msg.rangeEnd === 'number') {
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

async function handleSearchCompletion(view: vscode.WebviewView, msg: SearchMessage): Promise<void> {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (state) {
    state.color = msg.color;
  }

  view.webview.postMessage({
    command: 'searchCompleted',
    sectionId: msg.sectionId
  });

  if (!state?.matchPositions || state.matchPositions.length === 0) {
    MagicSearchController.clearHighlight(msg.sectionId, false);
    sendEmptyResult(view, msg.sectionId);
    return;
  }

  const { matches, lines } = await convertSearchResults(state);

  setImmediate(() => {
    applyOtherSectionHighlights(msg.sectionId);
  });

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
    truncated: !!state.truncated,
    limit: CONFIG.PERFORMANCE.MAX_RESULTS
  };

  view.webview.postMessage(resultMessage);
}

async function convertSearchResults(state: SectionState): Promise<{ matches: SearchMatch[]; lines: string[] }> {
  const matches = state.matchPositions || [];
  // 一致が行の文字列を持っているので、ファイルを開き直さない
  return { matches, lines: await getLineTexts(matches) };
}

function applyOtherSectionHighlights(currentSectionId: string): void {
  const allStates = MagicSearchController.getAllSectionStates();
  for (const [sectionId, sectionState] of allStates.entries()) {
    if (sectionId !== currentSectionId) {
      const color = sectionState.color || '#ffff00';
      MagicSearchController.applyHighlightToAllEditors(color, sectionState);
    }
  }
}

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

function sendEmptyResult(view: vscode.WebviewView, sectionId: string): void {
  view.webview.postMessage({
    command: 'showResults',
    sectionId,
    matches: [],
    currentIndex: 0,
    lines: []
  });
}

function handleSearchError(view: vscode.WebviewView, sectionId: string, error: unknown): void {
  console.error('Search error:', error);

  view.webview.postMessage({
    command: 'searchError',
    sectionId,
    error: error instanceof Error ? error.message : 'Unknown error'
  });

  sendErrorResult(view, sectionId, 'An error occurred during search');
}
