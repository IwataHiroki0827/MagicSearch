import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索コマンドを受け取り、指定範囲または全文で検索を実行し、
 * 検索結果をWebview側に送信する
 */
export async function handleSearch(view: vscode.WebviewView, msg: any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    console.log('No active text editor');
    return;
  }
  
  // ファイルがテキストファイルかどうかをチェック
  const document = editor.document;
  if (!document) {
    console.log('No document in active editor');
    return;
  }
  
  // バイナリファイルやサポートされていないファイルタイプを除外
  const uri = document.uri;
  if (uri.scheme !== 'file' && uri.scheme !== 'untitled') {
    console.log('Unsupported file scheme:', uri.scheme);
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: [],
      error: 'サポートされていないファイルタイプです'
    });
    return;
  }
  
  // 画像、バイナリファイルなどを除外
  const fileName = uri.fsPath.toLowerCase();
  const binaryExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.tiff', '.svg', '.pdf', '.zip', '.exe', '.dll', '.vsix'];
  if (binaryExtensions.some(ext => fileName.endsWith(ext))) {
    console.log('Binary file detected:', fileName);
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: [],
      error: 'バイナリファイルでは検索できません'
    });
    return;
  }
  
  console.log('Searching in file:', fileName);

  // 検索ワードが空の場合はリストをリセット
  if (!msg.text || msg.text.trim() === '') {
    MagicSearchController.clearHighlight(msg.sectionId);
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: []
    });
    return;
  }

  let text: string;
  let baseOffset = 0;
  
  try {
    text = document.getText();
    if (msg.rangeMode && msg.rangeStart != null && msg.rangeEnd != null) {
      const start = document.positionAt(msg.rangeStart);
      const end = document.positionAt(msg.rangeEnd);
      text = document.getText(new vscode.Range(start, end));
      baseOffset = msg.rangeStart;
    }
  } catch (error) {
    console.error('Error reading document text:', error);
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: [],
      error: 'ファイルの読み込みに失敗しました'
    });
    return;
  }

  await MagicSearchController.search(
    msg.sectionId,
    msg.text,
    msg.direction,
    msg.color,
    msg.caseSensitive,
    msg.word,
    msg.regex,
    text,
    baseOffset,
    msg.rangeMode,
    msg.afterReplace,
    msg.replacedIndex,
    msg.replacedPosition,
    msg.replacedFileName,
    msg.originalTotalMatches,
    msg.includePattern,
    msg.excludePattern,
    msg.tabsOnlyMode
  );

  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (state) {
    state.color = msg.color;
  }

  // 検索結果が0件の場合はハイライトもリセット
  if (!state || !state.matchPositions || state.matchPositions.length === 0) {
    MagicSearchController.clearHighlight(msg.sectionId);
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: []
    });
    return;
  }

  const matches = state.matchPositions.map((item: { fileName: string, range: vscode.Range }) => ({
    fileName: item.fileName,
    line: item.range.start.line,
    start: item.range.start.character,
    end: item.range.end.character
  }));
  const currentIndex = state.currentIndex;

  // 各マッチごとに、そのファイルから該当行を取得
  const lines: string[] = [];
  if (state && Array.isArray(state.matchPositions) && state.matchPositions.length > 0) {
    for (const m of state.matchPositions) {
      if (!m || typeof m.fileName !== 'string' || !m.range) {
        lines.push('');
        continue;
      }
      try {
        const doc = await vscode.workspace.openTextDocument(m.fileName);
        const lineNum = m.range.start.line;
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

  // 全エディタに他のセクションのハイライトも適用
  const allStates = MagicSearchController.getAllSectionStates();
  for (const [sectionId, sectionState] of allStates.entries()) {
    if (sectionId !== msg.sectionId) {
      const color = sectionState.color || '#ffff00';
      MagicSearchController.applyHighlightToAllEditors(color, sectionState);
    }
  }

  // Webviewへフォーカスコマンド送信（フィルターパターン変更の場合は送信しない）
  if (!msg.isFilterChange) {
    view.webview.postMessage({
      command: 'focusQuery',
      sectionId: msg.sectionId
    });
  }

  view.webview.postMessage({
    command: 'showResults',
    sectionId: msg.sectionId,
    matches,
    currentIndex,
    lines
  });
}
