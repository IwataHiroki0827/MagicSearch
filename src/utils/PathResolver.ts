import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/**
 * パス解決関連のユーティリティ関数
 */

/**
 * 開発環境かどうかを判定
 */
export function isDevelopmentEnvironment(extensionUri: vscode.Uri): boolean {
  const srcExists = fs.existsSync(path.join(extensionUri.fsPath, 'src'));
  const srcExtensionExists = fs.existsSync(path.join(extensionUri.fsPath, 'src', 'extension.ts'));
  return srcExists && srcExtensionExists;
}

/**
 * 適切なベースディレクトリを取得
 */
export function getBaseDirectory(extensionUri: vscode.Uri): string {
  const isDevelopment = isDevelopmentEnvironment(extensionUri);
  return isDevelopment ? 'src' : 'dist/src';
}

/**
 * フォールバックディレクトリを取得
 */
export function getFallbackDirectory(extensionUri: vscode.Uri): string {
  const isDevelopment = isDevelopmentEnvironment(extensionUri);
  return isDevelopment ? 'dist/src' : 'src';
}

/**
 * HTMLファイルパスを解決
 */
export function resolveHtmlPath(extensionUri: vscode.Uri): { path: string; baseDir: string } | null {
  const primaryDir = getBaseDirectory(extensionUri);
  const fallbackDir = getFallbackDirectory(extensionUri);

  // プライマリパスを試す
  let htmlPath = path.join(extensionUri.fsPath, primaryDir, 'view', 'html', 'sidebar.html');
  let baseDir = primaryDir;

  if (!fs.existsSync(htmlPath)) {
    htmlPath = path.join(extensionUri.fsPath, fallbackDir, 'view', 'html', 'sidebar.html');
    baseDir = fallbackDir;
  }

  if (!fs.existsSync(htmlPath)) {
    console.error(`HTML file not found: ${htmlPath}`);
    return null;
  }

  return { path: htmlPath, baseDir };
}

/**
 * WebView用URIを生成するヘルパー
 */
export function createWebviewUris(
  webview: vscode.Webview | undefined,
  extensionUri: vscode.Uri,
  baseDir: string
) {
  if (!webview) return {};

  const createUri = (relativePath: string) => 
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, relativePath));

  return {
    // メディアファイル
    replaceOneImg: createUri('media/ReplaceOne.png'),
    replaceAllImg: createUri('media/ReplaceAll.png'),

    // JavaScript モジュール
    searchCache: createUri(path.join(baseDir, 'view', 'html', 'modules', 'searchCache.js')),
    stateManager: createUri(path.join(baseDir, 'view', 'html', 'modules', 'stateManager.js')),
    searchHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'searchHandlers.js')),
    eventHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'eventHandlers.js')),
    messageHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'messageHandlers.js')),
    sidebarMain: createUri(path.join(baseDir, 'view', 'html', 'sidebar_main.js')),

    // CSS
    css: createUri(path.join(baseDir, 'view', 'html', 'sidebar.css')),
  };
}

/**
 * HTML内のパスを置換
 */
export function replaceHtmlPaths(html: string, uris: Record<string, vscode.Uri | undefined>): string {
  return html
    .replace('data-role="replaceOneImg"', `data-role="replaceOneImg" src="${uris.replaceOneImg}"`)
    .replace('data-role="replaceAllImg"', `data-role="replaceAllImg" src="${uris.replaceAllImg}"`)
    .replace('modules/searchCache.js', uris.searchCache?.toString() ?? 'modules/searchCache.js')
    .replace('modules/stateManager.js', uris.stateManager?.toString() ?? 'modules/stateManager.js')
    .replace('modules/searchHandlers.js', uris.searchHandlers?.toString() ?? 'modules/searchHandlers.js')
    .replace('modules/eventHandlers.js', uris.eventHandlers?.toString() ?? 'modules/eventHandlers.js')
    .replace('modules/messageHandlers.js', uris.messageHandlers?.toString() ?? 'modules/messageHandlers.js')
    .replace('sidebar_main.js', uris.sidebarMain?.toString() ?? 'sidebar_main.js')
    .replace('sidebar.css', uris.css?.toString() ?? 'sidebar.css');
}

/**
 * デバッグログを出力
 */
export function logPathResolution(
  htmlPath: string,
  baseDir: string,
  isDevelopment: boolean,
  uris: Record<string, vscode.Uri | undefined>
): void {
  console.log(`Loading HTML from: ${htmlPath}`);
  console.log(`Development mode: ${isDevelopment}`);
  console.log(`Base directory: ${baseDir}`);
  console.log('Module URIs:', {
    SearchCache: uris.searchCache?.toString(),
    StateManager: uris.stateManager?.toString(),
    SearchHandlers: uris.searchHandlers?.toString(),
    EventHandlers: uris.eventHandlers?.toString(),
    MessageHandlers: uris.messageHandlers?.toString(),
    SidebarMain: uris.sidebarMain?.toString(),
    CSS: uris.css?.toString(),
  });
}
