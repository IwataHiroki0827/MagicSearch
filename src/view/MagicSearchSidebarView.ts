import * as vscode from 'vscode';
import * as fs from 'fs';
import { handleGetSelectionRange } from './handlers/handleGetSelectionRange';
import { handleSearch } from './handlers/handleSearch';
import { handleJumpTo } from './handlers/handleJumpTo';
import { handleReplaceOne } from './handlers/handleReplaceOne';
import { handleReplaceAll } from './handlers/handleReplaceAll';
import { handleClearHighlight } from './handlers/handleClearHighlight';
import { 
  resolveHtmlPath, 
  createWebviewUris, 
  replaceHtmlPaths, 
  logPathResolution,
  isDevelopmentEnvironment 
} from '../utils/PathResolver';
import type { WebviewMessage, SearchMessage } from '../types';

/**
 * サイドバーに表示するWebviewビューのプロバイダー
 */
export class MagicSearchSidebarView implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  /**
   * Webviewが作成されたときに呼び出される
   */
  resolveWebviewView(view: vscode.WebviewView): void {
    this._view = view;
    view.webview.options = { enableScripts: true };

    const html = this.generateHtml();
    if (html) {
      view.webview.html = html;
      this.setupMessageHandler(view);
    } else {
      view.webview.html = this.getErrorHtml();
    }
  }

  /**
   * 選択テキストで新しいセクションを追加し、検索を実行する
   */
  public startSearchWithSelection(selectedText: string, color: string): void {
    if (!this._view) {
      console.error('Webview not available');
      return;
    }

    this._view.webview.postMessage({
      command: 'addSectionWithSearch',
      selectedText,
      color
    });
  }

  /**
   * メッセージハンドラーを設定
   */
  private setupMessageHandler(view: vscode.WebviewView): void {
    view.webview.onDidReceiveMessage((msg: WebviewMessage) => {
      console.log('Received message:', JSON.stringify(msg, null, 2));
      
      this.handleMessage(view, msg);
    });
  }

  /**
   * メッセージを処理
   */
  private handleMessage(view: vscode.WebviewView, msg: WebviewMessage): void {
    switch (msg.command) {
      case 'getSelectionRange':
        if (msg.sectionId) {
          handleGetSelectionRange(view, msg.sectionId);
        }
        break;
      case 'search':
        // 型安全性を確保するために検証
        if (this.isSearchMessage(msg)) {
          handleSearch(view, msg);
        } else {
          console.error('Invalid search message:', msg);
        }
        break;
      case 'jumpTo':
        handleJumpTo(view, msg);
        break;
      case 'replaceOne':
        handleReplaceOne(view, msg);
        break;
      case 'replaceAll':
        handleReplaceAll(view, msg);
        break;
      case 'clearHighlight':
        if (msg.sectionId) {
          handleClearHighlight(msg.sectionId);
        }
        break;
      case 'requestStateRestore':
        view.webview.postMessage({
          command: 'restoreState'
        });
        break;
      default:
        console.warn('Unknown message command:', msg.command);
    }
  }

  /**
   * SearchMessage型かどうかを検証
   */
  private isSearchMessage(msg: WebviewMessage): msg is SearchMessage {
    return msg.command === 'search' && 
           typeof msg.text === 'string' && 
           typeof msg.color === 'string' &&
           typeof msg.sectionId === 'string';
  }

  /**
   * HTMLを生成
   */
  private generateHtml(): string | null {
    const pathInfo = resolveHtmlPath(this._extensionUri);
    if (!pathInfo) {
      return null;
    }

    const { path: htmlPath, baseDir } = pathInfo;
    
    try {
      let html = fs.readFileSync(htmlPath, 'utf8');
      const uris = createWebviewUris(this._view?.webview, this._extensionUri, baseDir);
      html = replaceHtmlPaths(html, uris);

      // デバッグログを出力
      logPathResolution(
        htmlPath, 
        baseDir, 
        isDevelopmentEnvironment(this._extensionUri), 
        uris
      );

      return html;
    } catch (error) {
      console.error('Error reading HTML file:', error);
      return null;
    }
  }

  /**
   * エラーHTMLを取得
   */
  private getErrorHtml(): string {
    return `
      <html>
        <body>
          <h1>Error: Unable to load MagicSearch interface</h1>
          <p>Please check the console for more details.</p>
        </body>
      </html>
    `;
  }
}
