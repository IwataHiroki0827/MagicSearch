import * as vscode from 'vscode';
import * as path from 'path';
import { CONFIG } from '../constants/Config';
import { filterByPatterns, isUnderExcludedDir } from '../core/pathFilter';
import { classifyBytes, toTextDecoderLabel } from '../core/encoding';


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

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });

export type ReadResult =
  | { kind: 'text'; text: string }
  /** 大きすぎる・バイナリ: 検索しない */
  | { kind: 'skip' }
  /**
   * 拡張の中では文字コードを決められない(files.autoGuessEncoding が有効・TextDecoder で読めない符号化):
   * VS Code に TextDocument として開かせて読む
   */
  | { kind: 'needsVscode' };

function decode(bytes: Uint8Array, label: string): string | undefined {
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    // TextDecoder が知らない名前(RangeError)
    return undefined;
  }
}

/**
 * ファイルを文字列として読む(TextDocument を作らない)。
 * VS Code が開いたときと同じ文字列になるよう、BOM・UTF-16・files.encoding を見る
 */
export async function readTextFile(uri: vscode.Uri): Promise<ReadResult> {
  // 大きなファイルは中身を読む前に外す
  const stat = await vscode.workspace.fs.stat(uri);
  if (stat.size > CONFIG.PERFORMANCE.MAX_FILE_SIZE_MB * 1024 * 1024) {
    return { kind: 'skip' };
  }
  const bytes = await vscode.workspace.fs.readFile(uri);
  const kind = classifyBytes(bytes);
  if (kind.kind === 'binary') {
    return { kind: 'skip' };
  }
  if (kind.kind === 'encoding') {
    // TextDecoder は BOM を取り除く(VS Code の文書にも BOM は入らない)
    const text = decode(bytes, kind.label);
    return text === undefined ? { kind: 'skip' } : { kind: 'text', text };
  }
  const files = vscode.workspace.getConfiguration('files', uri);
  const autoGuess = !!files.get<boolean>('autoGuessEncoding');
  const encoding = files.get<string>('encoding') ?? 'utf8';
  if (!autoGuess && encoding !== 'utf8' && encoding !== 'utf8bom') {
    // 推定が無効なら、VS Code は UTF-8 として読めるファイルも files.encoding で読む。位置を合わせるため同じにする
    const label = toTextDecoderLabel(encoding);
    const text = label ? decode(bytes, label) : undefined;
    return text === undefined ? { kind: 'needsVscode' } : { kind: 'text', text };
  }
  try {
    return { kind: 'text', text: strictUtf8.decode(bytes) };
  } catch {
    // UTF-8 ではない。推定が有効なら VS Code に任せ、無効(files.encoding が utf8)なら読めない文字を置き換えて読む
    return autoGuess ? { kind: 'needsVscode' } : { kind: 'text', text: decode(bytes, 'utf-8') ?? '' };
  }
}

/**
 * プロジェクト全体の検索の対象に入るか。ワークスペースのフォルダの中にあり、
 * 既定で外すフォルダ(CONFIG.SEARCH.DEFAULT_EXCLUDED_DIRS)の下にないもの。
 * 最初の検索(getSearchTargetFiles)とリアルタイム検索で、同じ対象に絞るために使う
 */
export function isProjectSearchTarget(uri: vscode.Uri): boolean {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (!folder) {
    // findFiles はワークスペースの外のファイルを返さない
    return false;
  }
  const rel = path.relative(folder.uri.fsPath, uri.fsPath);
  return !isUnderExcludedDir(rel, CONFIG.SEARCH.DEFAULT_EXCLUDED_DIRS);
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

    // findFiles の glob は大文字小文字を区別することがあるので、リアルタイム検索と同じ判定でも外す
    uris = uris.filter(uri => !isBinaryFile(uri) && isProjectSearchTarget(uri));
    uris = applyUserFilters(uris, includePattern, excludePattern);
  }

  return uris;
}
