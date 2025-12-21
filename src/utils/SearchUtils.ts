import * as vscode from 'vscode';


export interface SearchMatch {
  fileName: string;
  range: vscode.Range;
}

export interface SearchParams {
  query: string;
  caseSensitive?: boolean;
  word?: boolean;
  regex?: boolean;
}

export function createSearchRegex(params: SearchParams): RegExp | null {
  const { query, caseSensitive, word, regex } = params;

  let flags = 'g';
  // 正規表現モードでは、caseSensitiveオプションがオンの場合のみ大文字小文字を区別
  // 正規表現モードでcaseSensitiveがオフ（デフォルト）の場合は、ユーザーのパターンをそのまま使用
  // 通常モードでは、caseSensitiveがオフの場合は大文字小文字を無視
  if (!regex && !caseSensitive) {
    flags += 'i';
  }
  if (regex) flags += 'm';

  let pattern = query;
  if (!regex) {
    pattern = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (word) {
      pattern = `\\b${pattern}\\b`;
    }
  }

  try {
    return new RegExp(pattern, flags);
  } catch (error) {
    console.error('Regular expression error:', error);
    return null;
  }
}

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

    matches.push({
      fileName: document.fileName,
      range
    });
  }

  return matches;
}

export function sortSearchMatches(matches: SearchMatch[]): SearchMatch[] {
  return matches.sort((a, b) => {
    if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
    if (a.range.start.line !== b.range.start.line) return a.range.start.line - b.range.start.line;
    return a.range.start.character - b.range.start.character;
  });
}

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
    const index = matches.findIndex(m => {
      if (m.fileName !== fileName) return m.fileName > fileName;
      return m.range.start.isAfterOrEqual(cursorPos);
    });
    return index === -1 ? 0 : index;
  }

  return Math.max(0, Math.min(currentIndex, matches.length - 1));
}

export function formatSearchError(error: unknown): string {
  if (error instanceof vscode.CancellationError) {
    return 'Search cancelled';
  }
  return error instanceof Error ? error.message : 'Unknown search error';
}

export function formatFilePathForDisplay(fullPath: string): string {
  if (!fullPath) return '';

  const normalizedPath = fullPath.replace(/\\/g, '/');

  const fileName = normalizedPath.split('/').pop() || '';

  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (workspaceFolders && workspaceFolders.length > 0) {
    for (const folder of workspaceFolders) {
      const workspaceRoot = folder.uri.fsPath.replace(/\\/g, '/');
      if (normalizedPath.startsWith(workspaceRoot)) {
        const relativePath = normalizedPath.substring(workspaceRoot.length + 1);

        if (fileName === relativePath) {
          return fileName;
        }

        return `${fileName} (${relativePath})`;
      }
    }
  }

  const patterns = [
    /.*[\/]([^\/]+[\/]src[\/].*)/,
    /.*[\/]([^\/]+[\/](?:lib|app|components|modules|pages|views)[\/].*)/,
    /.*[\/]([^\/]+[\/][^\/]+\.(?:ts|js|tsx|jsx|vue|html|css|scss|json)$)/,
    /.*[\/]([^\/]+[\/].*)/
  ];

  for (const pattern of patterns) {
    const match = normalizedPath.match(pattern);
    if (match && match[1]) {
      const relativePath = match[1];

      if (fileName === relativePath) {
        return fileName;
      }

      return `${fileName} (${relativePath})`;
    }
  }

  return fileName;
}
