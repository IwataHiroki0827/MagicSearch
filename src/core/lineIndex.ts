/**
 * テキストの行頭オフセットの索引。
 * TextDocument を開かずに、オフセット → (行, 桁) と行の文字列を求める。
 * 改行は VS Code と同じく \r\n・\n・\r のどれも 1 つの改行として扱う。
 */

export interface LinePosition {
  line: number;
  character: number;
}

export class LineIndex {
  private readonly lineStarts: number[];

  constructor(private readonly text: string) {
    const starts = [0];
    const eol = /\r\n|\r|\n/g;
    let m: RegExpExecArray | null;
    while ((m = eol.exec(text)) !== null) {
      starts.push(m.index + m[0].length);
    }
    this.lineStarts = starts;
  }

  get lineCount(): number {
    return this.lineStarts.length;
  }

  positionAt(offset: number): LinePosition {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    // clamped 以下で最大の行頭を二分探索する
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= clamped) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return { line: lo, character: clamped - this.lineStarts[lo] };
  }

  /** 改行を含まない行の文字列 */
  lineText(line: number): string {
    if (line < 0 || line >= this.lineStarts.length) {
      return '';
    }
    const start = this.lineStarts[line];
    let end = line + 1 < this.lineStarts.length ? this.lineStarts[line + 1] : this.text.length;
    while (end > start && (this.text[end - 1] === '\n' || this.text[end - 1] === '\r')) {
      end--;
    }
    return this.text.slice(start, end);
  }
}
