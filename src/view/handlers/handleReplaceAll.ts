import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

export async function handleReplaceAll(view: vscode.WebviewView, msg: any) {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) return;

  const fileGroups = new Map<string, { fileName: string, range: vscode.Range }[]>();

  state.matchPositions.forEach(match => {
    if (!fileGroups.has(match.fileName)) {
      fileGroups.set(match.fileName, []);
    }
    fileGroups.get(match.fileName)!.push(match);
  });

  let totalReplacedCount = 0;

  for (const [fileName, matches] of fileGroups) {
    try {
      const document = await vscode.workspace.openTextDocument(fileName);
      const editor = await vscode.window.showTextDocument(document, {
        preview: false,
        preserveFocus: true
      });

      const editResult = await editor.edit(editBuilder => {
        [...matches].reverse().forEach(match => {
          editBuilder.replace(match.range, msg.replaceText);
        });
      });

      if (editResult) {
        totalReplacedCount += matches.length;
        console.log(`[handleReplaceAll] Replaced ${matches.length} matches in ${fileName}`);
      } else {
        console.error(`[handleReplaceAll] Failed to edit ${fileName}`);
      }

    } catch (error) {
      console.error(`[handleReplaceAll] Failed to replace in ${fileName}:`, error);
      vscode.window.showErrorMessage(`Replace failed for file ${fileName}: ${error}`);
    }
  }

  console.log(`[handleReplaceAll] Total replaced: ${totalReplacedCount} matches in ${fileGroups.size} files`);

  MagicSearchController.clearHighlight(msg.sectionId);

  view.webview.postMessage({
    command: 'search',
    sectionId: msg.sectionId,
    direction: undefined
  });

  if (totalReplacedCount > 0) {
    vscode.window.showInformationMessage(
      `${totalReplacedCount} replacements completed in ${fileGroups.size} files`
    );
  } else {
    vscode.window.showWarningMessage('No items found to replace');
  }
}
