import * as assert from 'assert';
import { buildSearchRegex, SearchQuery } from '../../core/regex';
import { findMatchOffsets } from '../../core/matcher';
import { filterByPatterns } from '../../core/pathFilter';
import { compareLocations, indexAfter } from '../../core/ordering';

/**
 * 検索の意味の修正(改修計画の B9・B12 と並び順の食い違い)。
 */

function find(text: string, q: SearchQuery): string[] {
  const r = buildSearchRegex(q);
  assert.ok(r.ok, 'regex should build');
  return findMatchOffsets(text, r.regex, { wholeWord: r.wholeWord }).map(m => text.slice(m.start, m.end));
}

suite('検索の意味', () => {
  test('B9: 正規表現モードでも Aa がオフなら大文字小文字を区別しない', () => {
    assert.deepStrictEqual(find('Foo foo FOO', { query: 'fo+', regex: true }), ['Foo', 'foo', 'FOO']);
    assert.deepStrictEqual(find('Foo foo FOO', { query: 'fo+', regex: true, caseSensitive: true }), ['foo']);
  });

  test('B9: 正規表現モードでも [ab] が効く', () => {
    assert.deepStrictEqual(find('cat catalog cat', { query: 'ca.', regex: true, word: true }), ['cat', 'cat']);
  });

  test('B9: 日本語の語も [ab] で一致する(前後が文字なら一致しない)', () => {
    assert.deepStrictEqual(find('検索 テスト 検索結果', { query: '検索', word: true }), ['検索']);
  });

  test('B9: 記号で始まる語も [ab] で一致する', () => {
    assert.deepStrictEqual(find('$var と $var2', { query: '$var', word: true }), ['$var']);
    assert.deepStrictEqual(find('a.b(x)', { query: '(x)', word: true }), ['(x)']);
  });

  test('B9: [ab] で外れた一致の内側から始まる一致も拾う', () => {
    assert.deepStrictEqual(find('xfoo foo', { query: 'foo', word: true }), ['foo']);
  });

  test('B12: include の . は文字の . として扱う', () => {
    const paths = ['/w/a.ts', '/w/ats', '/w/b.tsx'];
    assert.deepStrictEqual(filterByPatterns(paths, p => p, '*.ts'), ['/w/a.ts']);
    assert.deepStrictEqual(filterByPatterns(paths, p => p, 'a?ts'), ['/w/a.ts']);
  });

  test('「次の一致」の判定と並び順が同じ比較を使う(大文字小文字の混ざるファイル名)', () => {
    const ms = [
      { fileName: 'a.txt', line: 0, character: 0 },
      { fileName: 'B.txt', line: 0, character: 0 },
    ].sort(compareLocations);
    assert.strictEqual(ms[0].fileName, 'a.txt');
    assert.strictEqual(indexAfter(ms, { fileName: 'B.txt', line: 0, character: 0 }, true), 1);
  });
});
