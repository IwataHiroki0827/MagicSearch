/**
 * サイドバーの include / exclude 欄によるファイルの絞り込み(vscode に依存しない)。
 *
 * 書き方(README の「File Filtering」):
 * - カンマ区切りで複数書ける(例: `*.ts,*.js`)
 * - `*`(任意の文字列)か `?`(任意の 1 文字)を含む語はワイルドカード。ファイル名かフルパスの全体に当てる
 * - それ以外の語は、ファイル名かフルパスに含まれていれば一致(大文字小文字は区別しない)
 */

export type PathMatcher = (fullPath: string) => boolean;

export function parsePatternList(text?: string): string[] {
  if (!text) {
    return [];
  }
  return text.split(',').map(p => p.trim()).filter(p => p.length > 0);
}

function compileOne(pattern: string): PathMatcher {
  if (pattern.includes('*') || pattern.includes('?')) {
    // * と ? 以外の記号は文字として扱う(`*.ts` の . は任意の 1 文字ではない)
    const source = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    const re = new RegExp(`^${source}$`, 'i');
    return (fullPath) => re.test(baseName(fullPath)) || re.test(fullPath);
  }
  const needle = pattern.toLowerCase();
  return (fullPath) =>
    baseName(fullPath).toLowerCase().includes(needle) || fullPath.toLowerCase().includes(needle);
}

export function baseName(fullPath: string): string {
  return fullPath.split(/[\\/]/).pop() || '';
}

export function compilePathPatterns(patterns: string[]): PathMatcher {
  const compiled = patterns.map(compileOne);
  return (fullPath) => compiled.some(m => m(fullPath));
}

/**
 * 相対パスのどこかの区間が、除外するフォルダの名前と同じか(大文字小文字は区別しない)。
 * 最後の区間(ファイル名)は見ない(`out` という名前のファイルは外さない。findFiles の `**\/out/**` と同じ)
 */
export function isUnderExcludedDir(relativePath: string, excludedDirs: readonly string[]): boolean {
  const dirs = new Set(excludedDirs.map(d => d.toLowerCase()));
  const segments = relativePath.split(/[\\/]/).filter(s => s.length > 0);
  segments.pop();
  return segments.some(seg => dirs.has(seg.toLowerCase()));
}

/** include に当たり、exclude に当たらないものだけを残す(空の欄は条件なし) */
export function filterByPatterns<T>(
  items: T[],
  getPath: (item: T) => string,
  includePattern?: string,
  excludePattern?: string
): T[] {
  const includes = parsePatternList(includePattern);
  const excludes = parsePatternList(excludePattern);
  const inc = includes.length > 0 ? compilePathPatterns(includes) : undefined;
  const exc = excludes.length > 0 ? compilePathPatterns(excludes) : undefined;
  return items.filter(item => {
    const p = getPath(item);
    if (inc && !inc(p)) {
      return false;
    }
    if (exc && exc(p)) {
      return false;
    }
    return true;
  });
}
