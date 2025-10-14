import * as vscode from 'vscode';
import { getRandomBrightColor } from '../constants/Colors';
import { MagicSearchSidebarView } from '../view/MagicSearchSidebarView';

export function createStartSearchCommand(sidebarViewProvider: MagicSearchSidebarView) {
  return async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage('No active editor available');
      return;
    }

    const selection = editor.selection;
    if (selection.isEmpty) {
      vscode.window.showErrorMessage('No text selected');
      return;
    }

    const selectedText = editor.document.getText(selection);
    if (!selectedText.trim()) {
      vscode.window.showErrorMessage('No valid text selected');
      return;
    }

    const randomColor = getRandomBrightColor();

    sidebarViewProvider.startSearchWithSelection(selectedText, randomColor);

    await vscode.commands.executeCommand('MagicSearchView.focus');
  };
}
