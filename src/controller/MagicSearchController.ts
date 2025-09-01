import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';
import { getSearchTargetFiles, isSupportedScheme, isBinaryFile } from '../utils/FileUtils';
import { 
  createSearchRegex, 
  searchInText, 
  sortSearchMatches, 
  findOptimalIndex,
  formatSearchError,
  formatFilePathForDisplay
} from '../utils/SearchUtils';
import type { 
  SectionState, 
  SearchMatch, 
  SearchOptions, 
  ProgressCallback, 
  CancellationCheck 
} from '../types';

/**
 * 検索処理を担当するコントローラークラス（リファクタリング版）
 */
export class MagicSearchController {
  private static sectionStates = new Map<string, SectionState>();
  private static suppressAutoIndexUpdate = false;
  private static searchCancellationTokens = new Map<string, vscode.CancellationTokenSource>();

  /**
   * メインの検索処理
   */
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

  /**
   * 検索を実行
   */
  private static async executeSearch(
    editor: vscode.TextEditor,
    options: SearchOptions,
    progressCallback?: ProgressCallback
  ): Promise<void> {
    // 既存の検索をキャンセル
    this.cancelSearch(options.sectionId);

    // 状態を初期化
    const state = this.initializeSectionState(options.sectionId);
    state.isSearching = true;

    // キャンセレーショントークンを作成
    const cancellationTokenSource = new vscode.CancellationTokenSource();
    this.searchCancellationTokens.set(options.sectionId, cancellationTokenSource);

    try {
      // プログレス表示付きで検索実行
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

      // 検索完了後の処理
      await this.handleSearchResults(state, matches, options, editor);

    } finally {
      state.isSearching = false;
      this.searchCancellationTokens.delete(options.sectionId);
    }
  }

  /**
   * 実際の検索処理
   */
  private static async performSearch(
    options: SearchOptions,
    document: vscode.TextDocument,
    checkCancellation: CancellationCheck,
    progressCallback?: ProgressCallback
  ): Promise<SearchMatch[]> {
    const searchText = options.text ?? document.getText();
    
    // 検索対象ファイルを取得
    const uris = await getSearchTargetFiles(
      options.rangeMode,
      options.tabsOnlyMode,
      options.includePattern,
      options.excludePattern
    );

    // 正規表現を作成
    const regex = createSearchRegex({
      query: options.query,
      caseSensitive: options.caseSensitive,
      word: options.word,
      regex: options.regex
    });

    if (!regex) {
      throw new Error('Invalid regular expression');
    }

    // バッチ処理で検索実行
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

  /**
   * バッチ処理で複数ファイルを検索
   */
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

      // UI更新のための遅延
      if (i % (CONFIG.PERFORMANCE.BATCH_SIZE * 2) === 0) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }

    return result;
  }

  /**
   * 単一ファイルで検索
   */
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

      // 範囲検索の場合の特別処理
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

  /**
   * 検索結果を処理
   */
  private static async handleSearchResults(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor
  ): Promise<void> {
    state.matchPositions = matches;

    if (matches.length === 0) {
      state.currentIndex = 0;
      return;
    }

    // 最適なインデックスを決定
    const newIndex = this.calculateOptimalIndex(state, matches, options, editor);
    state.currentIndex = Math.max(0, Math.min(newIndex, matches.length - 1));

    // ハイライトを適用
    setImmediate(() => {
      this.applyHighlightToAllEditors(options.color!, state);
    });

    // 方向指定がある場合のみジャンプと強調表示を実行
    if (options.direction === 'up' || options.direction === 'down') {
      await this.selectAndDecorate(editor, options.color!, state);
    }
  }

  /**
   * 最適なインデックスを計算
   */
  private static calculateOptimalIndex(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor
  ): number {
    if (options.afterReplace && options.replacedIndex !== undefined && options.replacedPosition && options.replacedFileName) {
      // 置換後の特別な処理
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

  /**
   * セクション状態を初期化
   */
  private static initializeSectionState(sectionId: string): SectionState {
    if (!this.sectionStates.has(sectionId)) {
      this.sectionStates.set(sectionId, {
        matchPositions: [],
        currentIndex: 0,
        isSearching: false
      });
    }
    return this.sectionStates.get(sectionId)!;
  }

  /**
   * 検索エラーを処理
   */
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

  /**
   * 検索をキャンセル
   */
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

  /**
   * 検索状態を取得
   */
  public static isSearching(sectionId: string): boolean {
    const state = this.sectionStates.get(sectionId);
    return state?.isSearching ?? false;
  }

  /**
   * 全エディタにハイライトを適用
   */
  public static applyHighlightToAllEditors(color: string, state: SectionState): void {
    // 既存のハイライト装飾を削除
    if (state.highlightDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, []);
        }
      });
      state.highlightDecoration.dispose();
    }

    // 新しいハイライト装飾を作成
    state.highlightDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '66',
      borderRadius: '2px',
    });

    // 全エディタでハイライトを適用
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

  /**
   * 選択・強調表示
   */
  public static async selectAndDecorate(editor: vscode.TextEditor, color: string, state: SectionState): Promise<void> {
    const currentMatch = state.matchPositions[state.currentIndex];
    if (!currentMatch) return;

    // 現在のマッチのファイルがアクティブエディタと異なる場合はファイルを開く
    if (editor.document.fileName !== currentMatch.fileName) {
      this.suppressAutoIndexUpdate = true;
      const doc = await vscode.workspace.openTextDocument(currentMatch.fileName);
      editor = await vscode.window.showTextDocument(doc, { preview: false });
      
      setTimeout(() => {
        this.suppressAutoIndexUpdate = false;
      }, CONFIG.UI.INDEX_UPDATE_SUPPRESS_TIME);
    }

    // 既存の現在マッチ装飾を削除
    if (state.currentDecoration) {
      vscode.window.visibleTextEditors.forEach(ed => {
        ed.setDecorations(state.currentDecoration!, []);
      });
      state.currentDecoration.dispose();
    }

    // 新しい現在マッチ装飾を作成
    state.currentDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '99',
      border: '2px solid orange',
      borderRadius: '2px',
    });

    // アクティブエディタでの選択とスクロール
    const currentRange = currentMatch.range;
    editor.selection = new vscode.Selection(currentRange.start, currentRange.end);
    editor.revealRange(currentRange, vscode.TextEditorRevealType.InCenter);

    // 全エディタで現在マッチの装飾を適用
    vscode.window.visibleTextEditors.forEach(ed => {
      if (ed.document.fileName === currentMatch.fileName && state.currentDecoration) {
        ed.setDecorations(state.currentDecoration, [currentRange]);
      }
    });
  }

  /**
   * 自動インデックス更新抑制フラグの状態を取得
   */
  public static isSuppressAutoIndexUpdate(): boolean {
    return this.suppressAutoIndexUpdate;
  }

  /**
   * セクション状態を取得
   */
  public static getSectionState(sectionId: string): SectionState | undefined {
    return this.sectionStates.get(sectionId);
  }

  /**
   * すべてのセクション状態を取得
   */
  public static getAllSectionStates(): Map<string, SectionState> {
    return this.sectionStates;
  }

  /**
   * 指定位置にジャンプ
   */
  public static async jumpTo(sectionId: string, index: number, color: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    
    const state = this.getSectionState(sectionId);
    if (!state || !state.matchPositions[index]) return;
    
    state.currentIndex = index;
    await this.selectAndDecorate(editor, color, state);
  }

  /**
   * 指定セクションのハイライトを解除
   */
  public static clearHighlight(sectionId: string): void {
    const state = this.sectionStates.get(sectionId);
    if (!state) return;

    // 全エディタからハイライトを削除
    if (state.highlightDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, []);
        }
      });
      state.highlightDecoration.dispose();
    }

    if (state.currentDecoration) {
      vscode.window.visibleTextEditors.forEach(editor => {
        if (state.currentDecoration) {
          editor.setDecorations(state.currentDecoration, []);
        }
      });
      state.currentDecoration.dispose();
    }

    this.sectionStates.delete(sectionId);
  }

  /**
   * 新規エディタが開かれた時に既存のハイライトを適用
   */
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

        // 現在のマッチの装飾も適用
        if (state.currentDecoration && state.matchPositions[state.currentIndex]) {
          const currentMatch = state.matchPositions[state.currentIndex];
          if (currentMatch.fileName === fileName && state.currentDecoration) {
            editor.setDecorations(state.currentDecoration, [currentMatch.range]);
          }
        }
      }
    }
  }
}
