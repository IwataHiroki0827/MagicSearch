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

const utf8 = new TextDecoder('utf-8', { fatal: true });

export type ReadResult =
  | { kind: 'text'; text: string }
  /** 大きすぎる・バイナリ: 検索しない */
  | { kind: 'skip' }
  /** UTF-8 として読めない(Shift_JIS など): VS Code に文字コードを解釈させて読む */
  | { kind: 'notUtf8' };

/**
 * ファイルを UTF-8 の文字列として読む(TextDocument を作らない)。
 */
export async function readTextFile(uri: vscode.Uri): Promise<ReadResult> {
  // 大きなファイルは中身を読む前に外す
  const stat = await vscode.workspace.fs.stat(uri);
  if (stat.size > CONFIG.PERFORMANCE.MAX_FILE_SIZE_MB * 1024 * 1024) {
    return { kind: 'skip' };
  }
  const bytes = await vscode.workspace.fs.readFile(uri);
  // 先頭 8KB に NUL があればバイナリとみなす(git や grep と同じ考え方)
  if (bytes.subarray(0, 8192).includes(0)) {
    return { kind: 'skip' };
  }
  try {
    return { kind: 'text', text: utf8.decode(bytes) };
  } catch {
    return { kind: 'notUtf8' };
  }
}

const DEFAULT_EXCLUDED_DIRS = new Set(['node_modules', 'build', 'dist', 'out', 'coverage', '.git', '.vscode', 'temp', 'tmp']);

/**
 * プロジェクト全体の検索で既定で外すフォルダ(CONFIG.SEARCH.DEFAULT_EXCLUDE_PATTERN と同じ)の下にあるか。
 * リアルタイム検索で、最初の検索と同じ対象に絞るために使う
 */
export function isDefaultExcluded(fsPath: string): boolean {
  const root = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(fsPath))?.uri.fsPath;
  const rel = root && fsPath.startsWith(root) ? fsPath.slice(root.length) : fsPath;
  return rel.split(/[\\/]/).some(seg => DEFAULT_EXCLUDED_DIRS.has(seg));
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
