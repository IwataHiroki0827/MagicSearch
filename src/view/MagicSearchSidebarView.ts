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
      }
    });
  }

  /**
   * サイドバーWebviewで表示するHTMLを返す
   * @returns HTML文字列
   */
  private getHtml(): string {
    const sidebarHtmlPath = path.join(
      this._extensionUri.fsPath,
      'src',
      'view',
      'html',
      'sidebar.html'
    );
    // mediaディレクトリ配下の画像をWebView用パスに変換
    const replaceOneUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'media', 'ReplaceOne.png')
    );
    const replaceAllUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'media', 'ReplaceAll.png')
    );

    let html = fs.readFileSync(sidebarHtmlPath, 'utf8');
    html = html.replace('data-role="replaceOneImg"', `data-role="replaceOneImg" src="${replaceOneUri}"`);
    html = html.replace('data-role="replaceAllImg"', `data-role="replaceAllImg" src="${replaceAllUri}"`);

    // sidebar.js, sidebar.css のWebView用パスを生成
    const jsUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'src', 'view', 'html', 'sidebar.js')
    );
    const cssUri = this._view?.webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, 'src', 'view', 'html', 'sidebar.css')
    );

    // HTML内のパスを書き換え
    html = html.replace('sidebar.js', jsUri?.toString() ?? 'sidebar.js');
    html = html.replace('sidebar.css', cssUri?.toString() ?? 'sidebar.css');

    return html;
  }
}
