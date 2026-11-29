import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import type { WebviewMessage } from '../../types';

/**
 * 結果のクリック・↑↓ で、指定の一致へ移る。
 * 結果一覧は変わらないので、Webview には新しい番号だけを返す(全件を送り直さない)。
 */
export async function handleJumpTo(view: vscode.WebviewView, msg: WebviewMessage): Promise<void> {
  if (!msg.sectionId || typeof msg.index !== 'number' || !msg.color) {
    console.error('Invalid jumpTo message:', msg);
    return;
  }

  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state?.matchPositions[msg.index]) {
    console.warn('No match found for index:', msg.index);
    return;
  }

  try {
    await MagicSearchController.jumpTo(msg.sectionId, msg.index, msg.color);

    view.webview.postMessage({
      command: 'setCurrentIndex',
      sectionId: msg.sectionId,
      currentIndex: state.currentIndex
    });
  } catch (error) {
    console.error('Error in handleJumpTo:', error);
    vscode.window.showErrorMessage(`Jump failed: ${error}`);
  }
}
