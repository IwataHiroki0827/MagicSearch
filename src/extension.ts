import * as vscode from 'vscode';

// 他モジュールのインポート
import { MagicSearchSidebarView } from './view/MagicSearchSidebarView';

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
}

// 拡張機能が無効かされたときに呼び出される関数
export function deactivate() {}
