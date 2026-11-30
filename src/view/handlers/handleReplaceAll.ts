import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { CONFIG } from '../../constants/Config';
import type { ReplaceMessage } from '../../types';

/**
 * セクションの一致をすべて置換する。
 * 1 つの WorkspaceEdit にまとめるので、対象のファイルをタブで開かず、元に戻す(Ctrl+Z)も 1 回で済む。
 * 置換したファイルは未保存のまま残る(VS Code の検索ビューの全置換と同じ)。
 */
export async function handleReplaceAll(view: vscode.WebviewView, msg: ReplaceMessage) {
  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state || !state.matchPositions || state.matchPositions.length === 0) {
    return;
  }
  // 検索の途中は一致の位置を取り直せない(リアルタイム検索も止まっている)ので、古い位置で置換しない
  if (MagicSearchController.isSearching(msg.sectionId)) {
    vscode.window.showWarningMessage('検索の途中です。検索が終わってから置換してください');
    return;
  }
  // 上限で切った結果を全置換すると、上限より後ろの一致が置換されずに残る。気づかないまま一部だけ置換しない
  if (state.truncated) {
    vscode.window.showWarningMessage(
      `一致が上限(${CONFIG.PERFORMANCE.MAX_RESULTS} 件)を超えているため、すべて置換できません。include / exclude で対象を絞ってから置換してください`
    );
    return;
  }

  // 検索の後で編集された文書(裏のタブなど)と、外で変わった開いていないファイルの一致の位置を、
  // 今の中身で取り直してから置換する
  const params = state.searchParams;
  await MagicSearchController.refreshFiles(msg.sectionId);
  // 取り直しの間に、セクションが消されたり別の検索が始まったり終わったりしたら置換しない
  if (!MagicSearchController.isSameSearch(msg.sectionId, state, params)) {
    return;
  }
  if (state.matchPositions.length === 0) {
    return;
  }

  const replaceText = typeof msg.replaceText === 'string' ? msg.replaceText : '';
  // 開いている文書は、その URI を使う(untitled の文書は fileName から file の URI を作れない)
  const openUris = new Map(vscode.workspace.textDocuments.map(d => [d.fileName, d.uri] as const));
  const edit = new vscode.WorkspaceEdit();
  const files = new Set<string>();
  for (const match of state.matchPositions) {
    edit.replace(openUris.get(match.fileName) ?? vscode.Uri.file(match.fileName), match.range, replaceText);
    files.add(match.fileName);
  }
  const total = state.matchPositions.length;

  let ok = false;
  try {
    ok = await vscode.workspace.applyEdit(edit);
  } catch (error) {
    console.error('[handleReplaceAll] Failed to apply edit:', error);
  }

  MagicSearchController.clearHighlight(msg.sectionId);

  view.webview.postMessage({
    command: 'search',
    sectionId: msg.sectionId,
    direction: undefined
  });

  if (ok) {
    vscode.window.showInformationMessage(`${total} replacements completed in ${files.size} files`);
  } else {
    vscode.window.showErrorMessage('Replace all failed');
  }
}
