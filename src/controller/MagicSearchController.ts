import * as vscode from 'vscode';
import { CONFIG } from '../constants/Config';
import {
  getSearchTargetFiles, getOpenTabUris, isSupportedScheme, isBinaryFile, findOpenDocument, readTextFile, isProjectSearchTarget
} from '../utils/FileUtils';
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

/** 上限で切った一致と、切ったかどうか */
interface LimitedMatches {
  matches: SearchMatch[];
  truncated: boolean;
}

/** 並べた一致を上限(CONFIG.PERFORMANCE.MAX_RESULTS)で切る。前から残す */
function limitMatches(sorted: SearchMatch[]): LimitedMatches {
  const max = CONFIG.PERFORMANCE.MAX_RESULTS;
  return sorted.length > max
    ? { matches: sorted.slice(0, max), truncated: true }
    : { matches: sorted, truncated: false };
}

/** 利用者が通知の「キャンセル」で止めた */
class UserCancellationError extends vscode.CancellationError {}

/** 1 回の検索で数える、VS Code に開かせたファイルの数(上限を超えた分は検索しない) */
interface NonUtf8Budget {
  opened: number;
  skipped: number;
}

export class MagicSearchController {
  private static sectionStates = new Map<string, SectionState>();
  private static searchCancellationTokens = new Map<string, vscode.CancellationTokenSource>();
  /** 検索の途中に編集された文書。検索が終わってから検索し直す(途中に読んだ中身は古いことがある) */
  private static pendingReSearch = new Map<string, Set<vscode.TextDocument>>();

  /**
   * 検索の進み具合を出す関数。テストでは差し替えて、通知の「キャンセル」や、
   * 検索が返ってから結果を書くまでの間の取り消しを再現する
   */
  public static runWithProgress: typeof vscode.window.withProgress =
    (options, task) => vscode.window.withProgress(options, task);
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
    } catch (error) {
      this.handleSearchError(sectionId, error);
      if (error instanceof UserCancellationError) {
        this.pendingReSearch.delete(sectionId);
        return 'userCancelled';
      }
      if (error instanceof vscode.CancellationError) {
        // 後から始まった検索が、預かった文書を検索し直す
        return 'cancelled';
      }
      this.pendingReSearch.delete(sectionId);
      return 'error';
    }
    await this.flushPendingReSearch(sectionId);
    return 'done';
  }

  /** 検索の途中に編集された文書を、終わった検索の語と対象で検索し直す */
  private static async flushPendingReSearch(sectionId: string): Promise<void> {
    const docs = this.pendingReSearch.get(sectionId);
    if (!docs) {
      return;
    }
    this.pendingReSearch.delete(sectionId);
    await this.reSearchDocuments(sectionId, [...docs]);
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

    const budget: NonUtf8Budget = { opened: 0, skipped: 0 };
    try {
      const { matches, truncated } = await this.runWithProgress({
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
          budget,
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

      // withProgress が返ってから続きが動くまでの間に、セクションの削除や後の検索で取り消されていたら、
      // 消えたセクションの状態に結果を書かない
      if (cancellationTokenSource.token.isCancellationRequested) {
        throw new vscode.CancellationError();
      }

      state.truncated = truncated;
      await this.handleSearchResults(state, matches, options, editor);

      if (budget.skipped > 0) {
        vscode.window.showWarningMessage(
          `MagicSearch: 文字コードを VS Code に判定させるファイルが多いため、${budget.skipped} 個のファイルを検索しませんでした` +
          `(1 回の検索で開くのは ${CONFIG.PERFORMANCE.MAX_OPENED_NON_UTF8_FILES} 個まで。include で対象を絞ってください)`
        );
      }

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
    budget: NonUtf8Budget,
    progressCallback?: ProgressCallback
  ): Promise<LimitedMatches> {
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
      budget,
      progressCallback
    );

    return limitMatches(sortSearchMatches(allMatches));
  }

  private static async searchInBatches(
    uris: vscode.Uri[],
    regex: CompiledSearch,
    options: SearchOptions,
    searchText: string,
    document: vscode.TextDocument | undefined,
    checkCancellation: CancellationCheck,
    budget: NonUtf8Budget,
    progressCallback?: ProgressCallback
  ): Promise<SearchMatch[]> {
    const result: SearchMatch[] = [];
    const totalFiles = uris.length;
    let processedFiles = 0;

    for (let i = 0; i < uris.length; i += CONFIG.PERFORMANCE.BATCH_SIZE) {
      checkCancellation();

      const batch = uris.slice(i, i + CONFIG.PERFORMANCE.BATCH_SIZE);
      const batchPromises = batch.map(uri => this.searchInFile(uri, regex, options, searchText, document, budget));

      const batchResults = await Promise.all(batchPromises);

      // push(...配列) は、1 ファイルに十数万件あると引数が多すぎて落ちるので、1 件ずつ足す
      for (const fileMatches of batchResults) {
        for (const m of fileMatches) {
          result.push(m);
        }
      }

      processedFiles += batch.length;
      progressCallback?.(processedFiles, totalFiles);

      // 上限を超えたら、残りのファイルは読まない(上限を超えたことが分かるよう、超えた分は呼び出し側で切る)
      if (result.length > CONFIG.PERFORMANCE.MAX_RESULTS) {
        break;
      }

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
    originalDocument: vscode.TextDocument | undefined,
    budget: NonUtf8Budget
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
      if (read.kind === 'needsVscode') {
        // 文字コードの推定(files.autoGuessEncoding)などは VS Code に任せる。TextDocument を作るので数を絞る
        if (budget.opened >= CONFIG.PERFORMANCE.MAX_OPENED_NON_UTF8_FILES) {
          budget.skipped++;
          return [];
        }
        budget.opened++;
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
      // ファイルを開いている間にセクションが消されたら、描き直さない(消したハイライトが戻り、二度と消せなくなる)
      if (this.sectionStates.get(state.sectionId) !== state) {
        return;
      }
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
      this.pendingReSearch.delete(sectionId);
    }
    const state = this.sectionStates.get(sectionId);
    if (!state) {
      if (deleteState) {
        // 状態が無くてもデコレーションだけ残っていることがある(消した後に描き直された等)。dispose で全エディタから消える
        DecorationCache.removeSection(sectionId);
      }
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
   * 画面にあるセクション(sectionIds)以外の、状態とハイライトをすべて消す。
   * Webview を作り直したとき、画面から消す手段の無いハイライトを残さないために使う
   */
  public static clearSectionsExcept(sectionIds: readonly string[]): void {
    const keep = new Set(sectionIds);
    const ids = new Set([...this.sectionStates.keys(), ...DecorationCache.getSectionIds()]);
    for (const id of ids) {
      if (!keep.has(id)) {
        this.clearHighlight(id);
      }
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
   * セクションの一致があるファイルを、今の中身で検索し直す(置換の前に使う)。fileName を渡すと、そのファイルだけ。
   * 開いている文書は未保存の編集を含めて、開いていないファイルはディスクから読み直す
   * (プロジェクト全体の検索の後に git checkout などで外から変わっても、古い位置で置換しない)
   */
  public static async refreshFiles(sectionId: string, fileName?: string): Promise<void> {
    const state = this.sectionStates.get(sectionId);
    if (!state?.searchParams || state.isSearching) {
      return;
    }
    // 検索のたびに新しいオブジェクトになるので、読み直しの間に別の検索が始まって終わったことも見分けられる
    const params = state.searchParams;
    const regex = createSearchRegex(params);
    if (!regex) {
      return;
    }
    const files = [...new Set(fileName ? [fileName] : state.matchPositions.map(m => m.fileName))];
    const openDocs = new Map(vscode.workspace.textDocuments.map(d => [d.fileName, d] as const));
    const byFile = new Map<string, SearchMatch[]>();
    for (let i = 0; i < files.length; i += CONFIG.PERFORMANCE.BATCH_SIZE) {
      const batch = files.slice(i, i + CONFIG.PERFORMANCE.BATCH_SIZE);
      const results = await Promise.all(batch.map(f => {
        const doc = openDocs.get(f);
        return doc && !doc.isClosed
          ? Promise.resolve(this.searchOpenDocument(state, regex, doc))
          : this.searchClosedFile(state, regex, f);
      }));
      // 読めなかったファイル(undefined)は、前の一致を残す
      batch.forEach((f, j) => {
        const found = results[j];
        if (found) {
          byFile.set(f, found);
        }
      });
    }
    // 読み直しの間に、セクションが消されたり別の検索が始まったり終わったりしたら書かない
    if (!this.isSameSearch(sectionId, state, params)) {
      return;
    }
    const changed = this.replaceFileMatches(state, byFile);
    this.afterFileMatchesUpdated(sectionId, state, changed);
  }

  /** 開いている文書を、前回の検索の範囲(範囲検索なら範囲の中だけ)で検索する */
  private static searchOpenDocument(state: SectionState, regex: CompiledSearch, document: vscode.TextDocument): SearchMatch[] {
    const text = document.getText();
    const { start, end } = this.clampRange(state, text.length);
    return searchInText(text.slice(start, end), regex, document, start);
  }

  /**
   * セクションが、params で検索した状態のまま残っているか(消されていない・検索の途中でない・別の検索で置き換わっていない)。
   * await の後で、古い検索の結果を書かないために使う
   */
  public static isSameSearch(sectionId: string, state: SectionState, params: SectionState['searchParams']): boolean {
    return this.sectionStates.get(sectionId) === state && !state.isSearching && state.searchParams === params;
  }

  /**
   * 開いていないファイルをディスクから読み直して検索する。消えていれば一致なし。
   * 消えた以外の理由で読めなければ undefined(前の一致を残す。ロック中などで一致が黙って消えないように)
   */
  private static async searchClosedFile(
    state: SectionState,
    regex: CompiledSearch,
    fileName: string
  ): Promise<SearchMatch[] | undefined> {
    const uri = vscode.Uri.file(fileName);
    try {
      const read = await readTextFile(uri);
      if (read.kind === 'text') {
        return searchInRawText(read.text, regex, fileName, this.clampRange(state, read.text.length));
      }
      if (read.kind === 'needsVscode') {
        return this.searchOpenDocument(state, regex, await vscode.workspace.openTextDocument(uri));
      }
      return [];
    } catch (error) {
      if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
        // 消されたファイル(untitled の文書を閉じた後など)
        return [];
      }
      console.warn('[refreshFiles] Could not re-read', fileName, error);
      return undefined;
    }
  }

  /** 範囲検索の範囲を文書の長さに収める。範囲検索でなければ全体 */
  private static clampRange(state: SectionState, length: number): { start: number; end: number } {
    const range = state.scope?.range;
    if (!range) {
      return { start: 0, end: length };
    }
    const start = Math.max(0, Math.min(range.start, length));
    return { start, end: Math.max(start, Math.min(range.end, length)) };
  }

  /**
   * ファイルごとの新しい一致で、セクションの一致を差し替える。「今の位置」は、前に指していた一致の位置を基準に選び直す。
   * 一致の数か位置が変わったら true
   */
  private static replaceFileMatches(state: SectionState, byFile: Map<string, SearchMatch[]>): boolean {
    let changed = false;
    for (const [fileName, newMatches] of byFile) {
      const old = state.matchPositions.filter(m => m.fileName === fileName);
      if (old.length !== newMatches.length || old.some((m, i) => !m.range.isEqual(newMatches[i].range))) {
        changed = true;
      }
    }

    const oldCurrent = state.matchPositions[state.currentIndex];
    const others = state.matchPositions.filter(m => !byFile.has(m.fileName));
    // 編集で上限を超えたら切る。一度切ったら、捨てた一致は分からないので、次の検索まで「切った」のままにする
    const limited = limitMatches(sortSearchMatches([...others, ...[...byFile.values()].flat()]));
    state.matchPositions = limited.matches;
    state.truncated = state.truncated || limited.truncated;

    if (state.matchPositions.length === 0) {
      state.currentIndex = 0;
    } else if (oldCurrent) {
      state.currentIndex = indexAfter(state.matchPositions.map(toLocation), toLocation(oldCurrent), true);
    } else {
      state.currentIndex = Math.min(state.currentIndex, state.matchPositions.length - 1);
    }
    return changed;
  }

  private static afterFileMatchesUpdated(sectionId: string, state: SectionState, changed: boolean): void {
    // 一致が消えたエディタからもハイライトを消すため、必ず描き直す
    if (state.color) {
      this.applyHighlightToAllEditors(state.color, state);
    }
    // 件数が同じでも位置が変われば、結果一覧の行番号と行の文字列を更新する
    if (changed && this.webviewUpdateCallback) {
      this.webviewUpdateCallback(sectionId, state);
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
   * 1 つのファイルの中だけを、前回と同じ検索語・オプション・対象で検索し直す(リアルタイム検索)。
   * 検索の途中は文書を預かり、検索が終わってから検索し直す
   */
  public static async reSearchInFile(
    sectionId: string,
    document: vscode.TextDocument
  ): Promise<void> {
    await this.reSearchDocuments(sectionId, [document]);
  }

  /**
   * 複数の文書を、前回と同じ検索語・オプション・対象で検索し直す。結果の差し替え・描き直し・画面への通知は 1 回だけ。
   * 全置換や複数ファイルの取り消しで、見えていない文書が一度にたくさん変わったときに使う
   */
  public static async reSearchDocuments(
    sectionId: string,
    documents: readonly vscode.TextDocument[]
  ): Promise<void> {
    const state = this.getSectionState(sectionId);
    if (!state) {
      return;
    }
    // 最初の検索の途中は searchParams がまだ無いので、それより先に見る
    if (state.isSearching) {
      const pending = this.pendingReSearch.get(sectionId) ?? new Set<vscode.TextDocument>();
      documents.forEach(d => pending.add(d));
      this.pendingReSearch.set(sectionId, pending);
      return;
    }
    if (!state.searchParams) {
      return;
    }

    try {
      const regex = createSearchRegex(state.searchParams);
      if (!regex) {
        return;
      }
      const tabUris = state.scope?.tabsOnlyMode ? new Set(getOpenTabUris().map(u => u.toString())) : undefined;
      const byFile = new Map<string, SearchMatch[]>();
      for (const document of documents) {
        if (!document.isClosed && this.isInSearchScope(state, document, tabUris)) {
          byFile.set(document.fileName, this.searchOpenDocument(state, regex, document));
        }
      }
      if (byFile.size === 0) {
        return;
      }
      const changed = this.replaceFileMatches(state, byFile);
      this.afterFileMatchesUpdated(sectionId, state, changed);
    } catch (error) {
      console.error('[reSearchDocuments] Error re-searching:', error);
    }
  }

  /**
   * 前回の検索の対象に入る文書か。範囲検索は範囲を選んだファイル、タブのみはタブで開いている文書
   * (全置換が裏で開いただけの文書は入れない)、プロジェクト全体は最初の検索と同じ絞り込み
   */
  private static isInSearchScope(state: SectionState, document: vscode.TextDocument, tabUris?: Set<string>): boolean {
    const scope = state.scope;
    if (scope?.range) {
      return scope.range.fileName === document.fileName;
    }
    if (scope?.tabsOnlyMode) {
      // 一致が既にある文書は、タブを閉じた後でも結果を今の中身に合わせる
      return !tabUris || tabUris.has(document.uri.toString()) ||
        state.matchPositions.some(m => m.fileName === document.fileName);
    }
    return !isBinaryFile(document.uri) && isProjectSearchTarget(document.uri) &&
      filterByPatterns([document.fileName], f => f, scope?.includePattern, scope?.excludePattern).length > 0;
  }
}
