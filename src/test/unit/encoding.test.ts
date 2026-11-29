import * as assert from 'assert';
import { classifyBytes, toTextDecoderLabel } from '../../core/encoding';
import { isUnderExcludedDir } from '../../core/pathFilter';

/**
 * 開いていないファイルの文字コードの見分けと、プロジェクト全体の検索で外すフォルダの判定(vscode を使わない)。
 */
suite('core/encoding', () => {
  const bytes = (...b: number[]) => new Uint8Array(b);

  test('BOM で UTF-8 / UTF-16 LE / UTF-16 BE を見分ける', () => {
    assert.deepStrictEqual(classifyBytes(bytes(0xef, 0xbb, 0xbf, 0x61)), { kind: 'encoding', label: 'utf-8' });
    assert.deepStrictEqual(classifyBytes(bytes(0xff, 0xfe, 0x61, 0x00)), { kind: 'encoding', label: 'utf-16le' });
    assert.deepStrictEqual(classifyBytes(bytes(0xfe, 0xff, 0x00, 0x61)), { kind: 'encoding', label: 'utf-16be' });
  });

  test('BOM の無い UTF-16 は、NUL の位置で推定する(バイナリにしない)', () => {
    const le = new Uint8Array(Buffer.from('foo bar', 'utf16le'));
    assert.deepStrictEqual(classifyBytes(le), { kind: 'encoding', label: 'utf-16le' });
    const be = new Uint8Array(le.length);
    for (let i = 0; i < le.length; i += 2) {
      be[i] = le[i + 1];
      be[i + 1] = le[i];
    }
    assert.deepStrictEqual(classifyBytes(be), { kind: 'encoding', label: 'utf-16be' });
  });

  test('NUL が両方の位置にあればバイナリ、NUL が無ければ plain', () => {
    assert.deepStrictEqual(classifyBytes(bytes(0x00, 0x00, 0x01, 0x02)), { kind: 'binary' });
    assert.deepStrictEqual(classifyBytes(new Uint8Array(Buffer.from('foo', 'utf-8'))), { kind: 'plain' });
    assert.deepStrictEqual(classifyBytes(bytes()), { kind: 'plain' });
  });

  test('UTF-16 として推定したバイト列を TextDecoder で読むと元の文字列になる', () => {
    const text = 'foo 検索';
    const withBom = new Uint8Array([0xff, 0xfe, ...Buffer.from(text, 'utf16le')]);
    const kind = classifyBytes(withBom);
    assert.strictEqual(kind.kind, 'encoding');
    if (kind.kind === 'encoding') {
      assert.strictEqual(new TextDecoder(kind.label).decode(withBom), text, 'BOM は取り除かれる');
    }
  });

  test('files.encoding の ID を TextDecoder の名前にする', () => {
    assert.strictEqual(toTextDecoderLabel('utf8'), 'utf-8');
    assert.strictEqual(toTextDecoderLabel('shiftjis'), 'shift_jis');
    assert.strictEqual(toTextDecoderLabel('eucjp'), 'euc-jp');
    assert.strictEqual(toTextDecoderLabel('windows1252'), 'windows-1252');
    assert.strictEqual(toTextDecoderLabel('iso885915'), 'iso-8859-15');
    assert.strictEqual(toTextDecoderLabel('cp437'), undefined, 'TextDecoder で読めないものは VS Code に任せる');
    assert.strictEqual(toTextDecoderLabel(undefined), undefined);
  });

  test('よく使う符号化は TextDecoder の名前になり、返した名前はどれも TextDecoder が読める', () => {
    for (const id of ['utf8', 'utf8bom', 'utf16le', 'utf16be', 'shiftjis', 'eucjp', 'euckr', 'gbk', 'gb18030',
      'cp950', 'windows1250', 'windows1252', 'iso88591']) {
      assert.ok(toTextDecoderLabel(id), id);
    }
    for (const id of ['gb2312', 'big5hkscs', 'macroman', 'cp866', 'koi8r', 'koi8u', 'koi8ru', 'windows874',
      'windows1258', 'iso88592', 'iso885911', 'iso885916', 'cp437', 'cp850']) {
      const label = toTextDecoderLabel(id);
      if (label) {
        assert.doesNotThrow(() => new TextDecoder(label), id);
      }
    }
  });

  test('Shift_JIS のバイト列は UTF-8 としては読めず、shift_jis では読める', () => {
    // 「検索」の Shift_JIS
    const sjis = bytes(0x8c, 0x9f, 0x8d, 0xf5);
    assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(sjis));
    assert.strictEqual(new TextDecoder(toTextDecoderLabel('shiftjis')).decode(sjis), '検索');
  });
});

suite('core/pathFilter: 既定で外すフォルダ', () => {
  const dirs = ['node_modules', 'build', 'out', 'temp', 'tmp'];

  test('フォルダの名前は大文字小文字を区別しない', () => {
    assert.strictEqual(isUnderExcludedDir('Build/a.ts', dirs), true);
    assert.strictEqual(isUnderExcludedDir('src\\TEMP\\a.ts', dirs), true);
    assert.strictEqual(isUnderExcludedDir('node_modules/x/index.js', dirs), true);
  });

  test('名前の一部や、ファイル名は外さない', () => {
    assert.strictEqual(isUnderExcludedDir('tmp-gen/a.ts', dirs), false);
    assert.strictEqual(isUnderExcludedDir('src/builder/a.ts', dirs), false);
    assert.strictEqual(isUnderExcludedDir('src/out', dirs), false, '`out` という名前のファイル');
    assert.strictEqual(isUnderExcludedDir('a.ts', dirs), false);
  });
});
