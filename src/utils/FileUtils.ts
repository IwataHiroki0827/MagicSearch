import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';


export function isBinaryFile(uri: vscode.Uri): boolean {
  const fileName = uri.fsPath.toLowerCase();
  return CONFIG.SEARCH.BINARY_EXTENSIONS.some(ext => fileName.endsWith(ext));
}

export function isSupportedScheme(uri: vscode.Uri): boolean {
  return uri.scheme === 'file' || uri.scheme === 'untitled';
}

export function applyUserFilters(
  uris: vscode.Uri[], 
  includePattern?: string, 
  excludePattern?: string
): vscode.Uri[] {
  let filteredUris = uris;

  if (includePattern?.trim()) {
    const includePatterns = includePattern.split(',').map(p => p.trim()).filter(p => p);
    if (includePatterns.length > 0) {
      const compiledPatterns = compilePatterns(includePatterns);
      filteredUris = filteredUris.filter(uri => 
        matchesAnyPattern(uri, compiledPatterns)
      );
    }
  }

  if (excludePattern?.trim()) {
    const excludePatterns = excludePattern.split(',').map(p => p.trim()).filter(p => p);
    if (excludePatterns.length > 0) {
      const compiledPatterns = compilePatterns(excludePatterns);
      filteredUris = filteredUris.filter(uri => 
        !matchesAnyPattern(uri, compiledPatterns)
      );
    }
  }

  console.log(`Filtered ${uris.length} files to ${filteredUris.length} files`);
  return filteredUris;
}

function compilePatterns(patterns: string[]): (RegExp | string)[] {
  return patterns.map(pattern => {
    if (pattern.includes('*')) {
      const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
      return new RegExp(`^${regexPattern}$`, 'i');
    }
    return pattern.toLowerCase();
  });
}

function matchesAnyPattern(uri: vscode.Uri, compiledPatterns: (RegExp | string)[]): boolean {
  const fileName = uri.fsPath;
  const baseName = fileName.split(/[\\\/]/).pop() || '';

  return compiledPatterns.some(pattern => {
    if (pattern instanceof RegExp) {
      return pattern.test(baseName) || pattern.test(fileName);
    } else {
      const patternStr = pattern as string;
      return baseName.toLowerCase().includes(patternStr) ||
             fileName.toLowerCase().includes(patternStr);
    }
  });
}

export async function getSearchTargetFiles(
  rangeMode?: boolean,
  tabsOnlyMode?: boolean,
  includePattern?: string,
  excludePattern?: string
): Promise<vscode.Uri[]> {
  let uris: vscode.Uri[] = [];

  if (rangeMode && vscode.window.activeTextEditor) {
    uris = [vscode.window.activeTextEditor.document.uri];
  } else if (tabsOnlyMode) {
    uris = vscode.window.visibleTextEditors.map(editor => editor.document.uri);
    const uniqueUris = new Map();
    uris.forEach(uri => uniqueUris.set(uri.toString(), uri));
    uris = Array.from(uniqueUris.values());
  } else {
    uris = await vscode.workspace.findFiles(
      '**/*', 
      CONFIG.SEARCH.DEFAULT_EXCLUDE_PATTERN, 
      CONFIG.PERFORMANCE.MAX_FILES
    );

    uris = uris.filter(uri => !isBinaryFile(uri));
    uris = applyUserFilters(uris, includePattern, excludePattern);
  }

  return uris;
}
