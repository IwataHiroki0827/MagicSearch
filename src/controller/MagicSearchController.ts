import * as vscode from 'vscode';

/**
 * 検索結果の部分的な状態
 */
interface PartialSearchResult {
  matches: { fileName: string, range: vscode.Range, lineText?: string }[];
  processedFiles: number;
  totalFiles: number;
  isComplete: boolean;
  cancelToken?: vscode.CancellationToken;
}

/**
 * 検索処理を担当するコントローラークラス（パフォーマンス最適化版）
 * セクションごとに状態を保持するように変更
 */
export class MagicSearchController {
  // セクションごとの状態管理
  private static sectionStates: Map<string, {
    matchPositions: { fileName: string, range: vscode.Range, lineText?: string }[],
    currentIndex: number,
    currentDecoration?: vscode.TextEditorDecorationType,
    highlightDecoration?: vscode.TextEditorDecorationType,
    color?: string,
    isSearching?: boolean,
    partialResult?: PartialSearchResult
  }> = new Map();

  // ファイル切り替え時の自動インデックス更新を抑制するフラグ
  private static suppressAutoIndexUpdate = false;

  // 検索キャンセレーション管理
  private static searchCancellationTokens: Map<string, vscode.CancellationTokenSource> = new Map();

  /**
   * メインの検索処理（最適化版）
   */
  public static async search(
    sectionId: string,
    query: string,
    direction: 'up' | 'down' | undefined,
    color: string = '#ffff00',
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    text?: string,
    baseOffset: number = 0,
    rangeMode?: boolean,
    afterReplace?: boolean,
    replacedIndex?: number,
    replacedPosition?: { line: number, character: number },
    replacedFileName?: string,
    originalTotalMatches?: number,
    includePattern?: string,
    excludePattern?: string,
    tabsOnlyMode?: boolean,
    progressCallback?: (processed: number, total: number) => void
  ) {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !query?.trim()) return;

    // 既存の検索をキャンセル
    this.cancelSearch(sectionId);

    const doc = editor.document;
    const searchText = text ?? doc.getText();

    // 状態初期化
    if (!this.sectionStates.has(sectionId)) {
      this.sectionStates.set(sectionId, {
        matchPositions: [],
        currentIndex: 0,
        currentDecoration: undefined,
        highlightDecoration: undefined,
        isSearching: false
      });
    }

    const state = this.sectionStates.get(sectionId)!;
    state.isSearching = true;

    // キャンセレーショントークンを作成
    const cancellationTokenSource = new vscode.CancellationTokenSource();
    this.searchCancellationTokens.set(sectionId, cancellationTokenSource);

    try {
      // プログレス表示付きで検索実行
      const matches = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: `MagicSearch: "${query}" を検索中...`,
        cancellable: true
      }, async (progress, token) => {
        const checkCancellation = () => {
        if (token.isCancellationRequested || cancellationTokenSource.token.isCancellationRequested) {
          throw new vscode.CancellationError();
        }
      };
        return await this.getMatchPositionsOptimized(
          query, caseSensitive, word, regex, baseOffset, searchText, rangeMode,
          includePattern, excludePattern, tabsOnlyMode, checkCancellation,
          (processed, total) => {
            progress.report({
              message: `${processed}/${total} ファイル処理済み`,
              increment: total > 0 ? (100 / total) : 0
            });
            progressCallback?.(processed, total);
          }
        );
      });

      if (cancellationTokenSource.token.isCancellationRequested) {
        return;
      }

      state.matchPositions = matches ?? [];
      state.isSearching = false;

      if (!matches || matches.length === 0) {
        state.currentIndex = 0;
        return;
      }

      let newIndex = 0;

      // 置換後の特別な処理
      if (afterReplace && replacedIndex !== undefined && replacedPosition && replacedFileName && originalTotalMatches) {
        // 置換された位置より後の最初のマッチを探す
        newIndex = matches.findIndex(m => {
          if (m.fileName !== replacedFileName) return m.fileName > replacedFileName;
          if (m.range.start.line !== replacedPosition.line) return m.range.start.line > replacedPosition.line;
          return m.range.start.character > replacedPosition.character;
        });

        if (newIndex === -1) {
          newIndex = 0;
        }
      } else if (direction === 'down') {
        // 方向指定がある場合のみインデックス移動
        newIndex = (state.currentIndex + 1) % matches.length;
      } else if (direction === 'up') {
        // 方向指定がある場合のみインデックス移動
        const nextIndex = (state.currentIndex - 1 + matches.length) % matches.length;
        const currentMatch = matches[state.currentIndex];
        const nextMatch = matches[nextIndex];

        // ファイルが変わる場合の特別処理
        if (currentMatch && nextMatch && currentMatch.fileName !== nextMatch.fileName) {
          // 移動先ファイルの最後のマッチを探す
          const targetFileName = nextMatch.fileName;
          const fileMatches = matches
            .map((m, idx) => ({ match: m, index: idx }))
            .filter(item => item.match.fileName === targetFileName);

          if (fileMatches.length > 0) {
            newIndex = fileMatches[fileMatches.length - 1].index;
          } else {
            newIndex = nextIndex;
          }
        } else {
          newIndex = nextIndex;
        }
      } else {
        // 方向指定なしの場合は現在の選択位置から最適なマッチを探す
        const cursorPos = editor.selection.active;
        newIndex = matches.findIndex(m => {
          if (m.fileName !== doc.fileName) return m.fileName > doc.fileName;
          return m.range.start.isAfterOrEqual(cursorPos);
        });
        if (newIndex === -1) newIndex = 0;
      }

      state.currentIndex = Math.max(0, Math.min(newIndex, matches.length - 1));

      // ハイライト適用
      setImmediate(() => {
        this.applyHighlightToAllEditors(color, state);
      });

      // 方向指定がある場合のみジャンプと強調表示を実行
      if (direction === 'up' || direction === 'down') {
        await this.selectAndDecorate(editor, color, state);
      }

    } catch (error) {
      if (error instanceof vscode.CancellationError) {
        console.log('Search cancelled');
      } else {
        console.error('Search error:', error);
        vscode.window.showErrorMessage(`検索エラー: ${error}`);
      }
    } finally {
      state.isSearching = false;
      this.searchCancellationTokens.delete(sectionId);
    }
  }

  /**
   * 最適化されたマッチ箇所取得（バッチ処理・非同期・プログレス付き）
   */
  private static async getMatchPositionsOptimized(
    query: string,
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    baseOffset: number = 0,
    searchText?: string,
    rangeMode?: boolean,
    includePattern?: string,
    excludePattern?: string,
    tabsOnlyMode?: boolean,
    checkCancellation?: () => void,
    progressCallback?: (processed: number, total: number) => void
  ): Promise<{ fileName: string, range: vscode.Range, lineText?: string }[]> {
    const result: { fileName: string, range: vscode.Range, lineText?: string }[] = [];
    let uris: vscode.Uri[] = [];

    // ファイル一覧取得（既存ロジック）
    if (rangeMode && vscode.window.activeTextEditor) {
      uris = [vscode.window.activeTextEditor.document.uri];
    } else if (tabsOnlyMode) {
      uris = vscode.window.visibleTextEditors.map(editor => editor.document.uri);
      const uniqueUris = new Map();
      uris.forEach(uri => uniqueUris.set(uri.toString(), uri));
      uris = Array.from(uniqueUris.values());
    } else {
      // 最大ファイル数制限を追加
      const MAX_FILES = 5000; // 制限値
      const excludePatternDefault = '**/{node_modules,*.vsix,*.zip,*.exe,*.dll,*.png,*.jpg,*.jpeg,*.gif,*.bmp,*.ico,*.tiff,*.svg,*.pdf,build,dist,out,coverage,.git,.vscode,temp,tmp}/**';

      uris = await vscode.workspace.findFiles('**/*', excludePatternDefault, MAX_FILES);

      // バイナリファイル除外
      const binaryExtensions = ['.vsix', '.zip', '.exe', '.dll', '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.tiff', '.svg', '.pdf', '.bin', '.dat', '.so', '.dylib'];
      uris = uris.filter(uri => {
        const fileName = uri.fsPath.toLowerCase();
        return !binaryExtensions.some(ext => fileName.endsWith(ext));
      });

      uris = this.applyUserFilters(uris, includePattern, excludePattern);
    }

    // 正規表現準備
    let flags = 'g';
    if (caseSensitive !== true) flags += 'i';
    if (regex) flags += 'm';

    let pattern = query;
    if (!regex) {
      pattern = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (word) {
        pattern = `\\b${pattern}\\b`;
      }
    }

    let re: RegExp;
    try {
      re = new RegExp(pattern, flags);
    } catch (e) {
      vscode.window.setStatusBarMessage(`正規表現エラー: ${e}`, 3000);
      return [];
    }

    // バッチ処理のパラメータ
    const BATCH_SIZE = 20; // 同時処理ファイル数
    const totalFiles = uris.length;
    let processedFiles = 0;

    // ファイルをバッチ毎に処理
    for (let i = 0; i < uris.length; i += BATCH_SIZE) {
      if (checkCancellation) {
        checkCancellation();
      }

      const batch = uris.slice(i, i + BATCH_SIZE);

      // バッチ内のファイルを並列処理
      const batchPromises = batch.map(async (uri) => {
        try {
          if (uri.scheme !== 'file' && uri.scheme !== 'untitled') {
            return [];
          }

          const doc = await vscode.workspace.openTextDocument(uri);
          let text = doc.getText();
          let offset = 0;

          if (rangeMode && searchText && baseOffset >= 0 && doc === vscode.window.activeTextEditor?.document) {
            text = searchText;
            offset = baseOffset;
          }

          const fileMatches: { fileName: string, range: vscode.Range, lineText?: string }[] = [];
          let match;
          const localRe = new RegExp(re.source, re.flags); // 正規表現を複製

          while ((match = localRe.exec(text))) {
            if (match[0].length === 0) {
              localRe.lastIndex++;
              continue;
            }

            const startPos = doc.positionAt(offset + match.index);
            const endPos = doc.positionAt(offset + match.index + match[0].length);
            const range = new vscode.Range(startPos, endPos);

            // 行テキストも同時に取得（パフォーマンス向上）
            const lineText = doc.lineAt(startPos.line).text;

            fileMatches.push({
              fileName: uri.fsPath,
              range,
              lineText
            });
          }

          return fileMatches;

        } catch (error) {
          console.warn('Error processing file:', uri.toString(), error);
          return [];
        }
      });

      // バッチ完了を待機
      const batchResults = await Promise.all(batchPromises);

      // 結果をマージ
      for (const fileMatches of batchResults) {
        result.push(...fileMatches);
      }

      processedFiles += batch.length;

      // プログレス報告
      progressCallback?.(processedFiles, totalFiles);

      // UI更新のための小さな遅延（UIをブロックしないため）
      if (i % (BATCH_SIZE * 2) === 0) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }

    // ソート
    result.sort((a, b) => {
      if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
      if (a.range.start.line !== b.range.start.line) return a.range.start.line - b.range.start.line;
      return a.range.start.character - b.range.start.character;
    });

    return result;
  }

  /**
   * 検索キャンセル
   */
  public static cancelSearch(sectionId: string) {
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
   * ユーザー指定のフィルターを適用（最適化版）
   */
  private static applyUserFilters(uris: vscode.Uri[], includePattern?: string, excludePattern?: string): vscode.Uri[] {
    let filteredUris = uris;

    // Includeパターンを適用
    if (includePattern && includePattern.trim()) {
      const includePatterns = includePattern.split(',').map(p => p.trim()).filter(p => p);
      if (includePatterns.length > 0) {
        // 正規表現を事前にコンパイル（パフォーマンス向上）
        const compiledPatterns = includePatterns.map(pattern => {
          if (pattern.includes('*')) {
            const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
            return new RegExp(`^${regexPattern}$`, 'i');
          }
          return pattern.toLowerCase();
        });

        filteredUris = filteredUris.filter(uri => {
          const fileName = uri.fsPath;
          const baseName = fileName.split(/[\\\/]/).pop() || '';

          return compiledPatterns.some((pattern) => {
            if (pattern instanceof RegExp) {
              return pattern.test(baseName) || pattern.test(fileName);
            } else {
              const patternStr = pattern as string;
              return baseName.toLowerCase().includes(patternStr) ||
                     fileName.toLowerCase().includes(patternStr);
            }
          });
        });
      }
    }

    // Excludeパターンを適用
    if (excludePattern && excludePattern.trim()) {
      const excludePatterns = excludePattern.split(',').map(p => p.trim()).filter(p => p);
      if (excludePatterns.length > 0) {
        const compiledPatterns = excludePatterns.map(pattern => {
          if (pattern.includes('*')) {
            const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
            return new RegExp(`^${regexPattern}$`, 'i');
          }
          return pattern.toLowerCase();
        });

        filteredUris = filteredUris.filter(uri => {
          const fileName = uri.fsPath;
          const baseName = fileName.split(/[\\\/]/).pop() || '';

          return !compiledPatterns.some((pattern) => {
            if (pattern instanceof RegExp) {
              return pattern.test(baseName) || pattern.test(fileName);
            } else {
              const patternStr = pattern as string;
              return baseName.toLowerCase().includes(patternStr) ||
                     fileName.toLowerCase().includes(patternStr);
            }
          });
        });
      }
    }

    console.log(`Filtered ${uris.length} files to ${filteredUris.length} files`);
    return filteredUris;
  }

  /**
   * 検索状態取得
   */
  public static isSearching(sectionId: string): boolean {
    const state = this.sectionStates.get(sectionId);
    return state?.isSearching ?? false;
  }

  /**
   * 全エディタに常時ハイライトを適用
   */
  public static applyHighlightToAllEditors(color: string, state: any) {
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
        .filter((m: any) => m.fileName === fileName)
        .map((m: any) => m.range);

      if (ranges.length > 0 && state.highlightDecoration) {
        editor.setDecorations(state.highlightDecoration, ranges);
      }
    });
  }

  /**
   * 選択・強調表示
   */
  public static async selectAndDecorate(editor: vscode.TextEditor, color: string, state: any) {
    const currentMatch = state.matchPositions[state.currentIndex];
    if (!currentMatch) return;
    const currentRange = currentMatch.range;

    // 現在のマッチのファイルがアクティブエディタと異なる場合はファイルを開く
    if (editor.document.fileName !== currentMatch.fileName) {
      // ファイル切り替え時の自動インデックス更新を抑制
      this.suppressAutoIndexUpdate = true;
      const doc = await vscode.workspace.openTextDocument(currentMatch.fileName);
      editor = await vscode.window.showTextDocument(doc, { preview: false });
      // フラグをクリア（少し遅らせてイベント処理が完了するのを待つ）
      setTimeout(() => {
        this.suppressAutoIndexUpdate = false;
      }, 100);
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
    editor.selection = new vscode.Selection(
      currentRange.start,
      currentRange.end
    );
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
   * セクションごとの状態取得
   */
  public static getSectionState(sectionId: string) {
    return this.sectionStates.get(sectionId);
  }

  /**
   * すべてのセクション状態を取得
   */
  public static getAllSectionStates() {
    return this.sectionStates;
  }

  /**
   * ジャンプ処理
   */
  public static async jumpTo(sectionId: string, index: number, color: string) {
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
  public static clearHighlight(sectionId: string) {
    const state = this.sectionStates.get(sectionId);
    if (state) {
      // 全エディタからハイライトを削除
      if (state.highlightDecoration) {
        vscode.window.visibleTextEditors.forEach(editor => {
          if (state.highlightDecoration) {
            editor.setDecorations(state.highlightDecoration, []);
          }
        });
        state.highlightDecoration.dispose();
        state.highlightDecoration = undefined;
      }
      if (state.currentDecoration) {
        vscode.window.visibleTextEditors.forEach(editor => {
          if (state.currentDecoration) {
            editor.setDecorations(state.currentDecoration, []);
          }
        });
        state.currentDecoration.dispose();
        state.currentDecoration = undefined;
      }
    }
    this.sectionStates.delete(sectionId);
  }

  /**
   * 新規エディタが開かれた時に既存のハイライトを適用するメソッド
   */
  public static applyExistingHighlights(editor: vscode.TextEditor) {
    for (const [sectionId, state] of this.sectionStates) {
      if (state.highlightDecoration && state.matchPositions) {
        const fileName = editor.document.fileName;
        const ranges = state.matchPositions
          .filter((m: any) => m.fileName === fileName)
          .map((m: any) => m.range);

        if (ranges.length > 0 && state.highlightDecoration) {
          editor.setDecorations(state.highlightDecoration, ranges);
        }

        // 現在のマッチが表示されているファイルなら、現在マッチの装飾も適用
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
