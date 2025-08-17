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
    color?: string // ← 追加
  }> = new Map();

  // ★ ファイル切り替え時の自動インデックス更新を抑制するフラグ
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
    originalTotalMatches?: number
  ) {
    console.log(`[MagicSearchController] search called. sectionId="${sectionId}", query="${query}", direction="${direction}", color="${color}", afterReplace=${afterReplace}`);

    const editor = vscode.window.activeTextEditor;
    if (!editor || !query) return;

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

    // ★ getMatchPositionsにsearchTextとbaseOffsetを渡す
    const matches = await this.getMatchPositions(query, caseSensitive, word, regex, baseOffset, searchText, rangeMode);
    const state = this.sectionStates.get(sectionId)!;
    state.matchPositions = matches ?? [];

    if (!matches || matches.length === 0) {
      state.currentIndex = 0;
      return;
    }

    let newIndex = 0;

    // ★ 置換後の特別な処理
    if (afterReplace && replacedIndex !== undefined && replacedPosition && replacedFileName && originalTotalMatches) {
      // 置換された位置より後の最初のマッチを探す
      newIndex = matches.findIndex(m => {
        // ファイル名で比較
        if (m.fileName !== replacedFileName) return m.fileName > replacedFileName;
        // 同じファイル内なら位置で比較
        if (m.range.start.line !== replacedPosition.line) return m.range.start.line > replacedPosition.line;
        return m.range.start.character > replacedPosition.character;
      });

      // 見つからなければ最初のマッチ（ループ）
      if (newIndex === -1) {
        newIndex = 0;
      }
      
      console.log(`[MagicSearchController] After replace: replacedIndex=${replacedIndex}, newIndex=${newIndex}, totalBefore=${originalTotalMatches}, totalAfter=${matches.length}`);
    } else {
      // ★ 通常の検索処理
      const cursorPos = editor.selection.active;

      if (direction === 'down') {
        // 現在のインデックスの次に進む
        newIndex = (state.currentIndex + 1) % matches.length;
      } else if (direction === 'up') {
        // 現在のインデックスの前に戻る
        const nextIndex = (state.currentIndex - 1 + matches.length) % matches.length;
        const currentMatch = matches[state.currentIndex];
        const nextMatch = matches[nextIndex];
        
        console.log(`[MagicSearchController] UP search: currentIndex=${state.currentIndex}, nextIndex=${nextIndex}`);
        console.log(`[MagicSearchController] currentMatch.fileName=${currentMatch?.fileName}`);
        console.log(`[MagicSearchController] nextMatch.fileName=${nextMatch?.fileName}`);
        
        // ファイルが変わる場合の特別処理
        if (currentMatch && nextMatch && currentMatch.fileName !== nextMatch.fileName) {
          console.log(`[MagicSearchController] File change detected! Moving to last match in ${nextMatch.fileName}`);
          // 移動先ファイルの最後のマッチを探す
          const targetFileName = nextMatch.fileName;
          const fileMatches = matches
            .map((m, idx) => ({ match: m, index: idx }))
            .filter(item => item.match.fileName === targetFileName);
          
          console.log(`[MagicSearchController] fileMatches in ${targetFileName}:`, fileMatches.map(fm => fm.index));
          
          if (fileMatches.length > 0) {
            // ファイル内の最後のマッチに移動
            newIndex = fileMatches[fileMatches.length - 1].index;
            console.log(`[MagicSearchController] Setting newIndex to last match: ${newIndex}`);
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
        if (newIndex === -1) newIndex = 0; // なければ先頭
      }
    }

    state.currentIndex = newIndex;

    // ★ 全エディタでハイライトを適用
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
    rangeMode?: boolean // ←追加
  ): Promise<{ fileName: string, range: vscode.Range }[]> {
    const result: { fileName: string, range: vscode.Range }[] = [];
    let uris: vscode.Uri[] = [];

    // ★ 範囲検索モードならアクティブファイルのみ、それ以外は全ファイル
    if (rangeMode && vscode.window.activeTextEditor) {
      uris = [vscode.window.activeTextEditor.document.uri];
    } else {
      uris = await vscode.workspace.findFiles('**/*', '**/node_modules/**');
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
      const doc = await vscode.workspace.openTextDocument(uri);
      let text = doc.getText();
      let offset = 0;
      // ★ 範囲検索時のみsearchText/baseOffsetを使う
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
    }
    result.sort((a, b) => {
      if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
      if (a.range.start.line !== b.range.start.line) return a.range.start.line - b.range.start.line;
      return a.range.start.character - b.range.start.character;
    });
    return result;
  }

  /**
   * ★ 全エディタに常時ハイライトを適用（修正版）
   */
  public static applyHighlightToAllEditors(color: string, state: any) {
    // 既存のハイライト装飾を削除
    if (state.highlightDecoration) {
      // 全エディタから既存のハイライトを削除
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
      // 現在のセクションの検索結果のみをハイライト
      const ranges = state.matchPositions
        .filter((m: any) => m.fileName === fileName)
        .map((m: any) => m.range);

      if (ranges.length > 0 && state.highlightDecoration) {
        editor.setDecorations(state.highlightDecoration, ranges);
      }
    });
  }

  /**
   * ★ 既存メソッドは全エディタ対応版を呼び出すように変更
   */
  public static applyHighlight(editor: vscode.TextEditor, color: string, state: any) {
    this.applyHighlightToAllEditors(color, state);
  }

  /**
   * 現在インデックスを更新
   */
  private static updateCurrentIndex(direction: 'up' | 'down' | undefined, state: any) {
    if (!direction) {
      // directionが指定されていない場合はcurrentIndexを変更しない
      return;
    }
    if (direction === 'down') {
      state.currentIndex = (state.currentIndex + 1) % state.matchPositions.length;
    } else if (direction === 'up') {
      state.currentIndex =
        (state.currentIndex - 1 + state.matchPositions.length) % state.matchPositions.length;
    }
  }

  /**
   * 選択・強調表示
   */
  public static async selectAndDecorate(editor: vscode.TextEditor, color: string, state: any) {
    const currentMatch = state.matchPositions[state.currentIndex];
    if (!currentMatch) return;
    const currentRange = currentMatch.range;

    console.log(`[MagicSearchController] selectAndDecorate: currentIndex=${state.currentIndex}`);
    console.log(`[MagicSearchController] currentMatch.fileName=${currentMatch.fileName}`);
    console.log(`[MagicSearchController] currentRange=${currentRange.start.line}:${currentRange.start.character}-${currentRange.end.character}`);
    console.log(`[MagicSearchController] editor.fileName=${editor.document.fileName}`);

    // ★ 現在のマッチのファイルがアクティブエディタと異なる場合はファイルを開く
    if (editor.document.fileName !== currentMatch.fileName) {
      console.log(`[MagicSearchController] Opening different file: ${currentMatch.fileName}`);
      // ★ ファイル切り替え時の自動インデックス更新を抑制
      this.suppressAutoIndexUpdate = true;
      const doc = await vscode.workspace.openTextDocument(currentMatch.fileName);
      editor = await vscode.window.showTextDocument(doc, { preview: false });
      // ★ フラグをクリア（少し遅らせてイベント処理が完了するのを待つ）
      setTimeout(() => {
        this.suppressAutoIndexUpdate = false;
      }, 100);
      console.log(`[MagicSearchController] File opened, new editor fileName: ${editor.document.fileName}`);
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
      backgroundColor: color + '99', // ← 透明度を0xCC(約80%)に変更
      border: '2px solid orange',    // ← 枠線を太くして目立たせる
      borderRadius: '2px',
    });

    // アクティブエディタでの選択とスクロール
    console.log(`[MagicSearchController] Setting selection to: ${currentRange.start.line}:${currentRange.start.character}-${currentRange.end.character}`);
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
    
    console.log(`[MagicSearchController] selectAndDecorate completed`);
  }

  /**
   * 自動インデックス更新抑制フラグの状態を取得
   */
  public static isSuppressAutoIndexUpdate(): boolean {
    return this.suppressAutoIndexUpdate;
  }

  /**
   * セクションごとの状態取得（外部用）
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
   * ★ 新規エディタが開かれた時に既存のハイライトを適用するメソッド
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
