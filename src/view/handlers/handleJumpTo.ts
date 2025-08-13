import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 検索結果リストで選択されたインデックスの位置にエディタをジャンプし、
 * 選択・強調表示を行い、Webview側にも最新の検索結果状態を送信する
 * @param view WebviewViewインスタンス
 * @param msg Webviewから受け取ったメッセージ（index, colorなどを含む）
 */
export async function handleJumpTo(view: vscode.WebviewView, msg: any) {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state) return;

  const match = state.matchPositions[msg.index];
  if (!match) return;

  let editorToDecorate: vscode.TextEditor | undefined = vscode.window.activeTextEditor;
  // アクティブファイルと異なる場合はそのファイルを開く
  if (!editorToDecorate || editorToDecorate.document.fileName !== match.fileName) {
    const doc = await vscode.workspace.openTextDocument(match.fileName);
    await vscode.window.showTextDocument(doc, { preview: false });
    editorToDecorate = vscode.window.activeTextEditor;
  }
  if (!editorToDecorate) return;

  // 強調表示・ジャンプ（選択中セクション）
  MagicSearchController.jumpTo(msg.sectionId, msg.index, msg.color);

  // --- ここから全セクション分のハイライトを適用 ---
  // MagicSearchController.sectionStatesにアクセスするため、getterを追加するか、ここで直接アクセス
  // ここではgetterを追加したと仮定
  const allStates = MagicSearchController.getAllSectionStates?.() || MagicSearchController['sectionStates'];
  if (allStates) {
    for (const [sectionId, sectionState] of (allStates.entries ? allStates.entries() : Object.entries(allStates))) {
      // そのセクションの色を取得（Webviewからもらうか、状態に保持しておく必要あり）
      // ここでは仮にsectionState.colorがあるとする
      const color = sectionState.color || msg.color;
      MagicSearchController.applyHighlight(editorToDecorate, color, sectionState);
    }
  }
  // --- ここまで追加 ---

  MagicSearchController.selectAndDecorate(editorToDecorate, msg.color, state);

  // ★ 各マッチごとに、そのファイルから該当行を取得
  const lines: string[] = [];
  for (const m of state.matchPositions) {
    try {
      const doc = await vscode.workspace.openTextDocument(m.fileName);
      lines.push(doc.lineAt(m.range.start.line).text);
    } catch {
      lines.push(''); // ファイルが開けなかった場合など
    }
  }

  const matches = state.matchPositions.map(match => ({
    fileName: match.fileName,
    line: match.range.start.line,
    start: match.range.start.character,
    end: match.range.end.character
  }));
  const currentIndex = state.currentIndex;
  view.webview.postMessage({
    command: 'showResults',
    sectionId: msg.sectionId,
    matches,
    currentIndex,
    lines
  });

  // ★ ジャンプ後にWebviewのテキストボックスへフォーカスを戻す
  view.webview.postMessage({
    command: 'focusQuery',
    sectionId: msg.sectionId
  });
}
