import * as vscode from 'vscode';
import { buildSearchRegex, SearchQuery } from '../core/regex';
import { findMatchOffsets } from '../core/matcher';
import { LineIndex } from '../core/lineIndex';
import { compareLocations, indexAfter, stepIndex, MatchLocation } from '../core/ordering';
import type { SearchMatch } from '../types';

export type { SearchMatch };

/**
 * vscode の型(Range・TextDocument)と core の純粋なロジックをつなぐ薄い層。
 */

/** 結果一覧に出す行の文字列の長さの上限(長い 1 行のファイルでメモリと送信量を抑える) */
export const MAX_LINE_PREVIEW = 500;

function preview(line: string): string {
  return line.length > MAX_LINE_PREVIEW ? line.slice(0, MAX_LINE_PREVIEW) : line;
}

export type SearchParams = SearchQuery;

/** 組み立てた検索。単語単位は一致の後で調べるので、正規表現と別に持つ */
export interface CompiledSearch {
  regex: RegExp;
  wholeWord: boolean;
}

export function createSearchRegex(params: SearchParams): CompiledSearch | null {
  const result = buildSearchRegex(params);
  if (!result.ok) {
    console.error('Regular expression error:', result.error);
    return null;
  }
  return { regex: result.regex, wholeWord: result.wholeWord };
}

/** 開いている TextDocument の中を検索する */
export function searchInText(
  text: string,
  search: CompiledSearch,
  document: vscode.TextDocument,
  baseOffset: number = 0
): SearchMatch[] {
  return findMatchOffsets(text, search.regex, { wholeWord: search.wholeWord }).map(({ start, end }) => {
    const startPos = document.positionAt(baseOffset + start);
    return {
      fileName: document.fileName,
      range: new vscode.Range(startPos, document.positionAt(baseOffset + end)),
      lineText: preview(document.lineAt(startPos.line).text),
    };
  });
}

/**
 * 開いていないファイルの中身(文字列)を検索する。TextDocument を作らない
 * (作ると拡張ホストのメモリが増え、言語の拡張が解析を始める)
 */
export function searchInRawText(
  text: string,
  search: CompiledSearch,
  fileName: string,
  range?: { start: number; end: number }
): SearchMatch[] {
  // 範囲検索では範囲の中だけを検索し、位置は文書全体の座標で返す
  const base = range ? range.start : 0;
  const target = range ? text.slice(range.start, range.end) : text;
  const offsets = findMatchOffsets(target, search.regex, { wholeWord: search.wholeWord });
  if (offsets.length === 0) {
    return [];
  }
  const index = new LineIndex(text);
  return offsets.map(({ start, end }) => {
    const s = index.positionAt(base + start);
    const e = index.positionAt(base + end);
    return {
      fileName,
      range: new vscode.Range(s.line, s.character, e.line, e.character),
      lineText: preview(index.lineText(s.line)),
    };
  });
}

/**
 * 結果一覧に出す行の文字列。一致が持っていればそれを使い、無ければファイルごとに 1 回だけ開いて取る
 */
export async function getLineTexts(matches: SearchMatch[]): Promise<string[]> {
  const docs = new Map<string, vscode.TextDocument | null>();
  const lines: string[] = [];
  for (const m of matches) {
    if (m.lineText !== undefined) {
      lines.push(m.lineText);
      continue;
    }
    if (!docs.has(m.fileName)) {
      try {
        docs.set(m.fileName, await vscode.workspace.openTextDocument(m.fileName));
      } catch {
        docs.set(m.fileName, null);
      }
    }
    const doc = docs.get(m.fileName);
    const line = m.range.start.line;
    lines.push(doc && line < doc.lineCount ? preview(doc.lineAt(line).text) : '');
  }
  return lines;
}

export function toLocation(m: SearchMatch): MatchLocation {
  return { fileName: m.fileName, line: m.range.start.line, character: m.range.start.character };
}

export function sortSearchMatches(matches: SearchMatch[]): SearchMatch[] {
  return matches.sort((a, b) => compareLocations(toLocation(a), toLocation(b)));
}

export function findOptimalIndex(
  matches: SearchMatch[],
  direction: 'up' | 'down' | undefined,
  currentIndex: number,
  cursorPos?: vscode.Position,
  fileName?: string
): number {
  if (matches.length === 0) {
    return 0;
  }
  if (direction) {
    return stepIndex(currentIndex, matches.length, direction);
  }
  if (cursorPos && fileName) {
    return indexAfter(
      matches.map(toLocation),
      { fileName, line: cursorPos.line, character: cursorPos.character },
      true
    );
  }
  return Math.max(0, Math.min(currentIndex, matches.length - 1));
}

export function formatSearchError(error: unknown): string {
  if (error instanceof vscode.CancellationError) {
    return 'Search cancelled';
  }
  return error instanceof Error ? error.message : 'Unknown search error';
}
