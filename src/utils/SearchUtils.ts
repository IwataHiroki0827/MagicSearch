import * as vscode from 'vscode';
import { buildSearchRegex, SearchQuery } from '../core/regex';
import { findMatchOffsets } from '../core/matcher';
import { compareLocations, indexAfter, stepIndex, MatchLocation } from '../core/ordering';

/**
 * vscode の型(Range・TextDocument)と core の純粋なロジックをつなぐ薄い層。
 */

export interface SearchMatch {
  fileName: string;
  range: vscode.Range;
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

export function searchInText(
  text: string,
  search: CompiledSearch,
  document: vscode.TextDocument,
  baseOffset: number = 0
): SearchMatch[] {
  return findMatchOffsets(text, search.regex, { wholeWord: search.wholeWord }).map(({ start, end }) => ({
    fileName: document.fileName,
    range: new vscode.Range(
      document.positionAt(baseOffset + start),
      document.positionAt(baseOffset + end)
    ),
  }));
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
