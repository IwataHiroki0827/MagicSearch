import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索コマンドを受け取り、指定範囲または全文で検索を実行し、
 * 検索結果をWebview側に送信する
 * @param view WebviewViewインスタンス
 * @param msg Webviewから受け取ったメッセージ（検索条件や範囲情報などを含む）
 */
export async function handleSearch(view: vscode.WebviewView, msg: any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;

  // ★ 検索ワードが空の場合はリストをリセット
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

  let text = editor.document.getText();
  let baseOffset = 0;
  if (msg.rangeMode && msg.rangeStart != null && msg.rangeEnd != null) {
    const start = editor.document.positionAt(msg.rangeStart);
    const end = editor.document.positionAt(msg.rangeEnd);
    text = editor.document.getText(new vscode.Range(start, end));
    baseOffset = msg.rangeStart;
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
    msg.rangeMode, // ←追加
    msg.afterReplace, // ← 置換後フラグ
    msg.replacedIndex, // ← 置換されたインデックス
    msg.replacedPosition, // ← 置換された位置
    msg.replacedFileName, // ← 置換されたファイル名
    msg.originalTotalMatches // ← 置換前の総マッチ数
  );

  // セクションごとの状態から取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (state) {
    state.color = msg.color; // ← 追加
  }

  // ★ 検索結果が0件の場合はハイライトもリセット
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

  // ...（ここから下はヒットが1件以上の場合のみ実行）...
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

  // ★ ここでcurrentIndexのファイルがアクティブでなければジャンプ
  if (state && state.matchPositions && state.matchPositions.length > 0) {
    const match = state.matchPositions[state.currentIndex];
    let editorToDecorate = vscode.window.activeTextEditor;

    // ファイルが違う場合はジャンプ
    if (!editorToDecorate || editorToDecorate.document.fileName !== match.fileName) {
      const doc = await vscode.workspace.openTextDocument(match.fileName);
      await vscode.window.showTextDocument(doc, { preview: false });
      editorToDecorate = vscode.window.activeTextEditor;
    }

    // ★ 全エディタでハイライト・強調表示
    if (editorToDecorate) {
      // 全エディタに現在セクションのハイライトを適用
      MagicSearchController.applyHighlightToAllEditors(msg.color, state);

      // 他の全セクションのハイライトも全エディタに適用
      const allStates = MagicSearchController.getAllSectionStates();
      for (const [sectionId, sectionState] of allStates.entries()) {
        if (sectionId !== msg.sectionId) {  // 現在のセクションは上で処理済み
          const color = sectionState.color || '#ffff00';
          MagicSearchController.applyHighlightToAllEditors(color, sectionState);
        }
      }

      // 選択中マッチの強調表示
      MagicSearchController.selectAndDecorate(editorToDecorate, msg.color, state);

      // ★ ジャンプ後にWebviewへフォーカスコマンド送信
      view.webview.postMessage({
        command: 'focusQuery',
        sectionId: msg.sectionId
      });
    }
  }

  view.webview.postMessage({
    command: 'showResults',
    sectionId: msg.sectionId,
    matches,
    currentIndex,
    lines
  });
}
