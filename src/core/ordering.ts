/**
 * 検索結果の並び順と、「今の位置」の選び方(vscode に依存しない)。
 */

export interface MatchLocation {
  fileName: string;
  line: number;
  character: number;
}

export function compareLocations(a: MatchLocation, b: MatchLocation): number {
  if (a.fileName !== b.fileName) {
    return a.fileName.localeCompare(b.fileName);
  }
  if (a.line !== b.line) {
    return a.line - b.line;
  }
  return a.character - b.character;
}

/**
 * 位置 pos より後ろ(inclusive が真なら pos を含む)にある最初の一致の番号。無ければ 0(先頭へ戻る)。
 * 現状の仕様: 別ファイルの比較は文字コード順の `>` で行う。
 */
export function indexAfter(matches: MatchLocation[], pos: MatchLocation, inclusive: boolean): number {
  const index = matches.findIndex(m => {
    if (m.fileName !== pos.fileName) {
      return m.fileName > pos.fileName;
    }
    if (m.line !== pos.line) {
      return m.line > pos.line;
    }
    return inclusive ? m.character >= pos.character : m.character > pos.character;
  });
  return index === -1 ? 0 : index;
}

/** ↑↓ による循環移動 */
export function stepIndex(current: number, total: number, direction: 'up' | 'down'): number {
  if (total <= 0) {
    return 0;
  }
  return direction === 'down' ? (current + 1) % total : (current - 1 + total) % total;
}
