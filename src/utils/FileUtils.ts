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
    uris = vscode.window.visibleTextEditors.map(editor => editor.document.uri);
    const uniqueUris = new Map();
    uris.forEach(uri => uniqueUris.set(uri.toString(), uri));
    uris = Array.from(uniqueUris.values());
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
