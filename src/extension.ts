import * as vscode from 'vscode';

// 他モジュールのインポート
import { MagicSearchSidebarView } from './view/MagicSearchSidebarView';
import { MagicSearchController } from './controller/MagicSearchController';

// 拡張期の有効化時に呼び出される関数
export function activate(context: vscode.ExtensionContext) {
	console.log('[MagicSearch] activate called');

  	// Webviewビューのプロバイダーを登録
  	// 'MagicSearchView' というIDでサイドバーにWebviewを表示できるようにする
	// MagicSearchSidebarViewは./view/MagicSearchSidebarView.tsに定義
  	context.subscriptions.push(
  		vscode.window.registerWebviewViewProvider(
			'MagicSearchView',
			new MagicSearchSidebarView(context.extensionUri))
  	);

	// ★ アクティブエディタ変更時のイベントリスナー
	vscode.window.onDidChangeActiveTextEditor(editor => {
		if (!editor) return;

		// ★ ファイル切り替え時の自動インデックス更新が抑制されている場合はスキップ
		if (MagicSearchController.isSuppressAutoIndexUpdate()) {
			console.log('[extension.ts] Auto index update suppressed');
			// ハイライトのみ適用してインデックスは変更しない
			MagicSearchController.applyExistingHighlights(editor);
			return;
		}

		// 既存のハイライトを新しいエディタに適用
		MagicSearchController.applyExistingHighlights(editor);

		// 各セクションの現在マッチの更新処理
		for (const [sectionId, state] of MagicSearchController.getAllSectionStates()) {
			const fileName = editor.document.fileName;
			const fileMatches = state.matchPositions
				.map((m: any, idx: number) => ({ ...m, idx }))
				.filter((m: any) => m.fileName === fileName);

			if (fileMatches.length > 0) {
				// ★ ファイル内の最初のマッチを強調表示
				state.currentIndex = fileMatches[0].idx;
				MagicSearchController.selectAndDecorate(editor, state.color || '#ffff00', state);
			}
		}
	});

	// ★ 新しいエディタが表示された時のイベントリスナー（分割表示対応）
	vscode.window.onDidChangeVisibleTextEditors(editors => {
		// 新しく表示されたエディタに既存のハイライトを適用
		editors.forEach(editor => {
			MagicSearchController.applyExistingHighlights(editor);
		});
	});
}

// 拡張機能が無効かされたときに呼び出される関数
export function deactivate() {}
