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
 * matches は compareLocations で並んでいること(同じ比較で探す)。
 */
export function indexAfter(matches: MatchLocation[], pos: MatchLocation, inclusive: boolean): number {
  const index = matches.findIndex(m => {
    const c = compareLocations(m, pos);
    return inclusive ? c >= 0 : c > 0;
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
