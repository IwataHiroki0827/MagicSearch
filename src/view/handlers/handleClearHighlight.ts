import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';

/**
 * 指定セクションのハイライトを解除する
 */
export function handleClearHighlight(sectionId: string) {
  MagicSearchController.clearHighlight(sectionId);
}
