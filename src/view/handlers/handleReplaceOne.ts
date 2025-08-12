import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 現在フォーカスの当たっている検索結果を置換し、次のマッチにフォーカスを移動
 */
export function handleReplaceOne(view: vscode.WebviewView, msg: any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;

  // セクションごとの状態を取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) return;
  const idx = state.currentIndex;
  const match = state.matchPositions[idx];
  editor.edit(editBuilder => {
    editBuilder.replace(match, msg.replaceText);
  }).then(() => {
    // 検索を再実行して次のマッチにフォーカス
    view.webview.postMessage({ command: 'search', sectionId: msg.sectionId, direction: 'down' });
  });
}
