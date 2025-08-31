import * as vscode from 'vscode';

// 外部ファイル
import { handleGetSelectionRange } from './handlers/handleGetSelectionRange';
import { handleSearch } from './handlers/handleSearch';
import { handleJumpTo } from './handlers/handleJumpTo';
import { handleReplaceOne } from './handlers/handleReplaceOne';
import { handleReplaceAll } from './handlers/handleReplaceAll';
import { handleClearHighlight } from './handlers/handleClearHighlight';

// ライブラリ
import * as fs from 'fs';
import * as path from 'path';

/**
 * サイドバーに表示するWebviewビューのプロバイダー
 */
export class MagicSearchSidebarView implements vscode.WebviewViewProvider {
  // 現在のWebviewViewインスタンス（必要に応じて参照）
  private _view?: vscode.WebviewView;

  // 拡張機能のURI（HTMLやスクリプトのパス解決に使用）
  constructor(private readonly _extensionUri: vscode.Uri) {}

  //Webviewがコールされたときに呼ばれる
  resolveWebviewView(view: vscode.WebviewView): void {
    this._view = view;

    view.webview.options = { enableScripts: true };

    const html = this.getHtml();
    view.webview.html = html;

    view.webview.onDidReceiveMessage((msg) => {
      console.log('Received message:', JSON.stringify(msg, null, 2));
      switch (msg.command) {
        case 'getSelectionRange':
          // 必ずsectionIdを含めて返す
          handleGetSelectionRange(view, msg.sectionId);
          break;
        case 'search':
          handleSearch(view, msg); // msg.sectionIdを含めて処理
          break;
        case 'jumpTo':
          handleJumpTo(view, msg); // msg.sectionIdを含めて処理
          break;
        case 'replaceOne':
          handleReplaceOne(view, msg); // msg.sectionIdを含めて処理
          break;
        case 'replaceAll':
          handleReplaceAll(view, msg); // msg.sectionIdを含めて処理
          break;
        case 'clearHighlight':
          handleClearHighlight(msg.sectionId);
          break;
        case 'requestStateRestore':
          // Webview側からの状態復元要求
          view.webview.postMessage({
            command: 'restoreState'
          });
          break;
      }
    });
  }

  /**
   * 選択テキストで新しいセクションを追加し、検索を実行する
   */
  public startSearchWithSelection(selectedText: string, color: string) {
    if (!this._view) {
      console.error('Webview not available');
      return;
    }

    // Webviewに選択テキストで新しいセクションを追加するメッセージを送信
    this._view.webview.postMessage({
      command: 'addSectionWithSearch',
      selectedText: selectedText,
      color: color
    });
  }

  /**
   * サイドバーWebviewで表示するHTMLを返す
   * @returns HTML文字列
   */
  private getHtml(): string {
    // デバッグ時は src、パッケージ後は dist を参照
    // srcディレクトリが存在し、かつsrc/extension.tsが存在する場合は開発環境
    const srcExists = fs.existsSync(path.join(this._extensionUri.fsPath, 'src'));
    const srcExtensionExists = fs.existsSync(path.join(this._extensionUri.fsPath, 'src', 'extension.ts'));
    const isDevelopment = srcExists && srcExtensionExists;

    // フォールバック設定：プライマリでダメならセカンダリを試す
    const primaryDir = isDevelopment ? 'src' : 'dist/src';
    const fallbackDir = isDevelopment ? 'dist/src' : 'src';

    // プライマリパスを試す
    let sidebarHtmlPath = path.join(this._extensionUri.fsPath, primaryDir, 'view', 'html', 'sidebar.html');
    let baseDir = primaryDir;

    // プライマリが存在しない場合はフォールバックを試す
    if (!fs.existsSync(sidebarHtmlPath)) {
      sidebarHtmlPath = path.join(this._extensionUri.fsPath, fallbackDir, 'view', 'html', 'sidebar.html');
      baseDir = fallbackDir;
    }

    // HTMLファイルの存在を確認
    if (!fs.existsSync(sidebarHtmlPath)) {
      console.error(`HTML file not found: ${sidebarHtmlPath}`);
      console.log(`Trying development mode: ${isDevelopment}`);
      console.log(`Primary directory: ${primaryDir}`);
      console.log(`Fallback directory: ${fallbackDir}`);
      console.log(`Final base directory: ${baseDir}`);
      return '<html><body><h1>Error: HTML file not found</h1></body></html>';
    }

    console.log(`Loading HTML from: ${sidebarHtmlPath}`);
    console.log(`Development mode: ${isDevelopment}`);
    console.log(`Base directory: ${baseDir}`);

    // mediaディレクトリ配下の画像をWebView用パスに変換
    // mediaディレクトリは常にルートの'media'にある
    const replaceOneUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'media', 'ReplaceOne.png')
    );
    const replaceAllUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'media', 'ReplaceAll.png')
    );

    let html = fs.readFileSync(sidebarHtmlPath, 'utf8');
    html = html.replace('data-role="replaceOneImg"', `data-role="replaceOneImg" src="${replaceOneUri}"`);
    html = html.replace('data-role="replaceAllImg"', `data-role="replaceAllImg" src="${replaceAllUri}"`);

    // ★ モジュールファイルのWebView用パスを生成
    const searchCacheUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'modules', 'searchCache.js')
    );
    const stateManagerUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'modules', 'stateManager.js')
    );
    const searchHandlersUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'modules', 'searchHandlers.js')
    );
    const eventHandlersUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'modules', 'eventHandlers.js')
    );
    const messageHandlersUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'modules', 'messageHandlers.js')
    );
    const sidebarMainUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'sidebar_main.js')
    );
    const cssUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, baseDir, 'view', 'html', 'sidebar.css')
    );

    // ★ HTML内のパスを書き換え（モジュールファイル対応）
    html = html.replace('modules/searchCache.js', searchCacheUri?.toString() ?? 'modules/searchCache.js');
    html = html.replace('modules/stateManager.js', stateManagerUri?.toString() ?? 'modules/stateManager.js');
    html = html.replace('modules/searchHandlers.js', searchHandlersUri?.toString() ?? 'modules/searchHandlers.js');
    html = html.replace('modules/eventHandlers.js', eventHandlersUri?.toString() ?? 'modules/eventHandlers.js');
    html = html.replace('modules/messageHandlers.js', messageHandlersUri?.toString() ?? 'modules/messageHandlers.js');
    html = html.replace('sidebar_main.js', sidebarMainUri?.toString() ?? 'sidebar_main.js');
    html = html.replace('sidebar.css', cssUri?.toString() ?? 'sidebar.css');

    console.log(`★ Module URIs:`);
    console.log(`SearchCache: ${searchCacheUri?.toString()}`);
    console.log(`StateManager: ${stateManagerUri?.toString()}`);
    console.log(`SearchHandlers: ${searchHandlersUri?.toString()}`);
    console.log(`EventHandlers: ${eventHandlersUri?.toString()}`);
    console.log(`MessageHandlers: ${messageHandlersUri?.toString()}`);
    console.log(`SidebarMain: ${sidebarMainUri?.toString()}`);
    console.log(`CSS: ${cssUri?.toString()}`);

    return html;
  }
}
