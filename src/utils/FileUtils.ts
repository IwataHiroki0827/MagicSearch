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

/** 開いている文書(タブが無くても拡張ホストに読み込まれているもの)を探す */
export function findOpenDocument(uri: vscode.Uri): vscode.TextDocument | undefined {
  const key = uri.toString();
  return vscode.workspace.textDocuments.find(d => d.uri.toString() === key);
}

const utf8 = new TextDecoder('utf-8');

/**
 * ファイルを UTF-8 の文字列として読む。大きすぎるファイルと、中身がバイナリのファイルは undefined。
 * (UTF-8 以外の文字コードのファイルは文字化けしたまま検索される。開いている文書は VS Code の解釈を使う)
 */
export async function readTextFile(uri: vscode.Uri): Promise<string | undefined> {
  const bytes = await vscode.workspace.fs.readFile(uri);
  if (bytes.byteLength > CONFIG.PERFORMANCE.MAX_FILE_SIZE_MB * 1024 * 1024) {
    return undefined;
  }
  // 先頭 8KB に NUL があればバイナリとみなす(git や grep と同じ考え方)
  const head = bytes.subarray(0, 8192);
  if (head.includes(0)) {
    return undefined;
  }
  return utf8.decode(bytes);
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
