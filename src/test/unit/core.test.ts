import * as assert from 'assert';
import { buildSearchRegex } from '../../core/regex';
import { findMatchOffsets } from '../../core/matcher';
import { LineIndex } from '../../core/lineIndex';
import { filterByPatterns } from '../../core/pathFilter';
import { compareLocations, indexAfter, stepIndex } from '../../core/ordering';

/**
 * src/core の単体テスト。vscode を使わないので Node だけで動く(npm run test:unit)。
 */

function find(text: string, q: Parameters<typeof buildSearchRegex>[0]): string[] {
  const r = buildSearchRegex(q);
  assert.ok(r.ok, 'regex should build');
  return findMatchOffsets(text, r.regex, { wholeWord: r.wholeWord }).map(m => text.slice(m.start, m.end));
}

suite('core/regex + matcher', () => {
  const text = 'foo bar Foo\nFOO foobar\nbaz foo';

  test('既定は大文字小文字を区別しない', () => {
    assert.deepStrictEqual(find(text, { query: 'foo' }), ['foo', 'Foo', 'FOO', 'foo', 'foo']);
  });

  test('Aa で区別する', () => {
    assert.deepStrictEqual(find(text, { query: 'foo', caseSensitive: true }), ['foo', 'foo', 'foo']);
  });

  test('[ab] で単語単位', () => {
    assert.deepStrictEqual(find(text, { query: 'foo', word: true }), ['foo', 'Foo', 'FOO', 'foo']);
  });

  test('通常モードでは正規表現の記号を文字として扱う', () => {
    assert.deepStrictEqual(find('a.b axb a.b', { query: 'a.b' }), ['a.b', 'a.b']);
    assert.deepStrictEqual(find('(x) [y]', { query: '(x)' }), ['(x)']);
  });

  test('.* で正規表現', () => {
    assert.deepStrictEqual(find(text, { query: 'ba[rz]', regex: true }), ['bar', 'bar', 'baz']);
  });

  test('正規表現の ^ は行頭に当たる(m フラグ)', () => {
    assert.deepStrictEqual(find(text, { query: '^\\w+', regex: true }), ['foo', 'FOO', 'baz']);
  });

  test('壊れた正規表現はエラーを返す', () => {
    const r = buildSearchRegex({ query: '(', regex: true });
    assert.strictEqual(r.ok, false);
  });

  test('長さ 0 の一致は飛ばし、無限ループしない', () => {
    assert.deepStrictEqual(find('abc', { query: 'x*', regex: true }), []);
    assert.deepStrictEqual(find('axxb', { query: 'x*', regex: true }), ['xx']);
  });

  test('limit で打ち切る', () => {
    const r = buildSearchRegex({ query: 'a' });
    assert.ok(r.ok);
    assert.strictEqual(findMatchOffsets('aaaaa', r.regex, { limit: 3 }).length, 3);
  });

  test('呼び出し元の正規表現の lastIndex を変えない', () => {
    const re = /a/g;
    findMatchOffsets('aaa', re);
    assert.strictEqual(re.lastIndex, 0);
  });
});

suite('core/lineIndex', () => {
  test('\\n・\\r\\n・\\r を改行として数える', () => {
    const li = new LineIndex('ab\ncd\r\nef\rgh');
    assert.strictEqual(li.lineCount, 4);
    assert.deepStrictEqual(li.positionAt(0), { line: 0, character: 0 });
    assert.deepStrictEqual(li.positionAt(4), { line: 1, character: 1 });
    assert.deepStrictEqual(li.positionAt(7), { line: 2, character: 0 });
    assert.deepStrictEqual(li.positionAt(11), { line: 3, character: 1 });
    assert.deepStrictEqual(
      [0, 1, 2, 3].map(i => li.lineText(i)),
      ['ab', 'cd', 'ef', 'gh']
    );
  });

  test('範囲外のオフセットは端に寄せる', () => {
    const li = new LineIndex('ab\ncd');
    assert.deepStrictEqual(li.positionAt(-5), { line: 0, character: 0 });
    assert.deepStrictEqual(li.positionAt(99), { line: 1, character: 2 });
    assert.strictEqual(li.lineText(5), '');
  });

  test('末尾の改行の後ろは空の行', () => {
    const li = new LineIndex('ab\n');
    assert.strictEqual(li.lineCount, 2);
    assert.strictEqual(li.lineText(1), '');
  });
});

suite('core/pathFilter', () => {
  const paths = [
    'C:\\ws\\src\\a.ts',
    'C:\\ws\\src\\b.js',
    'C:\\ws\\node_modules\\x\\index.js',
    'C:\\ws\\README.md',
  ];
  const run = (inc?: string, exc?: string) => filterByPatterns(paths, p => p, inc, exc);

  test('空なら全部', () => {
    assert.deepStrictEqual(run('', ''), paths);
  });

  test('include のワイルドカード(カンマ区切り)', () => {
    assert.deepStrictEqual(run('*.ts, *.md'), ['C:\\ws\\src\\a.ts', 'C:\\ws\\README.md']);
  });

  test('exclude の部分一致(大文字小文字を区別しない)', () => {
    assert.deepStrictEqual(run('', 'NODE_MODULES'), [paths[0], paths[1], paths[3]]);
  });

  test('include と exclude の組み合わせ', () => {
    assert.deepStrictEqual(run('*.js', 'node_modules'), ['C:\\ws\\src\\b.js']);
  });
});

suite('core/ordering', () => {
  const ms = [
    { fileName: 'a', line: 0, character: 0 },
    { fileName: 'a', line: 2, character: 4 },
    { fileName: 'b', line: 1, character: 0 },
  ];

  test('ファイル名 → 行 → 桁の順', () => {
    const shuffled = [ms[2], ms[0], ms[1]];
    assert.deepStrictEqual(shuffled.sort(compareLocations), ms);
  });

  test('indexAfter: 位置以降の最初の一致', () => {
    assert.strictEqual(indexAfter(ms, { fileName: 'a', line: 2, character: 4 }, true), 1);
    assert.strictEqual(indexAfter(ms, { fileName: 'a', line: 2, character: 4 }, false), 2);
    assert.strictEqual(indexAfter(ms, { fileName: 'c', line: 0, character: 0 }, true), 0);
  });

  test('stepIndex: 端で折り返す', () => {
    assert.strictEqual(stepIndex(2, 3, 'down'), 0);
    assert.strictEqual(stepIndex(0, 3, 'up'), 2);
    assert.strictEqual(stepIndex(0, 0, 'up'), 0);
  });
});
