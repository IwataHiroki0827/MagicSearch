import * as vscode from 'vscode';

/**
 * 検索処理を担当するコントローラークラス
 * セクションごとに状態を保持するように変更
 */
export class MagicSearchController {
  // セクションごとの状態管理
  private static sectionStates: Map<string, {
    matchPositions: { fileName: string, range: vscode.Range }[],
    currentIndex: number,
    currentDecoration?: vscode.TextEditorDecorationType,
    highlightDecoration?: vscode.TextEditorDecorationType,
    color?: string
  }> = new Map();

  // ファイル切り替え時の自動インデックス更新を抑制するフラグ
  private static suppressAutoIndexUpdate = false;

  /**
   * メインの検索処理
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
    tabsOnlyMode?: boolean
  ) {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !query?.trim()) return;

    const doc = editor.document;
    const searchText = text ?? doc.getText();

    // 状態初期化
    if (!this.sectionStates.has(sectionId)) {
      this.sectionStates.set(sectionId, {
        matchPositions: [],
        currentIndex: 0,
        currentDecoration: undefined,
        highlightDecoration: undefined
      });
    }

    const matches = await this.getMatchPositions(query, caseSensitive, word, regex, baseOffset, searchText, rangeMode, includePattern, excludePattern, tabsOnlyMode);
    const state = this.sectionStates.get(sectionId)!;
    state.matchPositions = matches ?? [];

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
    } else {
      // 通常の検索処理
      if (direction === 'down') {
        newIndex = (state.currentIndex + 1) % matches.length;
      } else if (direction === 'up') {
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
    }

    state.currentIndex = Math.max(0, Math.min(newIndex, matches.length - 1));

    this.applyHighlightToAllEditors(color, state);
    await this.selectAndDecorate(editor, color, state);
  }

  /**
   * マッチ箇所を取得
   */
  private static async getMatchPositions(
    query: string,
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    baseOffset: number = 0,
    searchText?: string,
    rangeMode?: boolean,
    includePattern?: string,
    excludePattern?: string,
    tabsOnlyMode?: boolean
  ): Promise<{ fileName: string, range: vscode.Range }[]> {
    const result: { fileName: string, range: vscode.Range }[] = [];
    let uris: vscode.Uri[] = [];

    // 範囲検索モードならアクティブファイルのみ、それ以外はタブモードに応じて処理
    if (rangeMode && vscode.window.activeTextEditor) {
      uris = [vscode.window.activeTextEditor.document.uri];
    } else if (tabsOnlyMode) {
      // タブ表示ファイルのみモード：現在開いているエディタのファイルのみを対象
      uris = vscode.window.visibleTextEditors.map(editor => editor.document.uri);
      // 重複を除去
      const uniqueUris = new Map();
      uris.forEach(uri => uniqueUris.set(uri.toString(), uri));
      uris = Array.from(uniqueUris.values());
    } else {
      // プロジェクト全体モード：全ファイルを対象（従来の処理）
      // バイナリファイルを除外してファイルを検索
      const excludePatternDefault = '**/{node_modules,*.vsix,*.zip,*.exe,*.dll,*.png,*.jpg,*.jpeg,*.gif,*.bmp,*.ico,*.tiff,*.svg,*.pdf}/**';
      uris = await vscode.workspace.findFiles('**/*', excludePatternDefault);
      
      // さらにフィルタリングでバイナリファイルを除外
      const binaryExtensions = ['.vsix', '.zip', '.exe', '.dll', '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.tiff', '.svg', '.pdf', '.bin', '.dat'];
      uris = uris.filter(uri => {
        const fileName = uri.fsPath.toLowerCase();
        return !binaryExtensions.some(ext => fileName.endsWith(ext));
      });
      
      // ユーザー指定のフィルターを適用
      uris = this.applyUserFilters(uris, includePattern, excludePattern);
    }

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

    for (const uri of uris) {
      try {
        // バイナリファイルやサポートされていないスキームをスキップ
        if (uri.scheme !== 'file' && uri.scheme !== 'untitled') {
          console.log('Skipping unsupported URI scheme:', uri.scheme, uri.toString());
          continue;
        }
        
        const doc = await vscode.workspace.openTextDocument(uri);
        let text = doc.getText();
        let offset = 0;
        // 範囲検索時のsearchText/baseOffsetを使用
        if (rangeMode && searchText && baseOffset >= 0 && doc === vscode.window.activeTextEditor?.document) {
          text = searchText;
          offset = baseOffset;
        }
        let match;
        while ((match = re.exec(text))) {
          if (match[0].length === 0) {
            re.lastIndex++;
            continue;
          }
          const startPos = doc.positionAt(offset + match.index);
          const endPos = doc.positionAt(offset + match.index + match[0].length);
          result.push({ fileName: uri.fsPath, range: new vscode.Range(startPos, endPos) });
        }
      } catch (error) {
        console.warn('Error processing file:', uri.toString(), error);
        // エラーが発生したファイルはスキップして続行
        continue;
      }
    }
    result.sort((a, b) => {
      if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
      if (a.range.start.line !== b.range.start.line) return a.range.start.line - b.range.start.line;
      return a.range.start.character - b.range.start.character;
    });
    return result;
  }

  /**
   * ユーザー指定のフィルターを適用
   */
  private static applyUserFilters(uris: vscode.Uri[], includePattern?: string, excludePattern?: string): vscode.Uri[] {
    let filteredUris = uris;
    
    // Includeパターンを適用
    if (includePattern && includePattern.trim()) {
      const includePatterns = includePattern.split(',').map(p => p.trim()).filter(p => p);
      if (includePatterns.length > 0) {
        filteredUris = filteredUris.filter(uri => {
          const fileName = uri.fsPath;
          const baseName = fileName.split(/[\\\/]/).pop() || '';
          return includePatterns.some(pattern => {
            // シンプルなワイルドカードマッチング
            if (pattern.includes('*')) {
              const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
              const regex = new RegExp(`^${regexPattern}$`, 'i');
              return regex.test(baseName) || regex.test(fileName);
            } else {
              // 完全一致または部分一致
              return baseName.toLowerCase().includes(pattern.toLowerCase()) ||
                     fileName.toLowerCase().includes(pattern.toLowerCase());
            }
          });
        });
      }
    }
    
    // Excludeパターンを適用
    if (excludePattern && excludePattern.trim()) {
      const excludePatterns = excludePattern.split(',').map(p => p.trim()).filter(p => p);
      if (excludePatterns.length > 0) {
        filteredUris = filteredUris.filter(uri => {
          const fileName = uri.fsPath;
          const baseName = fileName.split(/[\\\/]/).pop() || '';
          return !excludePatterns.some(pattern => {
            // シンプルなワイルドカードマッチング
            if (pattern.includes('*')) {
              const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.');
              const regex = new RegExp(`^${regexPattern}$`, 'i');
              return regex.test(baseName) || regex.test(fileName);
            } else {
              // 完全一致または部分一致
              return baseName.toLowerCase().includes(pattern.toLowerCase()) ||
                     fileName.toLowerCase().includes(pattern.toLowerCase());
            }
          });
        });
      }
    }
    
    console.log(`Filtered ${uris.length} files to ${filteredUris.length} files`);
    if (includePattern) console.log('Include pattern:', includePattern);
    if (excludePattern) console.log('Exclude pattern:', excludePattern);
    
    return filteredUris;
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
