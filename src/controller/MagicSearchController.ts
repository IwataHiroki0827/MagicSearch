import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';
import { getSearchTargetFiles, isSupportedScheme, isBinaryFile } from '../utils/FileUtils';
import {
  createSearchRegex,
  searchInText,
  sortSearchMatches,
  findOptimalIndex,
  formatSearchError,
  formatFilePathForDisplay,
  SearchParams
} from '../utils/SearchUtils';
import { DecorationCache } from '../utils/DecorationCache';
import type {
  SectionState,
  SearchMatch,
  SearchOptions,
  ProgressCallback,
  CancellationCheck
} from '../types';

export class MagicSearchController {
  private static sectionStates = new Map<string, SectionState>();
  private static suppressAutoIndexUpdate = false;
  private static searchCancellationTokens = new Map<string, vscode.CancellationTokenSource>();
  private static webviewUpdateCallback?: (sectionId: string, state: SectionState) => void;

  /**
   * Webview更新コールバックを登録
   */
  public static setWebviewUpdateCallback(
    callback: (sectionId: string, state: SectionState) => void
  ): void {
    this.webviewUpdateCallback = callback;
  }

  public static async search(
    sectionId: string,
    query: string,
    direction?: 'up' | 'down',
    color: string = '#ffff00',
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    text?: string,
    baseOffset: number = 0,
    rangeMode?: boolean,
    afterReplace?: boolean,
    replacedIndex?: number,
    replacedPosition?: { line: number; character: number },
    replacedFileName?: string,
    originalTotalMatches?: number,
    includePattern?: string,
    excludePattern?: string,
    tabsOnlyMode?: boolean,
    progressCallback?: ProgressCallback
  ): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !query?.trim()) return;

    const searchOptions: SearchOptions = {
      sectionId,
      query,
      direction,
      color,
      caseSensitive,
      word,
      regex,
      text,
      baseOffset,
      rangeMode,
      afterReplace,
      replacedIndex,
      replacedPosition,
      replacedFileName,
      originalTotalMatches,
      includePattern,
      excludePattern,
      tabsOnlyMode
    };

    try {
      await this.executeSearch(editor, searchOptions, progressCallback);
    } catch (error) {
      this.handleSearchError(sectionId, error);
    }
  }

  private static async executeSearch(
    editor: vscode.TextEditor,
    options: SearchOptions,
    progressCallback?: ProgressCallback
  ): Promise<void> {
    this.cancelSearch(options.sectionId);

    const state = this.initializeSectionState(options.sectionId);
    state.isSearching = true;

    const cancellationTokenSource = new vscode.CancellationTokenSource();
    this.searchCancellationTokens.set(options.sectionId, cancellationTokenSource);

    try {
      const matches = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: `MagicSearch: "${options.query}" を検索中...`,
        cancellable: true
      }, async (progress, token) => {
        const checkCancellation: CancellationCheck = () => {
          if (token.isCancellationRequested || cancellationTokenSource.token.isCancellationRequested) {
            throw new vscode.CancellationError();
          }
        };

        return await this.performSearch(
          options,
          editor.document,
          checkCancellation,
          (processed, total) => {
            progress.report({
              message: `${processed}/${total} ファイル処理済み`,
              increment: total > 0 ? (100 / total) : 0
            });
            progressCallback?.(processed, total);
          }
        );
      });

      await this.handleSearchResults(state, matches, options, editor);

    } finally {
      state.isSearching = false;
      this.searchCancellationTokens.delete(options.sectionId);
    }
  }

  private static async performSearch(
    options: SearchOptions,
    document: vscode.TextDocument,
    checkCancellation: CancellationCheck,
    progressCallback?: ProgressCallback
  ): Promise<SearchMatch[]> {
    const searchText = options.text ?? document.getText();

    const uris = await getSearchTargetFiles(
      options.rangeMode,
      options.tabsOnlyMode,
      options.includePattern,
      options.excludePattern
    );

    const regex = createSearchRegex({
      query: options.query,
      caseSensitive: options.caseSensitive,
      word: options.word,
      regex: options.regex
    });

    if (!regex) {
      throw new Error('Invalid regular expression');
    }

    const allMatches = await this.searchInBatches(
      uris,
      regex,
      options,
      searchText,
      document,
      checkCancellation,
      progressCallback
    );

    return sortSearchMatches(allMatches);
  }

  private static async searchInBatches(
    uris: vscode.Uri[],
    regex: RegExp,
    options: SearchOptions,
    searchText: string,
    document: vscode.TextDocument,
    checkCancellation: CancellationCheck,
    progressCallback?: ProgressCallback
  ): Promise<SearchMatch[]> {
    const result: SearchMatch[] = [];
    const totalFiles = uris.length;
    let processedFiles = 0;

    for (let i = 0; i < uris.length; i += CONFIG.PERFORMANCE.BATCH_SIZE) {
      checkCancellation();

      const batch = uris.slice(i, i + CONFIG.PERFORMANCE.BATCH_SIZE);
      const batchPromises = batch.map(uri => this.searchInFile(uri, regex, options, searchText, document));

      const batchResults = await Promise.all(batchPromises);

      for (const fileMatches of batchResults) {
        result.push(...fileMatches);
      }

      processedFiles += batch.length;
      progressCallback?.(processedFiles, totalFiles);

      if (i % (CONFIG.PERFORMANCE.BATCH_SIZE * 2) === 0) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }

    return result;
  }

  private static async searchInFile(
    uri: vscode.Uri,
    regex: RegExp,
    options: SearchOptions,
    searchText: string,
    originalDocument: vscode.TextDocument
  ): Promise<SearchMatch[]> {
    try {
      if (!isSupportedScheme(uri) || isBinaryFile(uri)) {
        return [];
      }

      const doc = await vscode.workspace.openTextDocument(uri);
      let text = doc.getText();
      let baseOffset = 0;

      if (options.rangeMode && searchText && options.baseOffset !== undefined && options.baseOffset >= 0 && doc === originalDocument) {
        text = searchText;
        baseOffset = options.baseOffset;
      }

      return searchInText(text, regex, doc, baseOffset);
    } catch (error) {
      console.warn('Error processing file:', uri.toString(), error);
      return [];
    }
  }

  private static async handleSearchResults(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor
  ): Promise<void> {
    state.matchPositions = matches;

    // 検索パラメータを保存（再検索用）
    state.searchParams = {
      query: options.query,
      caseSensitive: options.caseSensitive,
      word: options.word,
      regex: options.regex
    };

    if (matches.length === 0) {
      state.currentIndex = 0;
      return;
    }

    const newIndex = this.calculateOptimalIndex(state, matches, options, editor);
    state.currentIndex = Math.max(0, Math.min(newIndex, matches.length - 1));

    setImmediate(() => {
      this.applyHighlightToAllEditors(options.color!, state);
    });

    if (options.direction === 'up' || options.direction === 'down') {
      await this.selectAndDecorate(editor, options.color!, state);
    }
  }

  private static calculateOptimalIndex(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor
  ): number {
    if (options.afterReplace && options.replacedIndex !== undefined && options.replacedPosition && options.replacedFileName) {
      const index = matches.findIndex(m => {
        if (m.fileName !== options.replacedFileName) return m.fileName > options.replacedFileName!;
        if (m.range.start.line !== options.replacedPosition!.line) return m.range.start.line > options.replacedPosition!.line;
        return m.range.start.character > options.replacedPosition!.character;
      });
      return index === -1 ? 0 : index;
    }

    return findOptimalIndex(
      matches,
      options.direction,
      state.currentIndex,
      editor.selection.active,
      editor.document.fileName
    );
  }

  private static initializeSectionState(sectionId: string): SectionState {
    if (!this.sectionStates.has(sectionId)) {
      this.sectionStates.set(sectionId, {
        sectionId,
        matchPositions: [],
        currentIndex: 0,
        isSearching: false
      });
    }
    return this.sectionStates.get(sectionId)!;
  }

  private static handleSearchError(sectionId: string, error: unknown): void {
    const errorMessage = formatSearchError(error);

    if (error instanceof vscode.CancellationError) {
      console.log('Search cancelled');
    } else {
      console.error('Search error:', error);
      vscode.window.showErrorMessage(`検索エラー: ${errorMessage}`);
    }

    const state = this.sectionStates.get(sectionId);
    if (state) {
      state.isSearching = false;
    }
  }

  public static cancelSearch(sectionId: string): void {
    const cancellationTokenSource = this.searchCancellationTokens.get(sectionId);
    if (cancellationTokenSource) {
      cancellationTokenSource.cancel();
      this.searchCancellationTokens.delete(sectionId);
    }

    const state = this.sectionStates.get(sectionId);
    if (state) {
      state.isSearching = false;
    }
  }

  public static isSearching(sectionId: string): boolean {
    const state = this.sectionStates.get(sectionId);
    return state?.isSearching ?? false;
  }

  public static applyHighlightToAllEditors(color: string, state: SectionState): void {
    // 色が変更された場合、古いデコレーションをクリア（disposeはDecorationCacheが行う）
    if (state.color !== color && state.highlightDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, []);
        }
      });
    }

    // セクションIDごとにデコレーションを取得または作成（色変更時は自動的に再作成）
    state.highlightDecoration = DecorationCache.getOrCreateHighlightDecoration(state.sectionId, color);
    state.color = color;

    vscode.window.visibleTextEditors.forEach(editor => {
      const fileName = editor.document.fileName;
      const ranges = state.matchPositions
        .filter(m => m.fileName === fileName)
        .map(m => m.range);

      if (ranges.length > 0 && state.highlightDecoration) {
        editor.setDecorations(state.highlightDecoration, ranges);
      }
    });
  }

  public static async selectAndDecorate(editor: vscode.TextEditor, color: string, state: SectionState): Promise<void> {
    const currentMatch = state.matchPositions[state.currentIndex];
    if (!currentMatch) return;

    if (editor.document.fileName !== currentMatch.fileName) {
      this.suppressAutoIndexUpdate = true;
      const doc = await vscode.workspace.openTextDocument(currentMatch.fileName);
      editor = await vscode.window.showTextDocument(doc, { preview: false });

      setTimeout(() => {
        this.suppressAutoIndexUpdate = false;
      }, CONFIG.UI.INDEX_UPDATE_SUPPRESS_TIME);
    }

    // 古いデコレーションをクリア
    if (state.currentDecoration) {
      vscode.window.visibleTextEditors.forEach(ed => {
        ed.setDecorations(state.currentDecoration!, []);
      });
    }

    // セクションIDごとにデコレーションを取得または作成
    state.currentDecoration = DecorationCache.getOrCreateCurrentDecoration(state.sectionId, color);

    const currentRange = currentMatch.range;
    editor.selection = new vscode.Selection(currentRange.start, currentRange.end);
    editor.revealRange(currentRange, vscode.TextEditorRevealType.InCenter);

    vscode.window.visibleTextEditors.forEach(ed => {
      if (ed.document.fileName === currentMatch.fileName && state.currentDecoration) {
        ed.setDecorations(state.currentDecoration, [currentRange]);
      }
    });
  }

  public static isSuppressAutoIndexUpdate(): boolean {
    return this.suppressAutoIndexUpdate;
  }

  public static getSectionState(sectionId: string): SectionState | undefined {
    return this.sectionStates.get(sectionId);
  }

  public static getAllSectionStates(): Map<string, SectionState> {
    return this.sectionStates;
  }

  public static async jumpTo(sectionId: string, index: number, color: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;

    const state = this.getSectionState(sectionId);
    if (!state || !state.matchPositions[index]) return;

    state.currentIndex = index;
    await this.selectAndDecorate(editor, color, state);
  }

  public static clearHighlight(sectionId: string, deleteState: boolean = true): void {
    const state = this.sectionStates.get(sectionId);
    if (!state) return;

    if (state.highlightDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, []);
        }
      });
    }

    if (state.currentDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.currentDecoration) {
          editor.setDecorations(state.currentDecoration, []);
        }
      });
    }

    // マッチ0件時はハイライトクリアのみで状態を保持（リアルタイム検索のため）
    if (deleteState) {
      // セクション削除時はDecorationCacheからも削除してdispose
      DecorationCache.removeSection(sectionId);
      this.sectionStates.delete(sectionId);
    } else {
      // 状態は保持するが、マッチ位置はクリア
      state.matchPositions = [];
      state.currentIndex = 0;
    }
  }

  public static applyExistingHighlights(editor: vscode.TextEditor): void {
    for (const [, state] of this.sectionStates) {
      if (state.highlightDecoration && state.matchPositions) {
        const fileName = editor.document.fileName;
        const ranges = state.matchPositions
          .filter(m => m.fileName === fileName)
          .map(m => m.range);

        if (ranges.length > 0 && state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, ranges);
        }

        if (state.currentDecoration && state.matchPositions[state.currentIndex]) {
          const currentMatch = state.matchPositions[state.currentIndex];
          if (currentMatch.fileName === fileName && state.currentDecoration) {
            editor.setDecorations(state.currentDecoration, [currentMatch.range]);
          }
        }
      }
    }
  }

  /**
   * 特定ファイル内の検索を再実行
   */
  public static async reSearchInFile(
    sectionId: string,
    document: vscode.TextDocument
  ): Promise<void> {
    const state = this.getSectionState(sectionId);
    if (!state || state.isSearching) {
      return;
    }

    // 検索パラメータがない場合はスキップ（初回検索前）
    if (!state.searchParams) {
      return;
    }

    const fileName = document.fileName;
    const oldMatches = state.matchPositions.filter(m => m.fileName === fileName);

    console.log(`[reSearchInFile] Re-searching in ${fileName} for section ${sectionId}`);

    const searchQuery = this.extractQueryFromState(state);

    if (!searchQuery) {
      console.warn(`[reSearchInFile] Cannot extract search query for section ${sectionId}`);
      return;
    }

    try {
      // ファイル内のマッチを再検索
      const regex = createSearchRegex(searchQuery);
      if (!regex) {
        return;
      }

      const text = document.getText();
      const newFileMatches = searchInText(text, regex, document, 0);

      // 他のファイルのマッチと結合
      const otherMatches = state.matchPositions.filter(m => m.fileName !== fileName);
      state.matchPositions = [...otherMatches, ...newFileMatches];

      // ソート
      state.matchPositions = sortSearchMatches(state.matchPositions);

      // 現在のインデックスを調整
      if (state.matchPositions.length > 0) {
        state.currentIndex = Math.min(state.currentIndex, state.matchPositions.length - 1);
      } else {
        state.currentIndex = 0;
      }

      // ハイライトを再適用
      if (state.color) {
        this.applyHighlightToAllEditors(state.color, state);
      }

      console.log(
        `[reSearchInFile] Updated ${fileName}: ${oldMatches.length} -> ${newFileMatches.length} matches`
      );

      // Webviewに通知（マッチ数が変化した場合のみ）
      if (oldMatches.length !== newFileMatches.length && this.webviewUpdateCallback) {
        this.webviewUpdateCallback(sectionId, state);
      }
    } catch (error) {
      console.error(`[reSearchInFile] Error re-searching in ${fileName}:`, error);
    }
  }

  /**
   * セクション状態から検索クエリを抽出
   */
  private static extractQueryFromState(state: SectionState): SearchParams | null {
    if (!state.searchParams) {
      return null;
    }

    return {
      query: state.searchParams.query,
      caseSensitive: state.searchParams.caseSensitive,
      word: state.searchParams.word,
      regex: state.searchParams.regex
    };
  }
}
