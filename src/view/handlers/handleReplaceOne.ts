import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import type { ReplaceMessage } from '../../types';

export async function handleReplaceOne(view: vscode.WebviewView, msg: ReplaceMessage) {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) {
    return;
  }
  // 検索の途中は一致の位置を取り直せない(リアルタイム検索も止まっている)ので、古い位置で置換しない
  if (MagicSearchController.isSearching(msg.sectionId)) {
    vscode.window.showWarningMessage('検索の途中です。検索が終わってから置換してください');
    return;
  }

  // 画面に「今の位置」として出ている番号を使う(拡張側の番号とずれていても、見えている箇所を置換する)
  const requested = msg.index;
  const currentIdx = requested !== undefined && requested >= 0 && requested < state.matchPositions.length
    ? requested
    : state.currentIndex;
  const match = state.matchPositions[currentIdx];
  if (!match) {
    return;
  }

  // 検索の後で文書が編集されたり、開いていないファイルが外で変わったりしていたら、位置を取り直す。
  // 今の一致が動いていたら置換しない
  const params = state.searchParams;
  await MagicSearchController.refreshFiles(msg.sectionId, match.fileName);
  // 取り直しの間に、セクションが消されたり別の検索が始まったり終わったりしたら置換しない
  if (!MagicSearchController.isSameSearch(msg.sectionId, state, params)) {
    return;
  }
  const now = state.matchPositions[currentIdx];
  if (!now || now.fileName !== match.fileName || !now.range.isEqual(match.range)) {
    vscode.window.showWarningMessage('検索の後でファイルが変わったため、結果を更新しました。もう一度置換してください');
    return;
  }

  const totalMatches = state.matchPositions.length;
  const replacedPosition = match.range.start;
  const replacedFileName = match.fileName;

  try {
    const document = await vscode.workspace.openTextDocument(match.fileName);
    const editor = await vscode.window.showTextDocument(document, { preview: false });

    const editResult = await editor.edit(editBuilder => {
      editBuilder.replace(match.range, msg.replaceText);
    });

    if (editResult) {
      console.log(`[handleReplaceOne] Successfully replaced match at ${match.fileName}:${match.range.start.line + 1}`);

      MagicSearchController.clearHighlight(msg.sectionId);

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

      vscode.window.setStatusBarMessage('Replacement completed', 1000);

      setTimeout(() => {
        view.webview.postMessage({
          command: 'focusReplaceText',
          sectionId: msg.sectionId
        });
      }, 100);

    } else {
      console.error('[handleReplaceOne] Edit operation failed');
      vscode.window.showErrorMessage('Replace operation failed');
    }

  } catch (error) {
    console.error(`[handleReplaceOne] Failed to replace in ${match.fileName}:`, error);
    vscode.window.showErrorMessage(`Replace failed: ${error}`);
  }
}
