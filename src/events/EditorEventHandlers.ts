import * as vscode from 'vscode';
import { MagicSearchController } from '../controller/MagicSearchController';
import { CONFIG } from '../constants/Config';
import { isSupportedScheme } from '../utils/FileUtils';

/**
 * VSCode エディター関連のイベントハンドラーを管理するクラス
 */
export class EditorEventHandlers {
  /** 編集されて、まだ検索し直していない文書(見えていない文書も含む) */
  private static pendingDocuments = new Set<vscode.TextDocument>();
  private static debounceTimer: NodeJS.Timeout | undefined;

  /**
   * アクティブエディター変更時のハンドラー
   */
  static createActiveEditorChangeHandler() {
    return (editor: vscode.TextEditor | undefined) => {
      if (!editor) {
        return;
      }
      try {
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
   * ドキュメント変更時のハンドラー(デバウンス付き)。
   * 見えていない文書の編集(全置換・複数ファイルの取り消し・ほかの拡張の編集)も検索し直す。
   * 以前は見えていない文書を「表示したときに検索し直す」印だけ付けていたので、
   * 全置換を Ctrl+Z で戻しても、開いていないファイルの一致が結果に戻らなかった
   */
  static createDocumentChangeHandler() {
    return (event: vscode.TextDocumentChangeEvent) => {
      const document = event.document;
      if (!isSupportedScheme(document.uri) || event.contentChanges.length === 0) {
        return;
      }

      // 範囲検索の範囲は、デバウンスを待たずに編集のたびにずらす
      MagicSearchController.adjustRangesForChanges(document, event.contentChanges);

      // 1 つのタイマーでまとめる。全置換で何千もの文書が一度に変わっても、検索し直しと描き直しは 1 回で済む
      this.pendingDocuments.add(document);
      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer);
      }
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = undefined;
        const documents = [...this.pendingDocuments];
        this.pendingDocuments.clear();
        this.reSearchDocuments(documents).catch(error => {
          console.error('Error re-searching edited documents:', error);
        });
      }, CONFIG.UI.DOCUMENT_CHANGE_DEBOUNCE);
    };
  }

  /** 編集された文書を、すべてのセクションで検索し直す */
  private static async reSearchDocuments(documents: vscode.TextDocument[]): Promise<void> {
    const open = documents.filter(d => !d.isClosed);
    if (open.length === 0) {
      return;
    }
    for (const [sectionId, state] of MagicSearchController.getAllSectionStates()) {
      // 検索パラメータがない場合はスキップ(初回検索前)。最初の検索の途中は預けるので通す
      if (!state.searchParams && !state.isSearching) {
        continue;
      }
      await MagicSearchController.reSearchDocuments(sectionId, open);
    }
  }

  /**
   * すべてのイベントハンドラーを登録
   */
  static registerAllHandlers(context: vscode.ExtensionContext) {
    context.subscriptions.push(
      vscode.window.onDidChangeActiveTextEditor(this.createActiveEditorChangeHandler()),
      vscode.window.onDidChangeVisibleTextEditors(this.createVisibleEditorsChangeHandler()),
      vscode.workspace.onDidChangeTextDocument(this.createDocumentChangeHandler()),
      // 拡張の終了・テストの後片付けで、待っているタイマーを止める
      { dispose: () => this.cancelPending() }
    );
  }

  private static cancelPending(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    this.pendingDocuments.clear();
  }
}
