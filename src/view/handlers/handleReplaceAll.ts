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
    [...state.matchPositions].reverse().forEach(range => {
      editBuilder.replace(range, msg.replaceText);
    });
  }).then(() => {
    // 置換後に再検索や結果更新が必要ならここで
    view.webview.postMessage({ command: 'search', sectionId: msg.sectionId, direction: undefined });
  });
}
