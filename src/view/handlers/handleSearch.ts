import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索コマンドを受け取り、最適化された検索を実行し、
 * 検索結果をWebview側に送信する（パフォーマンス最適化版）
 */
export async function handleSearch(view: vscode.WebviewView, msg: any) {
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

  // バイナリファイル等のチェック（既存ロジック）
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

  // 検索ワードが空の場合はリセット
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

  // 既に検索中の場合はキャンセル
  if (MagicSearchController.isSearching(msg.sectionId)) {
    MagicSearchController.cancelSearch(msg.sectionId);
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

  // プログレス報告のコールバック
  const progressCallback = (processed: number, total: number) => {
    view.webview.postMessage({
      command: 'searchProgress',
      sectionId: msg.sectionId,
      processed,
      total,
      percentage: total > 0 ? Math.round((processed / total) * 100) : 0
    });
  };

  // 検索開始をWebviewに通知
  view.webview.postMessage({
    command: 'searchStarted',
    sectionId: msg.sectionId
  });

  try {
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
      msg.tabsOnlyMode,
      progressCallback // プログレスコールバックを追加
    );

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

    // 結果を効率的に変換（lineTextが既に取得済み）
    const matches = state.matchPositions.map((item: any) => ({
      fileName: item.fileName,
      line: item.range.start.line,
      start: item.range.start.character,
      end: item.range.end.character
    }));
    const currentIndex = state.currentIndex;

    // 行内容は既に取得済みなので、効率的に取得
    const lines: string[] = [];
    if (state && Array.isArray(state.matchPositions) && state.matchPositions.length > 0) {
      for (const m of state.matchPositions) {
        if (!m || typeof m.fileName !== 'string' || !m.range) {
          lines.push('');
          continue;
        }

        // 最適化: 既に取得済みの行テキストを使用
        if (m.lineText !== undefined) {
          lines.push(m.lineText);
        } else {
          // フォールバック: 必要時のみファイルを再オープン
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
    }

    // 他のセクションのハイライトも適用（非同期）
    setImmediate(() => {
      const allStates = MagicSearchController.getAllSectionStates();
      for (const [sectionId, sectionState] of allStates.entries()) {
        if (sectionId !== msg.sectionId) {
          const color = sectionState.color || '#ffff00';
          MagicSearchController.applyHighlightToAllEditors(color, sectionState);
        }
      }
    });

    // ★ フォーカスコマンド送信を無効化（スクロール位置問題の原因）
    // フィルター変更時以外でもフォーカスしない
    /*
    if (!msg.isFilterChange) {
      view.webview.postMessage({
        command: 'focusQuery',
        sectionId: msg.sectionId
      });
    }
    */

    // 結果をWebviewに送信
    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches,
      currentIndex,
      lines,
      searchHash: msg.searchHash
    });

  } catch (error) {
    // エラー処理
    console.error('Search error:', error);

    view.webview.postMessage({
      command: 'searchError',
      sectionId: msg.sectionId,
      error: error instanceof Error ? error.message : 'Unknown error'
    });

    view.webview.postMessage({
      command: 'showResults',
      sectionId: msg.sectionId,
      matches: [],
      currentIndex: 0,
      lines: [],
      error: '検索中にエラーが発生しました'
    });
  }
}
