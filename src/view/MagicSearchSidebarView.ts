import * as vscode from 'vscode';
import * as fs from 'fs';
import { handleGetSelectionRange } from './handlers/handleGetSelectionRange';
import { handleSearch } from './handlers/handleSearch';
import { handleJumpTo } from './handlers/handleJumpTo';
import { handleReplaceOne } from './handlers/handleReplaceOne';
import { handleReplaceAll } from './handlers/handleReplaceAll';
import { handleClearHighlight } from './handlers/handleClearHighlight';
import { MagicSearchController } from '../controller/MagicSearchController';
import { CONFIG } from '../constants/Config';
import { getLineTexts } from '../utils/SearchUtils';
import { resolveHtmlPath, renderWebviewHtml } from '../utils/PathResolver';
import { isJumpToMessage, isReplaceMessage } from '../types';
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
    // 読み込めるのは拡張の中のファイルだけ(既定ではワークスペースのファイルも読める)
    view.webview.options = { enableScripts: true, localResourceRoots: [this._extensionUri] };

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
        if (isJumpToMessage(msg)) {
          handleJumpTo(view, msg);
        }
        break;
      case 'replaceOne':
        if (isReplaceMessage(msg)) {
          handleReplaceOne(view, msg);
        }
        break;
      case 'replaceAll':
        if (isReplaceMessage(msg)) {
          handleReplaceAll(view, msg);
        }
        break;
      case 'clearHighlight':
        if (msg.sectionId) {
          handleClearHighlight(msg.sectionId);
        }
        break;
      case 'webviewReady':
        console.log('Webview ready signal received');
        this._webviewReady = true;
        // 画面に無いセクション(Webview を作り直したときに保存した状態が失われた等)のハイライトは、
        // 画面から消す手段が無いので、ここで消す
        if (Array.isArray(msg.sectionIds)) {
          MagicSearchController.clearSectionsExcept(msg.sectionIds.filter((id: unknown) => typeof id === 'string'));
        }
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
      const html = fs.readFileSync(htmlPath, 'utf8');
      if (!this._view) {
        return null;
      }
      return renderWebviewHtml(html, this._view.webview, this._extensionUri, baseDir);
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
    // 編集でずれた範囲を画面側にも知らせる(次の検索で古い範囲を送らせない)
    MagicSearchController.setRangeChangeCallback((sectionId, range) => {
      view.webview.postMessage({
        command: 'rangeChanged',
        sectionId,
        rangeStart: range.start,
        rangeEnd: range.end,
        rangeFileName: range.fileName
      });
    });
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
    const lines = await getLineTexts(state.matchPositions);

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
      lines,
      truncated: !!state.truncated,
      limit: CONFIG.PERFORMANCE.MAX_RESULTS
    });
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
