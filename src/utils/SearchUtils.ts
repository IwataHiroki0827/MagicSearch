import * as vscode from 'vscode';

/**
 * 検索関連のユーティリティ関数
 */

/**
 * 検索結果の型定義
 */
export interface SearchMatch {
  fileName: string;
  range: vscode.Range;
  lineText?: string;
}

/**
 * 検索パラメータの型定義
 */
export interface SearchParams {
  query: string;
  caseSensitive?: boolean;
  word?: boolean;
  regex?: boolean;
}

/**
 * 正規表現を作成
 */
export function createSearchRegex(params: SearchParams): RegExp | null {
  const { query, caseSensitive, word, regex } = params;

  let flags = 'g';
  if (!caseSensitive) flags += 'i';
  if (regex) flags += 'm';

  let pattern = query;
  if (!regex) {
    // エスケープ処理
    pattern = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (word) {
      pattern = `\\b${pattern}\\b`;
    }
  }

  try {
    return new RegExp(pattern, flags);
  } catch (error) {
    console.error('正規表現エラー:', error);
    return null;
  }
}

/**
 * テキスト内で検索を実行
 */
export function searchInText(
  text: string, 
  regex: RegExp, 
  document: vscode.TextDocument, 
  baseOffset: number = 0
): SearchMatch[] {
  const matches: SearchMatch[] = [];
  let match;
  const localRe = new RegExp(regex.source, regex.flags);

  while ((match = localRe.exec(text))) {
    if (match[0].length === 0) {
      localRe.lastIndex++;
      continue;
    }

    const startPos = document.positionAt(baseOffset + match.index);
    const endPos = document.positionAt(baseOffset + match.index + match[0].length);
    const range = new vscode.Range(startPos, endPos);
    const lineText = document.lineAt(startPos.line).text;

    matches.push({
      fileName: document.fileName,
      range,
      lineText
    });
  }

  return matches;
}

/**
 * 検索結果をソート
 */
export function sortSearchMatches(matches: SearchMatch[]): SearchMatch[] {
  return matches.sort((a, b) => {
    if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
    if (a.range.start.line !== b.range.start.line) return a.range.start.line - b.range.start.line;
    return a.range.start.character - b.range.start.character;
  });
}

/**
 * 最適なインデックスを決定
 */
export function findOptimalIndex(
  matches: SearchMatch[],
  direction: 'up' | 'down' | undefined,
  currentIndex: number,
  cursorPos?: vscode.Position,
  fileName?: string
): number {
  if (matches.length === 0) return 0;

  if (direction === 'down') {
    return (currentIndex + 1) % matches.length;
  } else if (direction === 'up') {
    return (currentIndex - 1 + matches.length) % matches.length;
  } else if (cursorPos && fileName) {
    // 方向指定なしの場合は現在の選択位置から最適なマッチを探す
    const index = matches.findIndex(m => {
      if (m.fileName !== fileName) return m.fileName > fileName;
      return m.range.start.isAfterOrEqual(cursorPos);
    });
    return index === -1 ? 0 : index;
  }

  return Math.max(0, Math.min(currentIndex, matches.length - 1));
}

/**
 * エラーメッセージを検証・整形
 */
export function formatSearchError(error: unknown): string {
  if (error instanceof vscode.CancellationError) {
    return 'Search cancelled';
  }
  return error instanceof Error ? error.message : 'Unknown search error';
}

/**
 * ファイルパスを「ファイル名 (プロジェクトルートからのパス)」形式に変換
 */
export function formatFilePathForDisplay(fullPath: string): string {
  if (!fullPath) return '';
  
  // バックスラッシュを正規化
  const normalizedPath = fullPath.replace(/\\/g, '/');
  
  // ファイル名を取得
  const fileName = normalizedPath.split('/').pop() || '';
  
  // ワークスペースフォルダーからの相対パスを取得
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (workspaceFolders && workspaceFolders.length > 0) {
    for (const folder of workspaceFolders) {
      const workspaceRoot = folder.uri.fsPath.replace(/\\/g, '/');
      if (normalizedPath.startsWith(workspaceRoot)) {
        const relativePath = normalizedPath.substring(workspaceRoot.length + 1);
        
        // ファイル名と相対パスが同じ場合はファイル名のみ
        if (fileName === relativePath) {
          return fileName;
        }
        
        return `${fileName} (${relativePath})`;
      }
    }
  }
  
  // ワークスペースが見つからない場合は一般的なパターンで短縮
  const patterns = [
    /.*[\/]([^\/]+[\/]src[\/].*)/,  // /任意のパス/プロジェクト名/src/... パターン
    /.*[\/]([^\/]+[\/](?:lib|app|components|modules|pages|views)[\/].*)/,  // その他の一般的なフォルダ
    /.*[\/]([^\/]+[\/][^\/]+\.(?:ts|js|tsx|jsx|vue|html|css|scss|json)$)/,  // 最後のフォルダ/ファイル
    /.*[\/]([^\/]+[\/].*)/  // 最後から2番目以降のパス
  ];
  
  for (const pattern of patterns) {
    const match = normalizedPath.match(pattern);
    if (match && match[1]) {
      const relativePath = match[1];
      
      // ファイル名と相対パスが同じ場合はファイル名のみ
      if (fileName === relativePath) {
        return fileName;
      }
      
      return `${fileName} (${relativePath})`;
    }
  }
  
  // フォールバック: ファイル名のみ
  return fileName;
}
