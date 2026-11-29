import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';
import { getSearchTargetFiles, isSupportedScheme, isBinaryFile, findOpenDocument, readTextFile, isDefaultExcluded } from '../utils/FileUtils';
import {
  createSearchRegex,
  searchInText,
  searchInRawText,
  sortSearchMatches,
  findOptimalIndex,
  formatSearchError,
  toLocation,
  CompiledSearch
} from '../utils/SearchUtils';
import { indexAfter } from '../core/ordering';
import { DecorationCache } from '../utils/DecorationCache';
import { renderSection, renderSectionInEditor, clearSectionDecorations } from '../utils/DecorationRenderer';
import { filterByPatterns } from '../core/pathFilter';
import type {
  SectionState,
  SearchMatch,
  SearchOptions,
  ProgressCallback,
  CancellationCheck
} from '../types';

/** 検索の結末。cancelled のときは、後から始まった検索が結果を送るので何もしない */
export type SearchOutcome = 'done' | 'cancelled' | 'userCancelled' | 'error';

/** 利用者が通知の「キャンセル」で止めた */
class UserCancellationError extends vscode.CancellationError {}

export class MagicSearchController {
  private static sectionStates = new Map<string, SectionState>();
  private static searchCancellationTokens = new Map<string, vscode.CancellationTokenSource>();
  private static webviewUpdateCallback?: (sectionId: string, state: SectionState) => void;
  private static rangeChangeCallback?: (sectionId: string, range: { fileName: string; start: number; end: number }) => void;

  /**
   * Webview更新コールバックを登録
   */
  public static setWebviewUpdateCallback(
    callback: (sectionId: string, state: SectionState) => void
  ): void {
    this.webviewUpdateCallback = callback;
  }

  /**
   * 範囲検索の範囲が編集でずれたときに呼ぶコールバックを登録する。
   * 画面側も範囲を持つので、ずれを知らせないと次の検索で古い範囲を送ってくる
   */
  public static setRangeChangeCallback(
    callback: (sectionId: string, range: { fileName: string; start: number; end: number }) => void
  ): void {
    this.rangeChangeCallback = callback;
  }

  public static async search(
    searchOptions: SearchOptions,
    progressCallback?: ProgressCallback
  ): Promise<SearchOutcome> {
    const { sectionId, query } = searchOptions;
    // 出力パネルなどテキスト以外のエディタは使わない(範囲検索と「次の一致」の基準にだけ使う)
    const active = vscode.window.activeTextEditor;
    const editor = active && isSupportedScheme(active.document.uri) ? active : undefined;
    if (!query?.trim()) {
      return 'done';
    }
    searchOptions.color ??= '#ffff00';
    searchOptions.baseOffset ??= 0;

    try {
      await this.executeSearch(editor, searchOptions, progressCallback);
      return 'done';
    } catch (error) {
      this.handleSearchError(sectionId, error);
      if (error instanceof UserCancellationError) {
        return 'userCancelled';
      }
      return error instanceof vscode.CancellationError ? 'cancelled' : 'error';
    }
  }

  private static async executeSearch(
    editor: vscode.TextEditor | undefined,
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
        // 時間のかかるプロジェクト全体の検索だけ通知を出す。タブ・範囲の検索はステータスバーに出す
        location: options.tabsOnlyMode || options.rangeMode
          ? vscode.ProgressLocation.Window
          : vscode.ProgressLocation.Notification,
        title: `MagicSearch: "${options.query}" を検索中...`,
        cancellable: true
      }, async (progress, token) => {
        const checkCancellation: CancellationCheck = () => {
          if (cancellationTokenSource.token.isCancellationRequested) {
            throw new vscode.CancellationError();
          }
          if (token.isCancellationRequested) {
            throw new UserCancellationError();
          }
        };

        const result = await this.performSearch(
          options,
          editor?.document,
          checkCancellation,
          (processed, total) => {
            progress.report({
              message: `${processed}/${total} ファイル処理済み`,
              increment: total > 0 ? (100 / total) : 0
            });
            progressCallback?.(processed, total);
          }
        );
        // 最後のファイルの後で取り消されていても、古い結果で上書きしない
        checkCancellation();
        return result;
      });

      await this.handleSearchResults(state, matches, options, editor);

    } finally {
      // 後から始まった検索のトークンと状態を消さない
      if (this.searchCancellationTokens.get(options.sectionId) === cancellationTokenSource) {
        this.searchCancellationTokens.delete(options.sectionId);
        state.isSearching = false;
      }
      cancellationTokenSource.dispose();
    }
  }

  private static async performSearch(
    options: SearchOptions,
    document: vscode.TextDocument | undefined,
    checkCancellation: CancellationCheck,
    progressCallback?: ProgressCallback
  ): Promise<SearchMatch[]> {
    const searchText = options.text ?? document?.getText() ?? '';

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
    regex: CompiledSearch,
    options: SearchOptions,
    searchText: string,
    document: vscode.TextDocument | undefined,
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
    regex: CompiledSearch,
    options: SearchOptions,
    searchText: string,
    originalDocument: vscode.TextDocument | undefined
  ): Promise<SearchMatch[]> {
    try {
      if (!isSupportedScheme(uri) || isBinaryFile(uri)) {
        return [];
      }

      // 開いている文書は、未保存の編集を含めてその中身を検索する
      const doc = findOpenDocument(uri);
      if (doc) {
        let text = doc.getText();
        let baseOffset = 0;
        if (options.rangeMode && searchText && options.baseOffset !== undefined && options.baseOffset >= 0 && doc === originalDocument) {
          text = searchText;
          baseOffset = options.baseOffset;
        }
        return searchInText(text, regex, doc, baseOffset);
      }

      // 開いていないファイルは TextDocument を作らずに読む
      if (uri.scheme !== 'file') {
        return [];
      }
      const read = await readTextFile(uri);
      if (read.kind === 'text') {
        return searchInRawText(read.text, regex, uri.fsPath);
      }
      if (read.kind === 'notUtf8') {
        // UTF-8 でないファイルは、files.encoding などの設定どおりに VS Code に読ませる
        const opened = await vscode.workspace.openTextDocument(uri);
        return searchInText(opened.getText(), regex, opened, 0);
      }
      return [];
    } catch (error) {
      console.warn('Error processing file:', uri.toString(), error);
      return [];
    }
  }

  private static async handleSearchResults(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor | undefined
  ): Promise<void> {
    state.matchPositions = matches;

    // 検索パラメータを保存（再検索用）
    state.searchParams = {
      query: options.query,
      caseSensitive: options.caseSensitive,
      word: options.word,
      regex: options.regex
    };

    state.scope = {
      tabsOnlyMode: options.tabsOnlyMode,
      includePattern: options.includePattern,
      excludePattern: options.excludePattern,
      range: options.rangeMode && options.text !== undefined && editor
        ? {
          fileName: editor.document.fileName,
          start: options.baseOffset ?? 0,
          end: (options.baseOffset ?? 0) + options.text.length
        }
        : undefined
    };

    // 新しい検索では「今の位置」の枠を出さない(前の語の枠を消す)。↑↓ で移動したら出す
    state.showCurrent = false;

    if (matches.length === 0) {
      state.currentIndex = 0;
      this.applyHighlightToAllEditors(options.color!, state);
      return;
    }

    const newIndex = this.calculateOptimalIndex(state, matches, options, editor);
    state.currentIndex = Math.max(0, Math.min(newIndex, matches.length - 1));

    this.applyHighlightToAllEditors(options.color!, state);

    if (options.direction === 'up' || options.direction === 'down') {
      await this.selectAndDecorate(editor, options.color!, state);
    }
  }

  private static calculateOptimalIndex(
    state: SectionState,
    matches: SearchMatch[],
    options: SearchOptions,
    editor: vscode.TextEditor | undefined
  ): number {
    if (options.afterReplace && options.replacedIndex !== undefined && options.replacedPosition && options.replacedFileName) {
      return indexAfter(
        matches.map(toLocation),
        {
          fileName: options.replacedFileName,
          line: options.replacedPosition.line,
          character: options.replacedPosition.character
        },
        false
      );
    }

    return findOptimalIndex(
      matches,
      options.direction,
      state.currentIndex,
      editor?.selection.active,
      editor?.document.fileName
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
    // isSearching は executeSearch の finally が戻す(後から始まった検索の状態を消さない)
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

  /**
   * セクションのデコレーションを色に合わせて用意し、見えているエディタすべてに描き直す
   */
  public static applyHighlightToAllEditors(color: string, state: SectionState): void {
    // 色が変わると DecorationCache が古いデコレーションを dispose する(エディタからも消える)
    state.highlightDecoration = DecorationCache.getOrCreateHighlightDecoration(state.sectionId, color);
    state.currentDecoration = DecorationCache.getOrCreateCurrentDecoration(state.sectionId, color);
    state.color = color;
    renderSection(state);
  }

  public static async selectAndDecorate(
    editor: vscode.TextEditor | undefined,
    color: string,
    state: SectionState
  ): Promise<void> {
    const currentMatch = state.matchPositions[state.currentIndex];
    if (!currentMatch) {
      return;
    }

    if (!editor || editor.document.fileName !== currentMatch.fileName) {
      const doc = await vscode.workspace.openTextDocument(currentMatch.fileName);
      editor = await vscode.window.showTextDocument(doc, { preview: false });
    }

    const currentRange = currentMatch.range;
    editor.selection = new vscode.Selection(currentRange.start, currentRange.end);
    editor.revealRange(currentRange, vscode.TextEditorRevealType.InCenter);

    state.showCurrent = true;
    this.applyHighlightToAllEditors(color, state);
  }

  public static getSectionState(sectionId: string): SectionState | undefined {
    return this.sectionStates.get(sectionId);
  }

  public static getAllSectionStates(): Map<string, SectionState> {
    return this.sectionStates;
  }

  public static async jumpTo(sectionId: string, index: number, color: string): Promise<void> {
    const state = this.getSectionState(sectionId);
    if (!state || !state.matchPositions[index]) {
      return;
    }

    state.currentIndex = index;
    // 一致のファイルが開いていなければ selectAndDecorate が開く
    await this.selectAndDecorate(vscode.window.activeTextEditor, color, state);

    // 新しく開いたエディタに、ほかのセクションのハイライトも描く
    const active = vscode.window.activeTextEditor;
    if (active) {
      this.applyExistingHighlights(active);
    }
  }

  public static clearHighlight(sectionId: string, deleteState: boolean = true): void {
    if (deleteState) {
      // 走っている検索が終わってから、消したセクションのハイライトを描き直さないように止める
      this.cancelSearch(sectionId);
    }
    const state = this.sectionStates.get(sectionId);
    if (!state) {
      return;
    }

    clearSectionDecorations(state);

    if (deleteState) {
      // セクション削除時はデコレーションも dispose する
      DecorationCache.removeSection(sectionId);
      this.sectionStates.delete(sectionId);
    } else {
      // 一致 0 件のときは、リアルタイム検索のために状態(検索語と対象)を残す
      state.matchPositions = [];
      state.currentIndex = 0;
      state.showCurrent = false;
    }
  }

  /**
   * 結果とハイライトを消し、検索語も忘れる(リアルタイム検索で前の語がよみがえらないように)。
   * 壊れた正規表現で検索したときに使う
   */
  public static resetSection(sectionId: string): void {
    // 走っている検索が終わって、前の語の結果がよみがえらないように止める
    this.cancelSearch(sectionId);
    this.clearHighlight(sectionId, false);
    const state = this.sectionStates.get(sectionId);
    if (state) {
      state.searchParams = undefined;
      state.scope = undefined;
    }
  }

  /**
   * セクションの一致があるファイルのうち、開いている文書を今の中身で検索し直す(置換の前に使う)。
   * fileName を渡すと、そのファイルだけ
   */
  public static async refreshOpenDocuments(sectionId: string, fileName?: string): Promise<void> {
    const state = this.sectionStates.get(sectionId);
    if (!state) {
      return;
    }
    const files = new Set(fileName ? [fileName] : state.matchPositions.map(m => m.fileName));
    for (const doc of vscode.workspace.textDocuments) {
      if (files.has(doc.fileName)) {
        await this.reSearchInFile(sectionId, doc);
      }
    }
  }

  public static applyExistingHighlights(editor: vscode.TextEditor): void {
    for (const [, state] of this.sectionStates) {
      renderSectionInEditor(editor, state);
    }
  }

  /**
   * 範囲検索の範囲を、文書の編集に合わせてずらす(範囲の前の編集でずれ、範囲の中の編集で伸び縮みする)
   */
  public static adjustRangesForChanges(
    document: vscode.TextDocument,
    changes: readonly vscode.TextDocumentContentChangeEvent[]
  ): void {
    for (const [sectionId, state] of this.sectionStates) {
      const range = state.scope?.range;
      if (!range || range.fileName !== document.fileName) {
        continue;
      }
      const before = { start: range.start, end: range.end };
      // rangeOffset は変更前の文書の座標。後ろの変更から当てれば、前の変更の座標は変わらないので、
      // 渡された順序に頼らず後ろから順に当てる(複数カーソル・全置換)
      const ordered = [...changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
      for (const change of ordered) {
        const changeStart = change.rangeOffset;
        const changeEnd = change.rangeOffset + change.rangeLength;
        const delta = change.text.length - change.rangeLength;
        if (changeEnd <= range.start) {
          range.start += delta;
          range.end += delta;
        } else if (changeStart < range.end) {
          range.start = Math.min(range.start, changeStart);
          range.end = Math.max(changeStart + change.text.length, range.end + delta);
        }
      }
      if (range.start !== before.start || range.end !== before.end) {
        this.rangeChangeCallback?.(sectionId, { ...range });
      }
    }
  }

  /**
   * 1 つのファイルの中だけを、前回と同じ検索語・オプション・対象で検索し直す(リアルタイム検索)
   */
  public static async reSearchInFile(
    sectionId: string,
    document: vscode.TextDocument
  ): Promise<void> {
    const state = this.getSectionState(sectionId);
    if (!state || state.isSearching || !state.searchParams) {
      return;
    }

    const fileName = document.fileName;
    const scope = state.scope;

    // 前回の検索の対象に入らないファイルは触らない
    if (scope?.range && scope.range.fileName !== fileName) {
      return;
    }
    if (!scope?.range && !scope?.tabsOnlyMode && (
      isBinaryFile(document.uri) || isDefaultExcluded(fileName) ||
      filterByPatterns([fileName], f => f, scope?.includePattern, scope?.excludePattern).length === 0)) {
      return;
    }

    try {
      const regex = createSearchRegex(state.searchParams);
      if (!regex) {
        return;
      }

      let text = document.getText();
      let baseOffset = 0;
      if (scope?.range) {
        const start = Math.max(0, Math.min(scope.range.start, text.length));
        const end = Math.max(start, Math.min(scope.range.end, text.length));
        text = text.slice(start, end);
        baseOffset = start;
      }
      const newFileMatches = searchInText(text, regex, document, baseOffset);

      const oldFileMatches = state.matchPositions.filter(m => m.fileName === fileName);
      const changed = oldFileMatches.length !== newFileMatches.length ||
        oldFileMatches.some((m, i) => !m.range.isEqual(newFileMatches[i].range));

      // 「今の位置」は、編集の前に指していた一致の位置を基準に選び直す
      const oldCurrent = state.matchPositions[state.currentIndex];

      const otherMatches = state.matchPositions.filter(m => m.fileName !== fileName);
      state.matchPositions = sortSearchMatches([...otherMatches, ...newFileMatches]);

      if (state.matchPositions.length === 0) {
        state.currentIndex = 0;
      } else if (oldCurrent) {
        state.currentIndex = indexAfter(state.matchPositions.map(toLocation), toLocation(oldCurrent), true);
      } else {
        state.currentIndex = Math.min(state.currentIndex, state.matchPositions.length - 1);
      }

      // 一致が消えたエディタからもハイライトを消すため、必ず描き直す
      if (state.color) {
        this.applyHighlightToAllEditors(state.color, state);
      }

      // 件数が同じでも位置が変われば、結果一覧の行番号と行の文字列を更新する
      if (changed && this.webviewUpdateCallback) {
        this.webviewUpdateCallback(sectionId, state);
      }
    } catch (error) {
      console.error(`[reSearchInFile] Error re-searching in ${fileName}:`, error);
    }
  }
}
