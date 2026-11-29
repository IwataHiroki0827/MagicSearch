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
  | { ok: true; regex: RegExp }
  | { ok: false; error: string };

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(params: SearchQuery): RegexBuildResult {
  const { query, caseSensitive, word, regex } = params;

  let flags = 'g';
  // 現状の仕様: 正規表現モードでは Aa の設定にかかわらず大文字小文字を区別する
  if (!regex && !caseSensitive) {
    flags += 'i';
  }
  if (regex) {
    flags += 'm';
  }

  let pattern = query;
  if (!regex) {
    pattern = escapeRegExp(query);
    if (word) {
      pattern = `\\b${pattern}\\b`;
    }
  }

  try {
    return { ok: true, regex: new RegExp(pattern, flags) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
