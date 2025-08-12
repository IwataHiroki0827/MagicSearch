import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索結果リストで選択されたインデックスの位置にエディタをジャンプし、
 * 選択・強調表示を行い、Webview側にも最新の検索結果状態を送信する
 * @param view WebviewViewインスタンス
 * @param msg Webviewから受け取ったメッセージ（index, colorなどを含む）
 */
export function handleJumpTo(view: vscode.WebviewView, msg: any) {
  MagicSearchController.jumpTo(msg.sectionId, msg.index, msg.color);

  const editor = vscode.window.activeTextEditor;
  if (!editor) return;
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state) return;

  const doc = editor.document;
  const lines = [];
  for (let i = 0; i < doc.lineCount; i++) {
    lines.push(doc.lineAt(i).text);
  }
  const matches = state.matchPositions.map(range => ({
    line: range.start.line,
    start: range.start.character,
    end: range.end.character
  }));
  const currentIndex = state.currentIndex;
  view.webview.postMessage({
    command: 'showResults',
    sectionId: msg.sectionId,
    matches,
    currentIndex,
    lines
  });
}
