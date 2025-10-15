import * as vscode from 'vscode';
import { MagicSearchSidebarView } from './view/MagicSearchSidebarView';
import { MagicSearchController } from './controller/MagicSearchController';
import { createStartSearchCommand } from './commands/StartSearchCommand';
import { EditorEventHandlers } from './events/EditorEventHandlers';
import { CONFIG } from './constants/Config';
import { DecorationCache } from './utils/DecorationCache';
import { Console } from 'console';

let sidebarViewProvider: MagicSearchSidebarView;

export function activate(context: vscode.ExtensionContext): void {
  console.log('MagicSearch extension activating...');

  sidebarViewProvider = new MagicSearchSidebarView(context.extensionUri);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      CONFIG.VSCODE.WEBVIEW_VIEW_ID,
      sidebarViewProvider
    )
  );

  registerCommands(context);

  EditorEventHandlers.registerAllHandlers(context);

  console.log('MagicSearch extension activated');
}

function registerCommands(context: vscode.ExtensionContext): void {
  const startSearchCommand = vscode.commands.registerCommand(
    'magicsearch.startSearch',
    createStartSearchCommand(sidebarViewProvider)
  );

  context.subscriptions.push(startSearchCommand);
}

export function deactivate(): void {
  console.log('MagicSearch extension deactivating...');

  try {
    const allStates = MagicSearchController.getAllSectionStates();
    if (allStates) {
      for (const [sectionId] of allStates) {
        MagicSearchController.clearHighlight(sectionId);
      }
    }

    // デコレーションキャッシュをクリア
    DecorationCache.clearAll();

    console.log('MagicSearch extension deactivated');
  } catch (error) {
    console.error('Error during deactivation cleanup:', error);
  }
}
