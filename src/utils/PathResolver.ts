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
  
  // 本番環境では dist/src を使用、開発環境では src を使用
  if (isDevelopment) {
    return 'src';
  } else {
    // 本番環境：パッケージ化されている場合
    const distSrcPath = path.join(extensionUri.fsPath, 'dist', 'src', 'view', 'html', 'sidebar.html');
    if (fs.existsSync(distSrcPath)) {
      return 'dist/src';
    }
    
    // フォールバック：distディレクトリ直下
    const distPath = path.join(extensionUri.fsPath, 'dist', 'view', 'html', 'sidebar.html');
    if (fs.existsSync(distPath)) {
      return 'dist';
    }
    
    // 最後のフォールバック
    return 'dist/src';
  }
}

/**
 * フォールバックディレクトリを取得
 */
export function getFallbackDirectory(extensionUri: vscode.Uri): string {
  const isDevelopment = isDevelopmentEnvironment(extensionUri);
  
  if (isDevelopment) {
    // 開発環境のフォールバック
    return 'dist/src';
  } else {
    // 本番環境のフォールバック
    const srcPath = path.join(extensionUri.fsPath, 'src', 'view', 'html', 'sidebar.html');
    if (fs.existsSync(srcPath)) {
      return 'src';
    }
    return 'dist';
  }
}

/**
 * HTMLファイルパスを解決
 */
export function resolveHtmlPath(extensionUri: vscode.Uri): { path: string; baseDir: string } | null {
  const isDevelopment = isDevelopmentEnvironment(extensionUri);
  
  console.log(`Environment: ${isDevelopment ? 'Development' : 'Production'}`);
  
  // 試行する候補パス（優先順）
  const candidates = isDevelopment 
    ? [
        { dir: 'src', path: path.join(extensionUri.fsPath, 'src', 'view', 'html', 'sidebar.html') },
        { dir: 'dist/src', path: path.join(extensionUri.fsPath, 'dist', 'src', 'view', 'html', 'sidebar.html') }
      ]
    : [
        { dir: 'dist/src', path: path.join(extensionUri.fsPath, 'dist', 'src', 'view', 'html', 'sidebar.html') },
        { dir: 'src', path: path.join(extensionUri.fsPath, 'src', 'view', 'html', 'sidebar.html') },
        { dir: 'dist', path: path.join(extensionUri.fsPath, 'dist', 'view', 'html', 'sidebar.html') }
      ];

  for (const candidate of candidates) {
    console.log(`Trying: ${candidate.path}`);
    if (fs.existsSync(candidate.path)) {
      console.log(`Found HTML file at: ${candidate.path}`);
      return { path: candidate.path, baseDir: candidate.dir };
    }
  }

  console.error(`HTML file not found. Tried:`);
  candidates.forEach(c => console.error(`- ${c.path}`));
  return null;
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
    searchCache: createUri(path.join(baseDir, 'view', 'html', 'modules', 'searchCache.js').replace(/\\/g, '/')),
    stateManager: createUri(path.join(baseDir, 'view', 'html', 'modules', 'stateManager.js').replace(/\\/g, '/')),
    searchHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'searchHandlers.js').replace(/\\/g, '/')),
    eventHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'eventHandlers.js').replace(/\\/g, '/')),
    messageHandlers: createUri(path.join(baseDir, 'view', 'html', 'modules', 'messageHandlers.js').replace(/\\/g, '/')),
    sidebarMain: createUri(path.join(baseDir, 'view', 'html', 'sidebar_main.js').replace(/\\/g, '/')),

    // CSS
    css: createUri(path.join(baseDir, 'view', 'html', 'sidebar.css').replace(/\\/g, '/')),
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
