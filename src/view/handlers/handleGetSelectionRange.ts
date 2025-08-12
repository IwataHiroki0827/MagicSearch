import * as vscode from 'vscode';

/**
 * エディタで現在選択されている範囲（開始・終了オフセット）をWebviewに送信する
 * @param view WebviewViewインスタンス
 * @param sectionId セクションID
 */
export function handleGetSelectionRange(view: vscode.WebviewView, sectionId: string) {
  const editor = vscode.window.activeTextEditor;
  if (editor) {
    const sel = editor.selection;
    const start = editor.document.offsetAt(sel.start);
    const end = editor.document.offsetAt(sel.end);
    view.webview.postMessage({
      command: 'setSelectionRange',
      sectionId,
      rangeStart: start,
      rangeEnd: end
    });
  }
}
