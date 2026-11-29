import * as vscode from 'vscode';
import * as fs from 'fs';
import { handleGetSelectionRange } from './handlers/handleGetSelectionRange';
import { handleSearch } from './handlers/handleSearch';
import { handleJumpTo } from './handlers/handleJumpTo';
import { handleReplaceOne } from './handlers/handleReplaceOne';
import { handleReplaceAll } from './handlers/handleReplaceAll';
import { handleClearHighlight } from './handlers/handleClearHighlight';
import { MagicSearchController } from '../controller/MagicSearchController';
import {
  resolveHtmlPath,
  createWebviewUris,
  replaceHtmlPaths,
  logPathResolution,
  isDevelopmentEnvironment
} from '../utils/PathResolver';
import type { WebviewMessage, SearchMessage, SectionState } from '../types';

export class MagicSearchSidebarView implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;
  private _webviewReady: boolean = false;
  private _pendingSearch?: { selectedText: string; color: string };

  constructor(private readonly _extensionUri: vscode.Uri) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this._view = view;
    // Webview を作り直すたびに、スクリプトの準備が終わるまで送らない
    this._webviewReady = false;
    view.webview.options = { enableScripts: true };

    // 可視性変更の監視
    view.onDidChangeVisibility(() => {
      if (!view.visible) {
        console.log('Webview became invisible, resetting ready flag');
        this._webviewReady = false;
      }
    });

    const html = this.generateHtml();
    if (html) {
      view.webview.html = html;
      this.setupMessageHandler(view);
      this.setupWebviewUpdateCallback(view);
    } else {
      view.webview.html = this.getErrorHtml();
    }
  }

  public startSearchWithSelection(selectedText: string, color: string): void {
    // サイドバーを一度も開いていないと _view がまだ無い。捨てずに預かり、
    // サイドバーが開いて webviewReady が届いたら送る
    if (!this._view || !this._webviewReady) {
      this._pendingSearch = { selectedText, color };
      return;
    }
    this.sendSearchMessage(selectedText, color);
  }

  private sendSearchMessage(selectedText: string, color: string): void {
    this._view?.webview.postMessage({
      command: 'addSectionWithSearch',
      selectedText,
      color
    });
  }

  private setupMessageHandler(view: vscode.WebviewView): void {
    view.webview.onDidReceiveMessage((msg: WebviewMessage) => {
      console.log('Received message:', JSON.stringify(msg, null, 2));
      
      this.handleMessage(view, msg);
    });
  }

  private handleMessage(view: vscode.WebviewView, msg: WebviewMessage): void {
    switch (msg.command) {
      case 'getSelectionRange':
        if (msg.sectionId) {
          handleGetSelectionRange(view, msg.sectionId);
        }
        break;
      case 'search':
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
      case 'webviewReady':
        console.log('Webview ready signal received');
        this._webviewReady = true;
        if (this._pendingSearch) {
          const { selectedText, color } = this._pendingSearch;
          this._pendingSearch = undefined;
          this.sendSearchMessage(selectedText, color);
        }
        break;
      default:
        console.warn('Unknown message command:', msg.command);
    }
  }

  private isSearchMessage(msg: WebviewMessage): msg is SearchMessage {
    return msg.command === 'search' && 
           typeof msg.text === 'string' && 
           typeof msg.color === 'string' &&
           typeof msg.sectionId === 'string';
  }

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

  private setupWebviewUpdateCallback(view: vscode.WebviewView): void {
    MagicSearchController.setWebviewUpdateCallback(
      async (sectionId: string, state: SectionState) => {
        await this.sendIncrementalUpdate(view, sectionId, state);
      }
    );
  }

  private async sendIncrementalUpdate(
    view: vscode.WebviewView,
    sectionId: string,
    state: SectionState
  ): Promise<void> {
    if (!state.matchPositions || state.matchPositions.length === 0) {
      view.webview.postMessage({
        command: 'updateResults',
        sectionId,
        totalMatches: 0,
        currentIndex: 0
      });
      return;
    }

    // 行テキストを取得（メモリ効率のため必要な行のみ）
    const lines = await this.getLineTexts(state.matchPositions);

    view.webview.postMessage({
      command: 'updateResults',
      sectionId,
      totalMatches: state.matchPositions.length,
      currentIndex: state.currentIndex,
      matches: state.matchPositions.map(m => ({
        fileName: m.fileName,
        line: m.range.start.line,
        start: m.range.start.character,
        end: m.range.end.character
      })),
      lines
    });
  }

  private async getLineTexts(matches: any[]): Promise<string[]> {
    const lines: string[] = [];
    const documentCache = new Map<string, vscode.TextDocument>();

    for (const match of matches) {
      if (!match?.fileName || !match.range) {
        lines.push('');
        continue;
      }

      try {
        // ドキュメントをキャッシュから取得または開く
        let doc = documentCache.get(match.fileName);
        if (!doc) {
          doc = await vscode.workspace.openTextDocument(match.fileName);
          documentCache.set(match.fileName, doc);
        }

        const lineNum = match.range.start.line;
        if (lineNum >= 0 && lineNum < doc.lineCount) {
          lines.push(doc.lineAt(lineNum).text);
        } else {
          lines.push('');
        }
      } catch {
        lines.push('');
      }
    }

    return lines;
  }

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
