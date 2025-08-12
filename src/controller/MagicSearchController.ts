import * as vscode from 'vscode';

/**
 * 検索処理を担当するコントローラークラス
 * セクションごとに状態を保持するように変更
 */
export class MagicSearchController {
  // セクションごとの状態管理
  private static sectionStates: Map<string, {
    matchPositions: vscode.Range[],
    currentIndex: number,
    currentDecoration?: vscode.TextEditorDecorationType,
    highlightDecoration?: vscode.TextEditorDecorationType
  }> = new Map();

  /**
   * メインの検索処理
   */
  public static search(
    sectionId: string,
    query: string,
    direction: 'up' | 'down' | undefined,
    color: string = '#ffff00',
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    text?: string,
    baseOffset: number = 0
  ) {
    console.log(`[MagicSearchController] search called. sectionId="${sectionId}", query="${query}", direction="${direction}", color="${color}", caseSensitive=${caseSensitive}, word=${word}, regex=${regex}`);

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
    const state = this.sectionStates.get(sectionId)!;

    // マッチ箇所を取得
    state.matchPositions = this.getMatchPositions(query, searchText, caseSensitive, word, regex, baseOffset, doc);

    this.applyHighlight(editor, color, state);

    vscode.window.setStatusBarMessage(`一致: ${state.matchPositions.length}件`, 2000);
    if (state.matchPositions.length === 0) {
      state.currentIndex = 0;
      return;
    }

    this.updateCurrentIndex(direction, state);
    this.selectAndDecorate(editor, color, state);

    vscode.window.setStatusBarMessage(
      `一致: ${state.matchPositions.length}件 (${state.currentIndex + 1}/${state.matchPositions.length})`,
      2000
    );
  }

  /**
   * マッチ箇所を取得
   */
  private static getMatchPositions(
    query: string,
    text: string,
    caseSensitive?: boolean,
    word?: boolean,
    regex?: boolean,
    baseOffset: number = 0,
    doc?: vscode.TextDocument
  ): vscode.Range[] {
    if (!doc || !query) return [];

    const result: vscode.Range[] = [];

    let flags = 'g';
    if (caseSensitive !== true) flags += 'i';
    if (regex) flags += 'm';

    let pattern = query;

    if (!regex) {
      // リテラルとしてエスケープ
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

    let match;
    while ((match = re.exec(text))) {
      if (match[0].length === 0) {
        re.lastIndex++; // 無限ループ防止
        continue;
      }
      // baseOffsetを加味
      const startPos = doc.positionAt(baseOffset + match.index);
      const endPos = doc.positionAt(baseOffset + match.index + match[0].length);
      result.push(new vscode.Range(startPos, endPos));
    }

    return result;
  }

  /**
   * 常時ハイライトを適用
   */
  private static applyHighlight(editor: vscode.TextEditor, color: string, state: any) {
    if (state.highlightDecoration) {
      editor.setDecorations(state.highlightDecoration, []);
      state.highlightDecoration.dispose();
    }
    state.highlightDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '40',
      borderRadius: '2px',
    });
    editor.setDecorations(state.highlightDecoration, state.matchPositions);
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
  private static selectAndDecorate(editor: vscode.TextEditor, color: string, state: any) {
    const currentRange = state.matchPositions[state.currentIndex];

    if (state.currentDecoration) {
      editor.setDecorations(state.currentDecoration, []);
      state.currentDecoration.dispose();
    }
    state.currentDecoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '80',
      border: '1px solid orange',
      borderRadius: '2px',
    });

    editor.selection = new vscode.Selection(
      currentRange.start,
      currentRange.end
    );
    editor.revealRange(currentRange, vscode.TextEditorRevealType.InCenter);
    editor.setDecorations(state.currentDecoration, [currentRange]);
  }

  /**
   * セクションごとの状態取得（外部用）
   */
  public static getSectionState(sectionId: string) {
    return this.sectionStates.get(sectionId);
  }

  /**
   * ジャンプ処理
   */
  public static jumpTo(sectionId: string, index: number, color: string) {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const state = this.getSectionState(sectionId);
    if (!state || !state.matchPositions[index]) return;
    state.currentIndex = index;
    this.selectAndDecorate(editor, color, state);
  }

  /**
   * 指定セクションのハイライトを解除
   */
  public static clearHighlight(sectionId: string) {
    const state = this.sectionStates.get(sectionId);
    const editor = vscode.window.activeTextEditor;
    if (state && editor) {
      if (state.highlightDecoration) {
        editor.setDecorations(state.highlightDecoration, []);
        state.highlightDecoration.dispose();
        state.highlightDecoration = undefined;
      }
      if (state.currentDecoration) {
        editor.setDecorations(state.currentDecoration, []);
        state.currentDecoration.dispose();
        state.currentDecoration = undefined;
      }
    }
    // 状態は削除しない（呼び出し元で削除）
  }
}
