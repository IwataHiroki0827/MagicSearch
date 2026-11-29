/**
 * 検索語から正規表現を作る(vscode に依存しない)。
 */

export interface SearchQuery {
  query: string;
  caseSensitive?: boolean;
  word?: boolean;
  regex?: boolean;
}

export type RegexBuildResult =
  /** wholeWord は findMatchOffsets に渡す(単語の境界は一致の後で調べる) */
  | { ok: true; regex: RegExp; wholeWord: boolean }
  | { ok: false; error: string };

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(params: SearchQuery): RegexBuildResult {
  const { query, caseSensitive, word, regex } = params;

  // VS Code の検索と同じく、Aa がオフなら正規表現モードでも大文字小文字を区別しない
  let flags = 'g';
  if (!caseSensitive) {
    flags += 'i';
  }
  if (regex) {
    flags += 'm';
  }

  const pattern = regex ? query : escapeRegExp(query);

  try {
    return { ok: true, regex: new RegExp(pattern, flags), wholeWord: !!word };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
