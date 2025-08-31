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
