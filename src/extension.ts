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

	vscode.window.onDidChangeActiveTextEditor(editor => {
		if (!editor) return;
		for (const [sectionId, state] of MagicSearchController.getAllSectionStates()) {
			// このエディタのファイルにマッチがある場合のみ
			const fileName = editor.document.fileName;
			const fileMatches = state.matchPositions
				.map((m: any, idx: number) => ({ ...m, idx }))
				.filter((m: any) => m.fileName === fileName);

			if (fileMatches.length > 0) {
				// ★ ファイル内の最初のマッチを強調表示
				state.currentIndex = fileMatches[0].idx;
				MagicSearchController.applyHighlight(editor, state.color || '#ffff00', state);
				MagicSearchController.selectAndDecorate(editor, state.color || '#ffff00', state);
			} else {
				// ★ このファイルにマッチがなければ強調表示を解除
				MagicSearchController.applyHighlight(editor, state.color || '#ffff00', { ...state, matchPositions: [] });
				MagicSearchController.selectAndDecorate(editor, state.color || '#ffff00', { ...state, matchPositions: [] });
			}
		}
	});
}

// 拡張機能が無効かされたときに呼び出される関数
export function deactivate() {}
