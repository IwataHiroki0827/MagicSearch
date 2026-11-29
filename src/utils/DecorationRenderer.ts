import * as vscode from 'vscode';
import type { SectionState } from '../types';

/**
 * セクションのハイライトをエディタに描く処理を 1 か所に集める。
 *
 * 決まり:
 * - 見えているエディタすべてに、そのファイルの一致を設定する。一致が 0 件のエディタには空を設定する
 *   (設定しないと、前の検索や編集前のハイライトが残る)
 * - 「今の位置」の枠は、↑↓・結果のクリックで移動した後だけ出す(state.showCurrent)
 */

/** 描画の出口。テストではここを差し替えて、何が描かれたかを記録する */
export const DecorationSink = {
  apply(editor: vscode.TextEditor, type: vscode.TextEditorDecorationType, ranges: readonly vscode.Range[]): void {
    editor.setDecorations(type, ranges);
  },
};

export function renderSectionInEditor(editor: vscode.TextEditor, state: SectionState): void {
  const fileName = editor.document.fileName;
  if (state.highlightDecoration) {
    const ranges = state.matchPositions.filter(m => m.fileName === fileName).map(m => m.range);
    DecorationSink.apply(editor, state.highlightDecoration, ranges);
  }
  if (state.currentDecoration) {
    const current = state.showCurrent ? state.matchPositions[state.currentIndex] : undefined;
    DecorationSink.apply(
      editor,
      state.currentDecoration,
      current && current.fileName === fileName ? [current.range] : []
    );
  }
}

export function renderSection(state: SectionState): void {
  for (const editor of vscode.window.visibleTextEditors) {
    renderSectionInEditor(editor, state);
  }
}

export function clearSectionDecorations(state: SectionState): void {
  for (const editor of vscode.window.visibleTextEditors) {
    if (state.highlightDecoration) {
      DecorationSink.apply(editor, state.highlightDecoration, []);
    }
    if (state.currentDecoration) {
      DecorationSink.apply(editor, state.currentDecoration, []);
    }
  }
}
