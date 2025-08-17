import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 現在フォーカスの当たっている検索結果を置換し、次のマッチにジャンプして強調表示
 */
export async function handleReplaceOne(view: vscode.WebviewView, msg: any) {
  // セクションごとの状態を取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) return;

  const currentIdx = state.currentIndex;
  const match = state.matchPositions[currentIdx];
  if (!match) return;

  // 置換前の情報を保存
  const totalMatches = state.matchPositions.length;
  const replacedPosition = match.range.start;
  const replacedFileName = match.fileName;

  try {
    // 対象ファイルを開く
    const document = await vscode.workspace.openTextDocument(match.fileName);
    const editor = await vscode.window.showTextDocument(document, { preview: false });

    // 編集を実行
    const editResult = await editor.edit(editBuilder => {
      editBuilder.replace(match.range, msg.replaceText);
    });

    if (editResult) {
      console.log(`[handleReplaceOne] Successfully replaced match at ${match.fileName}:${match.range.start.line + 1}`);

      // 置換成功後の処理
      // 1. 置換後にハイライトをクリア
      MagicSearchController.clearHighlight(msg.sectionId);

      // 2. Webviewに置換完了を通知（置換後の適切な位置にジャンプするため）
      view.webview.postMessage({
        command: 'replaceOneComplete',
        sectionId: msg.sectionId,
        replacedIndex: currentIdx,
        replacedPosition: {
          line: replacedPosition.line,
          character: replacedPosition.character
        },
        replacedFileName: replacedFileName,
        totalMatches: totalMatches
      });

      // 3. ステータス表示
      vscode.window.setStatusBarMessage('置換完了', 1000);

      // 4. 置換後に置換テキストボックスにフォーカスを戻す
      setTimeout(() => {
        view.webview.postMessage({
          command: 'focusReplaceText',
          sectionId: msg.sectionId
        });
      }, 100);

    } else {
      console.error('[handleReplaceOne] Edit operation failed');
      vscode.window.showErrorMessage('置換操作が失敗しました');
    }

  } catch (error) {
    console.error(`[handleReplaceOne] Failed to replace in ${match.fileName}:`, error);
    vscode.window.showErrorMessage(`置換に失敗しました: ${error}`);
  }
}
