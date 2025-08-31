import * as vscode from 'vscode';
import { getRandomBrightColor } from '../constants/Colors';
import { MagicSearchSidebarView } from '../view/MagicSearchSidebarView';

/**
 * 選択テキストで検索を開始するコマンドハンドラー
 */
export function createStartSearchCommand(sidebarViewProvider: MagicSearchSidebarView) {
  return async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage('アクティブなエディタがありません');
      return;
    }

    const selection = editor.selection;
    if (selection.isEmpty) {
      vscode.window.showErrorMessage('テキストが選択されていません');
      return;
    }

    const selectedText = editor.document.getText(selection);
    if (!selectedText.trim()) {
      vscode.window.showErrorMessage('有効なテキストが選択されていません');
      return;
    }

    // ランダムな鮮やかな色を取得
    const randomColor = getRandomBrightColor();

    // サイドバーに新しいセクションを追加し、検索を実行
    sidebarViewProvider.startSearchWithSelection(selectedText, randomColor);

    // MagicSearchサイドバーにフォーカスを移動
    await vscode.commands.executeCommand('MagicSearchView.focus');
  };
}
