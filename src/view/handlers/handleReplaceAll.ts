import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索結果すべてを置換（全ファイル対応）
 */
export async function handleReplaceAll(view: vscode.WebviewView, msg: any) {
  // セクションごとの状態を取得
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) return;

  // ファイル別にマッチをグループ化
  const fileGroups = new Map<string, { fileName: string, range: vscode.Range }[]>();

  state.matchPositions.forEach(match => {
    if (!fileGroups.has(match.fileName)) {
      fileGroups.set(match.fileName, []);
    }
    fileGroups.get(match.fileName)!.push(match);
  });

  // 各ファイルごとに置換処理を実行
  let totalReplacedCount = 0;

  for (const [fileName, matches] of fileGroups) {
    try {
      // ファイルを開く
      const document = await vscode.workspace.openTextDocument(fileName);
      const editor = await vscode.window.showTextDocument(document, {
        preview: false,
        preserveFocus: true // フォーカスを移動しない
      });

      // 編集を実行（後ろから置換しないと範囲がずれる）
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
      vscode.window.showErrorMessage(`ファイル ${fileName} での置換に失敗しました: ${error}`);
    }
  }

  console.log(`[handleReplaceAll] Total replaced: ${totalReplacedCount} matches in ${fileGroups.size} files`);

  // 置換完了後の処理
  // 1. 置換後にハイライトをクリア
  MagicSearchController.clearHighlight(msg.sectionId);

  // 2. その後、再検索（Webviewにコマンド送信）
  view.webview.postMessage({
    command: 'search',
    sectionId: msg.sectionId,
    direction: undefined
  });

  // 3. 成功メッセージを表示
  if (totalReplacedCount > 0) {
    vscode.window.showInformationMessage(
      `${totalReplacedCount}件の置換が完了しました（${fileGroups.size}ファイル）`
    );
  } else {
    vscode.window.showWarningMessage('置換できる項目が見つかりませんでした');
  }
}
