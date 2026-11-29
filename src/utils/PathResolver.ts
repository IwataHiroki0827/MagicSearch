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
 * sidebar.html の中の相対パス(スクリプト・CSS・画像)を Webview の URI に置き換え、
 * Content-Security-Policy を入れる。スクリプトは拡張の中のファイルだけを許す(インラインのスクリプトは使わない)。
 */
export function renderWebviewHtml(
  html: string,
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  baseDir: string
): string {
  const htmlBase = vscode.Uri.joinPath(extensionUri, ...baseDir.split('/'), 'view', 'html');
  const toUri = (base: vscode.Uri, rel: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(base, ...rel.split('/'))).toString();

  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    // style 属性(style="display:none" など)のため 'unsafe-inline' を許す
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src ${webview.cspSource}`,
    `font-src ${webview.cspSource}`,
  ].join('; ');

  return html
    .replace(/(src|href)="((?:modules\/)?[\w.-]+\.(?:js|css))"/g, (_m, attr, rel) => `${attr}="${toUri(htmlBase, rel)}"`)
    .replace(/data-role="(replaceOneImg|replaceAllImg)"/g, (_m, role) => {
      const file = role === 'replaceOneImg' ? 'ReplaceOne.png' : 'ReplaceAll.png';
      return `data-role="${role}" src="${toUri(vscode.Uri.joinPath(extensionUri, 'media'), file)}"`;
    })
    .replace(/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}">`);
}
