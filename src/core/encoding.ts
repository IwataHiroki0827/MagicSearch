/**
 * ファイルのバイト列の文字コードの見分け(vscode に依存しない)。
 *
 * 開いていないファイルは TextDocument を作らずに読む。そのとき、VS Code が開いたときと同じ文字列になるように、
 * VS Code の判定(BOM → UTF-16 の推定 → バイナリの判定 → files.encoding)に寄せる。
 */

/** 先頭を調べるバイト数(VS Code の UTF-16 の推定は先頭 512 バイト、バイナリの判定は git と同じく 8KB) */
const UTF16_GUESS_BYTES = 512;
const BINARY_CHECK_BYTES = 8192;

export type ByteKind =
  /** BOM か UTF-16 の並びで文字コードが分かった */
  | { kind: 'encoding'; label: 'utf-8' | 'utf-16le' | 'utf-16be' }
  /** NUL を含むので、バイナリとみなす */
  | { kind: 'binary' }
  /** BOM も NUL も無い。UTF-8 か files.encoding で読む */
  | { kind: 'plain' };

export function classifyBytes(bytes: Uint8Array): ByteKind {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { kind: 'encoding', label: 'utf-8' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { kind: 'encoding', label: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { kind: 'encoding', label: 'utf-16be' };
  }
  const head = bytes.subarray(0, BINARY_CHECK_BYTES);
  if (!head.includes(0)) {
    return { kind: 'plain' };
  }
  const utf16 = guessUtf16(bytes.subarray(0, UTF16_GUESS_BYTES));
  return utf16 ? { kind: 'encoding', label: utf16 } : { kind: 'binary' };
}

/**
 * BOM の無い UTF-16 を、NUL の位置で推定する(ASCII の文字は片側のバイトが 0 になる)。
 * NUL がすべて奇数番目なら LE、すべて偶数番目なら BE。両方にあればバイナリ
 */
function guessUtf16(head: Uint8Array): 'utf-16le' | 'utf-16be' | undefined {
  let even = 0;
  let odd = 0;
  for (let i = 0; i < head.length; i++) {
    if (head[i] === 0) {
      if (i % 2 === 0) {
        even++;
      } else {
        odd++;
      }
    }
  }
  if (odd > 0 && even === 0) {
    return 'utf-16le';
  }
  if (even > 0 && odd === 0) {
    return 'utf-16be';
  }
  return undefined;
}

/** VS Code の files.encoding の ID と、TextDecoder の名前が規則で変換できないもの */
const SPECIAL_LABELS: Record<string, string> = {
  utf8: 'utf-8',
  utf8bom: 'utf-8',
  utf16le: 'utf-16le',
  utf16be: 'utf-16be',
  shiftjis: 'shift_jis',
  eucjp: 'euc-jp',
  euckr: 'euc-kr',
  gbk: 'gbk',
  gb18030: 'gb18030',
  gb2312: 'gbk',
  cp950: 'big5',
  big5hkscs: 'big5',
  macroman: 'macintosh',
  cp866: 'ibm866',
  koi8r: 'koi8-r',
  koi8u: 'koi8-u',
  koi8ru: 'koi8-u',
  windows874: 'windows-874',
};

/**
 * files.encoding の ID(`shiftjis`・`windows1252`・`iso88591` など)を TextDecoder の名前にする。
 * TextDecoder で読めないもの(`cp437`・`cp850` など)は undefined(VS Code に開かせる)
 */
export function toTextDecoderLabel(vscodeEncoding: string | undefined): string | undefined {
  const label = mapLabel(vscodeEncoding);
  // 読める符号化は実行環境(ICU のデータ)で変わるので、作れるか確かめる(例: Node は iso-8859-16 を読めない)
  return label && isDecodable(label) ? label : undefined;
}

function mapLabel(vscodeEncoding: string | undefined): string | undefined {
  if (!vscodeEncoding) {
    return undefined;
  }
  const id = vscodeEncoding.toLowerCase();
  if (SPECIAL_LABELS[id]) {
    return SPECIAL_LABELS[id];
  }
  const windows = /^windows(125\d)$/.exec(id);
  if (windows) {
    return `windows-${windows[1]}`;
  }
  const iso = /^iso8859(\d{1,2})$/.exec(id);
  if (iso) {
    return `iso-8859-${iso[1]}`;
  }
  return undefined;
}

const decodable = new Map<string, boolean>();

function isDecodable(label: string): boolean {
  let ok = decodable.get(label);
  if (ok === undefined) {
    try {
      new TextDecoder(label);
      ok = true;
    } catch {
      ok = false;
    }
    decodable.set(label, ok);
  }
  return ok;
}
