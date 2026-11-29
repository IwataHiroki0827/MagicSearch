import * as vscode from 'vscode';
import { MagicSearchController } from '../controller/MagicSearchController';
import { CONFIG } from '../constants/Config';
import { isSupportedScheme } from '../utils/FileUtils';

/**
 * VSCode エディター関連のイベントハンドラーを管理するクラス
 */
export class EditorEventHandlers {
  private static staleFiles = new Set<string>();
  private static debounceTimers = new Map<string, NodeJS.Timeout>();
  /**
   * アクティブエディター変更時のハンドラー
   */
  static createActiveEditorChangeHandler() {
    return async (editor: vscode.TextEditor | undefined) => {
      if (!editor) {
        return;
      }

      try {
        const fileName = editor.document.fileName;

        // ファイルが古くなっていたら再検索
        if (this.staleFiles.has(fileName)) {
          console.log(`File ${fileName} is stale, refreshing...`);
          await this.refreshStaleFile(fileName, editor.document);
          this.staleFiles.delete(fileName);
        }

        // 既存のハイライトを新しいエディタに適用する。
        // 「今の位置」は変えない(変えると画面の表示とずれ、1 件置換が別の箇所を置換していた)
        MagicSearchController.applyExistingHighlights(editor);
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
   * ドキュメント変更時のハンドラー（デバウンス付き）
   */
  static createDocumentChangeHandler() {
    return (event: vscode.TextDocumentChangeEvent) => {
      const document = event.document;

      // サポート対象外のスキームはスキップ
      if (!isSupportedScheme(document.uri)) {
        return;
      }

      const fileName = document.fileName;

      // 範囲検索の範囲は、デバウンスを待たずに編集のたびにずらす
      MagicSearchController.adjustRangesForChanges(document, event.contentChanges);

      // 表示中のエディタを探す
      const visibleEditor = vscode.window.visibleTextEditors.find(
        editor => editor.document === document
      );

      if (!visibleEditor) {
        // 非表示ファイルは無効化フラグを立てる
        this.staleFiles.add(fileName);
        console.log(`Marked file as stale: ${fileName}`);
        return;
      }

      // 既存のタイマーをクリア
      const existingTimer = this.debounceTimers.get(fileName);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      // デバウンス処理
      const timer = setTimeout(async () => {
        try {
          console.log(`Updating highlights for file: ${fileName}`);
          await this.updateHighlightsForFile(document);
        } catch (error) {
          console.error(`Error updating highlights for ${fileName}:`, error);
        } finally {
          this.debounceTimers.delete(fileName);
        }
      }, CONFIG.UI.DOCUMENT_CHANGE_DEBOUNCE);

      this.debounceTimers.set(fileName, timer);
    };
  }

  /**
   * ファイル内のハイライトを更新
   */
  private static async updateHighlightsForFile(document: vscode.TextDocument): Promise<void> {
    const fileName = document.fileName;
    const allStates = MagicSearchController.getAllSectionStates();

    for (const [sectionId, state] of allStates) {
      // 検索の途中のセクションは、reSearchInFile が文書を預かり、検索が終わってから検索し直す

      // 検索パラメータがない場合はスキップ（初回検索前）。最初の検索の途中は預けるので通す
      if (!state.searchParams && !state.isSearching) {
        continue;
      }

      // ファイル内の検索を再実行（マッチが0件でも実行）
      await MagicSearchController.reSearchInFile(sectionId, document);
    }
  }

  /**
   * 古くなったファイルを再検索
   */
  private static async refreshStaleFile(
    _fileName: string,
    document: vscode.TextDocument
  ): Promise<void> {
    await this.updateHighlightsForFile(document);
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

    const documentChangeListener = vscode.workspace.onDidChangeTextDocument(
      this.createDocumentChangeHandler()
    );

    const editorCloseListener = vscode.workspace.onDidCloseTextDocument(
      this.createDocumentCloseHandler()
    );

    context.subscriptions.push(
      activeEditorListener,
      visibleEditorsListener,
      documentChangeListener,
      editorCloseListener
    );

    console.log('MagicSearch: All event handlers registered including document change tracking');
  }
}
