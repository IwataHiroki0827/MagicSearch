import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { isSupportedScheme, isBinaryFile } from '../../utils/FileUtils';
import type { SearchMessage, ShowResultsMessage, WebviewMessage } from '../../types';

export async function handleSearch(view: vscode.WebviewView, msg: SearchMessage | WebviewMessage): Promise<void> {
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

  if (!isSupportedScheme(document.uri)) {
    sendErrorResult(view, searchMsg.sectionId, 'Unsupported file type');
    return;
  }

  if (isBinaryFile(document.uri)) {
    sendErrorResult(view, searchMsg.sectionId, 'Cannot search in binary files');
    return;
  }

  console.log('Searching in file:', document.uri.fsPath);

  if (!searchMsg.text?.trim()) {
    MagicSearchController.clearHighlight(searchMsg.sectionId);
    sendEmptyResult(view, searchMsg.sectionId);
    return;
  }

  if (MagicSearchController.isSearching(searchMsg.sectionId)) {
    MagicSearchController.cancelSearch(searchMsg.sectionId);
  }

  const { text, baseOffset } = prepareSearchText(document, searchMsg);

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
    const outcome = await MagicSearchController.search(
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

    // 取り消された検索は結果を送らない(後から始まった検索が送る)
    if (outcome === 'cancelled') {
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
    searchHash: msg.text
  };

  view.webview.postMessage(resultMessage);
}

async function convertSearchResults(state: any): Promise<{ matches: any[]; lines: string[] }> {
  const matches = state.matchPositions || [];
  const lines: string[] = [];

  for (const match of matches) {
    if (!match?.fileName || !match.range) {
      lines.push('');
      continue;
    }

    // lineTextは削除されたため、必要時に動的に取得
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

  return { matches, lines };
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
