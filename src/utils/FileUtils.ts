import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';
import { filterByPatterns } from '../core/pathFilter';


export function isBinaryFile(uri: vscode.Uri): boolean {
  const fileName = uri.fsPath.toLowerCase();
  return CONFIG.SEARCH.BINARY_EXTENSIONS.some(ext => fileName.endsWith(ext));
}

export function isSupportedScheme(uri: vscode.Uri): boolean {
  return uri.scheme === 'file' || uri.scheme === 'untitled';
}

export function applyUserFilters(
  uris: vscode.Uri[],
  includePattern?: string,
  excludePattern?: string
): vscode.Uri[] {
  const filtered = filterByPatterns(uris, uri => uri.fsPath, includePattern, excludePattern);
  console.log(`Filtered ${uris.length} files to ${filtered.length} files`);
  return filtered;
}

/**
 * タブで開いているテキストファイル(裏に隠れているタブを含む)と、見えているエディタの文書。
 * 「📄 タブのみ」の検索対象。
 */
export function getOpenTabUris(): vscode.Uri[] {
  const unique = new Map<string, vscode.Uri>();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (tab.input instanceof vscode.TabInputText) {
        unique.set(tab.input.uri.toString(), tab.input.uri);
      }
    }
  }
  for (const editor of vscode.window.visibleTextEditors) {
    if (isSupportedScheme(editor.document.uri)) {
      unique.set(editor.document.uri.toString(), editor.document.uri);
    }
  }
  return [...unique.values()];
}

export async function getSearchTargetFiles(
  rangeMode?: boolean,
  tabsOnlyMode?: boolean,
  includePattern?: string,
  excludePattern?: string
): Promise<vscode.Uri[]> {
  let uris: vscode.Uri[] = [];

  if (rangeMode && vscode.window.activeTextEditor) {
    uris = [vscode.window.activeTextEditor.document.uri];
  } else if (tabsOnlyMode) {
    uris = getOpenTabUris();
  } else {
    uris = await vscode.workspace.findFiles(
      '**/*', 
      CONFIG.SEARCH.DEFAULT_EXCLUDE_PATTERN, 
      CONFIG.PERFORMANCE.MAX_FILES
    );

    uris = uris.filter(uri => !isBinaryFile(uri));
    uris = applyUserFilters(uris, includePattern, excludePattern);
  }

  return uris;
}
