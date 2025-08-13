import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索結果すべてを置換
 */
export function handleReplaceAll(view: vscode.WebviewView, msg: any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;

  // セクションごとの状態を取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) return;

  editor.edit(editBuilder => {
    // 後ろから置換しないと範囲がずれる
    [...state.matchPositions].reverse().forEach(match => {
      if (match.fileName === editor.document.fileName) {
        editBuilder.replace(match.range, msg.replaceText);
      }
    });
  }).then(() => {
    // 1. 置換後にハイライトをクリア
    MagicSearchController.clearHighlight(msg.sectionId);
    // 2. その後、再検索（Webviewにコマンド送信）
    view.webview.postMessage({ command: 'search', sectionId: msg.sectionId, direction: undefined });
  });
}
