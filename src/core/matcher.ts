/**
 * テキストの中の一致位置(文字オフセット)を列挙する(vscode に依存しない)。
 */

export interface OffsetMatch {
  start: number;
  end: number;
}

export interface FindOptions {
  /** この件数に達したら打ち切る */
  limit?: number;
}

export function findMatchOffsets(text: string, regex: RegExp, options: FindOptions = {}): OffsetMatch[] {
  const matches: OffsetMatch[] = [];
  // 呼び出し元の lastIndex を汚さないよう複製する
  const flags = regex.flags.includes('g') ? regex.flags : regex.flags + 'g';
  const re = new RegExp(regex.source, flags);
  const limit = options.limit ?? Infinity;

  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      // 長さ 0 の一致はハイライトできないので飛ばす
      re.lastIndex++;
      continue;
    }
    matches.push({ start: m.index, end: m.index + m[0].length });
    if (matches.length >= limit) {
      break;
    }
  }
  return matches;
}
