import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import type { WebviewMessage } from '../../types';

/**
 * 検索結果リストで選択されたインデックスの位置にエディタをジャンプし、
 * 選択・強調表示を行い、Webview側にも最新の検索結果状態を送信する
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

  const match = state.matchPositions[msg.index];

  try {
    // ファイルを開く（必要な場合）
    let editorToDecorate = vscode.window.activeTextEditor;
    if (!editorToDecorate || editorToDecorate.document.fileName !== match.fileName) {
      const doc = await vscode.workspace.openTextDocument(match.fileName);
      await vscode.window.showTextDocument(doc, { preview: false });
      editorToDecorate = vscode.window.activeTextEditor;
    }

    if (!editorToDecorate) {
      console.error('Failed to get active editor after opening document');
      return;
    }

    // ジャンプと強調表示を実行
    await MagicSearchController.jumpTo(msg.sectionId, msg.index, msg.color);

    // 全セクション分のハイライトを全エディタに適用
    applyAllSectionHighlights(msg.color);

    // 検索結果を更新してWebviewに送信
    await sendUpdatedResults(view, msg.sectionId, state);

  } catch (error) {
    console.error('Error in handleJumpTo:', error);
    vscode.window.showErrorMessage(`ジャンプに失敗しました: ${error}`);
  }
}

/**
 * 全セクションのハイライトを適用
 */
function applyAllSectionHighlights(currentColor: string): void {
  const allStates = MagicSearchController.getAllSectionStates();
  if (!allStates) return;

  for (const [, sectionState] of allStates.entries()) {
    const color = sectionState.color || currentColor;
    if (sectionState.matchPositions && sectionState.matchPositions.length > 0) {
      MagicSearchController.applyHighlightToAllEditors(color, sectionState);
    }
  }
}

/**
 * 更新された結果をWebviewに送信
 */
async function sendUpdatedResults(view: vscode.WebviewView, sectionId: string, state: any): Promise<void> {
  try {
    // 各マッチごとに行内容を取得
    const lines: string[] = [];
    for (const match of state.matchPositions) {
      try {
        // 既に行テキストが取得済みの場合は使用
        if (match.lineText !== undefined) {
          lines.push(match.lineText);
        } else {
          const doc = await vscode.workspace.openTextDocument(match.fileName);
          lines.push(doc.lineAt(match.range.start.line).text);
        }
      } catch (error) {
        console.warn('Error getting line text:', error);
        lines.push('');
      }
    }

    const matches = state.matchPositions.map((match: any) => ({
      fileName: match.fileName,
      line: match.range.start.line,
      start: match.range.start.character,
      end: match.range.end.character
    }));

    view.webview.postMessage({
      command: 'showResults',
      sectionId,
      matches,
      currentIndex: state.currentIndex,
      lines
    });

  } catch (error) {
    console.error('Error sending updated results:', error);
  }
}
