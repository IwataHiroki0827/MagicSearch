import * as vscode from 'vscode';
import { MagicSearchController } from '../controller/MagicSearchController';

/**
 * VSCode エディター関連のイベントハンドラーを管理するクラス
 */
export class EditorEventHandlers {
  /**
   * アクティブエディター変更時のハンドラー
   */
  static createActiveEditorChangeHandler() {
    return (editor: vscode.TextEditor | undefined) => {
      if (!editor) return;

      try {
        // ファイル切り替え時の自動インデックス更新が抑制されている場合はスキップ
        if (MagicSearchController.isSuppressAutoIndexUpdate()) {
          MagicSearchController.applyExistingHighlights(editor);
          return;
        }

        // 既存のハイライトを新しいエディタに適用
        MagicSearchController.applyExistingHighlights(editor);

        // 各セクションの現在マッチの更新処理
        this.updateSectionStates(editor);
      } catch (error) {
        console.error('Error in activeTextEditor change handler:', error);
      }
    };
  }

  /**
   * 表示エディター変更時のハンドラー
   */
  static createVisibleEditorsChangeHandler() {
    return (editors: readonly vscode.TextEditor[]) => {
      try {
        editors.forEach(editor => {
          if (editor?.document) {
            MagicSearchController.applyExistingHighlights(editor);
          }
        });
      } catch (error) {
        console.error('Error in visibleTextEditors change handler:', error);
      }
    };
  }

  /**
   * ドキュメント閉じる時のハンドラー
   */
  static createDocumentCloseHandler() {
    return (document: vscode.TextDocument) => {
      try {
        console.log(`Document closed: ${document.fileName}`);
        // 必要に応じて追加のクリーンアップ処理
      } catch (error) {
        console.error('Error in document close handler:', error);
      }
    };
  }

  /**
   * セクション状態の更新処理
   */
  private static updateSectionStates(editor: vscode.TextEditor) {
    const allStates = MagicSearchController.getAllSectionStates();
    if (!allStates) {
      console.log('No section states found');
      return;
    }

    for (const [sectionId, state] of allStates) {
      if (state.isSearching) {
        console.log(`Section ${sectionId} is still searching, skipping update`);
        continue;
      }

      if (!state.matchPositions || !Array.isArray(state.matchPositions) || state.matchPositions.length === 0) {
        continue;
      }

      const fileName = editor.document.fileName;
      const fileMatches = state.matchPositions
        .map((m: any, idx: number) => ({ ...m, idx }))
        .filter((m: any) => m?.fileName === fileName);

      if (fileMatches.length > 0) {
        try {
          // ファイル内の最初のマッチのインデックスを設定（ジャンプしない）
          const firstMatch = fileMatches[0];
          state.currentIndex = firstMatch.idx;
          console.log(`Set index to ${firstMatch.idx} for file ${fileName} without jumping`);
        } catch (error) {
          console.error(`Error updating section ${sectionId}:`, error);
        }
      }
    }
  }

  /**
   * すべてのイベントハンドラーを登録
   */
  static registerAllHandlers(context: vscode.ExtensionContext) {
    const activeEditorListener = vscode.window.onDidChangeActiveTextEditor(
      this.createActiveEditorChangeHandler()
    );
    
    const visibleEditorsListener = vscode.window.onDidChangeVisibleTextEditors(
      this.createVisibleEditorsChangeHandler()
    );
    
    const editorCloseListener = vscode.workspace.onDidCloseTextDocument(
      this.createDocumentCloseHandler()
    );

    context.subscriptions.push(
      activeEditorListener,
      visibleEditorsListener,
      editorCloseListener
    );
  }
}
