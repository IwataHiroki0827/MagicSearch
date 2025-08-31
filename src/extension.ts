import * as vscode from 'vscode';
import { MagicSearchSidebarView } from './view/MagicSearchSidebarView';
import { MagicSearchController } from './controller/MagicSearchController';
import { createStartSearchCommand } from './commands/StartSearchCommand';
import { EditorEventHandlers } from './events/EditorEventHandlers';
import { CONFIG } from './constants/Config';

/**
 * サイドバービューの参照を保持
 */
let sidebarViewProvider: MagicSearchSidebarView;

/**
 * 拡張機能の有効化時に呼び出される関数
 */
export function activate(context: vscode.ExtensionContext): void {
  console.log('MagicSearch extension activating...');

  // Webviewビューのプロバイダーを登録
  sidebarViewProvider = new MagicSearchSidebarView(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      CONFIG.VSCODE.WEBVIEW_VIEW_ID,
      sidebarViewProvider
    )
  );

  // コマンドを登録
  registerCommands(context);

  // イベントハンドラーを登録
  EditorEventHandlers.registerAllHandlers(context);

  console.log('MagicSearch extension activated');
}

/**
 * コマンドを登録
 */
function registerCommands(context: vscode.ExtensionContext): void {
  const startSearchCommand = vscode.commands.registerCommand(
    'magicsearch.startSearch',
    createStartSearchCommand(sidebarViewProvider)
  );

  context.subscriptions.push(startSearchCommand);
}

/**
 * 拡張機能が無効化されたときに呼び出される関数
 */
export function deactivate(): void {
  console.log('MagicSearch extension deactivating...');
  
  try {
    // 全セクションのハイライトをクリア（メモリリーク防止）
    const allStates = MagicSearchController.getAllSectionStates();
    if (allStates) {
      for (const [sectionId] of allStates) {
        MagicSearchController.clearHighlight(sectionId);
      }
    }
    console.log('MagicSearch extension deactivated');
  } catch (error) {
    console.error('Error during deactivation cleanup:', error);
  }
}
