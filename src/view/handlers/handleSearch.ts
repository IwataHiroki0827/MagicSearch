import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索コマンドを受け取り、指定範囲または全文で検索を実行し、
 * 検索結果をWebview側に送信する
 * @param view WebviewViewインスタンス
 * @param msg Webviewから受け取ったメッセージ（検索条件や範囲情報などを含む）
 */
export function handleSearch(view: vscode.WebviewView, msg: any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;

  let text = editor.document.getText();
  let baseOffset = 0;
  if (msg.rangeMode && msg.rangeStart != null && msg.rangeEnd != null) {
    const start = editor.document.positionAt(msg.rangeStart);
    const end = editor.document.positionAt(msg.rangeEnd);
    text = editor.document.getText(new vscode.Range(start, end));
    baseOffset = msg.rangeStart;
  }

  // sectionIdを先頭に追加
  MagicSearchController.search(
    msg.sectionId,
    msg.text,
    msg.direction,
    msg.color,
    msg.caseSensitive,
    msg.word,
    msg.regex,
    text,
    baseOffset
  );

  const doc = editor.document;
  const lines = [];
  for (let i = 0; i < doc.lineCount; i++) {
    lines.push(doc.lineAt(i).text);
  }

  // セクションごとの状態から取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  const matches = state?.matchPositions?.map((range: vscode.Range) => ({
    line: range.start.line,
    start: range.start.character,
    end: range.end.character
  })) ?? [];
  const currentIndex = state?.currentIndex ?? 0;

  view.webview.postMessage({
    command: 'showResults',
    sectionId: msg.sectionId,
    matches,
    currentIndex,
    lines
  });
}
