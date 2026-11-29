import * as vscode from 'vscode';

/**
 * エディタで今選んでいる範囲(開始・終了のオフセットとファイル名)を Webview に送る。
 * テキストのエディタが無いときも null の範囲を返す(返さないと ☰ がオンのまま検索されない)。
 * 空の範囲かどうかの判定は handleSearch がする。
 * @param view WebviewViewインスタンス
 * @param sectionId セクションID
 */
export function handleGetSelectionRange(view: vscode.WebviewView, sectionId: string) {
  const editor = vscode.window.activeTextEditor;
  const sel = editor?.selection;
  view.webview.postMessage({
    command: 'setSelectionRange',
    sectionId,
    rangeStart: editor && sel ? editor.document.offsetAt(sel.start) : null,
    rangeEnd: editor && sel ? editor.document.offsetAt(sel.end) : null,
    rangeFileName: editor ? editor.document.fileName : null
  });
}
