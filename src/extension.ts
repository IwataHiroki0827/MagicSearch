import * as vscode from 'vscode';
import { MagicSearchSidebarView } from './view/MagicSearchSidebarView';
import { MagicSearchController } from './controller/MagicSearchController';

// サイドバービューの参照を保持
let sidebarViewProvider: MagicSearchSidebarView;

// 拡張機能の有効化時に呼び出される関数
export function activate(context: vscode.ExtensionContext) {
  	// Webviewビューのプロバイダーを登録
  	sidebarViewProvider = new MagicSearchSidebarView(context.extensionUri);
  	context.subscriptions.push(
  		vscode.window.registerWebviewViewProvider(
			'MagicSearchView',
			sidebarViewProvider)
  	);

	// 右クリックメニューのコマンドを登録
	const startSearchCommand = vscode.commands.registerCommand('magicsearch.startSearch', () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor) {
			vscode.window.showErrorMessage('アクティブなエディタがありません');
			return;
		}

		const selection = editor.selection;
		if (selection.isEmpty) {
			vscode.window.showErrorMessage('テキストが選択されていません');
			return;
		}

		const selectedText = editor.document.getText(selection);
		if (!selectedText.trim()) {
			vscode.window.showErrorMessage('有効なテキストが選択されていません');
			return;
		}

		// ランダムな鮮やかな色を生成（カラーパレットの右上の明るく彩度の高い色）
		const brightColors = [
			'#ff0080', // 鮮やかなマゼンタ
			'#ff0040', // 鮮やかなピンク
			'#ff8000', // 鮮やかなオレンジ
			'#ffff00', // 鮮やかな黄色
			'#80ff00', // 鮮やかなライムグリーン
			'#00ff00', // 鮮やかな緑
			'#00ff80', // 鮮やかなスプリンググリーン
			'#00ffff', // 鮮やかなシアン
			'#0080ff', // 鮮やかなスカイブルー
			'#0000ff', // 鮮やかな青
			'#8000ff', // 鮮やかな紫
			'#ff00ff', // 鮮やかなマジェンタ
			'#ff4000', // 鮮やかな赤オレンジ
			'#ff0000', // 鮮やかな赤
			'#c0ff00', // 鮮やかな黄緑
		];
		const randomColor = brightColors[Math.floor(Math.random() * brightColors.length)];

		// サイドバーに新しいセクションを追加し、検索を実行するメッセージを送信
		sidebarViewProvider.startSearchWithSelection(selectedText, randomColor);

		// MagicSearchサイドバーにフォーカスを移動
		vscode.commands.executeCommand('MagicSearchView.focus');
	});

	context.subscriptions.push(startSearchCommand);

	// アクティブエディタ変更時のイベントリスナー（最適化対応版）
	const activeEditorListener = vscode.window.onDidChangeActiveTextEditor(editor => {
		if (!editor) return;

		try {
			// ファイル切り替え時の自動インデックス更新が抑制されている場合はスキップ
			if (MagicSearchController.isSuppressAutoIndexUpdate()) {
				// ハイライトのみ適用してインデックスは変更しない
				MagicSearchController.applyExistingHighlights(editor);
				return;
			}

			// 既存のハイライトを新しいエディタに適用
			MagicSearchController.applyExistingHighlights(editor);

			// 各セクションの現在マッチの更新処理（最適化版対応）
			const allStates = MagicSearchController.getAllSectionStates();
			if (!allStates) {
				console.log('No section states found');
				return;
			}

			for (const [sectionId, state] of allStates) {
				// 検索中の場合はスキップ
				if (state.isSearching) {
					console.log(`Section ${sectionId} is still searching, skipping update`);
					continue;
				}

				// matchPositionsが存在し、配列であることを確認
				if (!state.matchPositions || !Array.isArray(state.matchPositions) || state.matchPositions.length === 0) {
					continue;
				}

				const fileName = editor.document.fileName;
				const fileMatches = state.matchPositions
					.map((m: any, idx: number) => ({ ...m, idx }))
					.filter((m: any) => m && m.fileName === fileName);

				if (fileMatches.length > 0) {
				try {
				// ファイル内の最初のマッチのインデックスを設定のみ（ジャンプしない）
				const firstMatch = fileMatches[0];
				state.currentIndex = firstMatch.idx;

				// ★ ジャンプと強調表示は実行しない（selectAndDecorateを呼ばない）
				console.log(`Set index to ${firstMatch.idx} for file ${fileName} without jumping`);
				} catch (error) {
				console.error(`Error updating section ${sectionId}:`, error);
				}
				}
			}
		} catch (error) {
			console.error('Error in activeTextEditor change handler:', error);
		}
	});

	// 新しいエディタが表示された時のイベントリスナー（最適化対応版）
	const visibleEditorsListener = vscode.window.onDidChangeVisibleTextEditors(editors => {
		try {
			// 新しく表示されたエディタに既存のハイライトを適用
			editors.forEach(editor => {
				if (editor && editor.document) {
					MagicSearchController.applyExistingHighlights(editor);
				}
			});
		} catch (error) {
			console.error('Error in visibleTextEditors change handler:', error);
		}
	});

	// エディタが閉じられた時の処理（メモリリーク防止）
	const editorCloseListener = vscode.workspace.onDidCloseTextDocument(document => {
		try {
			// 必要に応じてクリーンアップ処理を追加
			console.log(`Document closed: ${document.fileName}`);
		} catch (error) {
			console.error('Error in document close handler:', error);
		}
	});

	// イベントリスナーをコンテキストに追加（拡張機能無効化時に自動クリーンアップ）
	context.subscriptions.push(activeEditorListener);
	context.subscriptions.push(visibleEditorsListener);
	context.subscriptions.push(editorCloseListener);

	// デバッグ用：拡張機能起動ログ
	console.log('MagicSearch extension activated');
}

// 拡張機能が無効化されたときに呼び出される関数
export function deactivate() {
	console.log('MagicSearch extension deactivated');

	try {
		// 全セクションのハイライトをクリア（メモリリーク防止）
		const allStates = MagicSearchController.getAllSectionStates();
		if (allStates) {
			for (const [sectionId] of allStates) {
				MagicSearchController.clearHighlight(sectionId);
			}
		}
	} catch (error) {
		console.error('Error during deactivation cleanup:', error);
	}
}
