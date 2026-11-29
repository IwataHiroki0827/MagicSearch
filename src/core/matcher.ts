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
  /** 単語単位([ab])。一致の前後が「語の文字」でないものだけを残す */
  wholeWord?: boolean;
}

// 語の文字: 文字(日本語を含む)・結合文字・数字・_
const WORD_AT_END = /[\p{L}\p{M}\p{N}_]$/u;
const WORD_AT_START = /^[\p{L}\p{M}\p{N}_]/u;

/**
 * 単語の境界にあるか。VS Code と同じく、一致の端が記号なら、その側は境界とみなす
 * (`$var` は `a $var` でも `a$var` でも一致する)。
 */
export function isWholeWordMatch(text: string, start: number, end: number): boolean {
  const matched = text.slice(start, end);
  const leftOk = start === 0 ||
    !WORD_AT_START.test(matched) ||
    !WORD_AT_END.test(text.slice(Math.max(0, start - 2), start));
  const rightOk = end === text.length ||
    !WORD_AT_END.test(matched) ||
    !WORD_AT_START.test(text.slice(end, end + 2));
  return leftOk && rightOk;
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
    if (options.wholeWord && !isWholeWordMatch(text, m.index, m.index + m[0].length)) {
      // 外れた一致の内側から始まる一致を拾えるよう、1 文字だけ進めて探し直す
      re.lastIndex = m.index + 1;
      continue;
    }
    matches.push({ start: m.index, end: m.index + m[0].length });
    if (matches.length >= limit) {
      break;
    }
  }
  return matches;
}
