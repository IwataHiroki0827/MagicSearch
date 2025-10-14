import * as vscode from 'vscode';
import { MagicSearchController } from '../../controller/MagicSearchController';
import type { WebviewMessage } from '../../types';

export async function handleJumpTo(view: vscode.WebviewView, msg: WebviewMessage): Promise<void> {
  if (!msg.sectionId || typeof msg.index !== 'number' || !msg.color) {
    console.error('Invalid jumpTo message:', msg);
    return;
  }

  const state = MagicSearchController.getSectionState(msg.sectionId);
  if (!state?.matchPositions[msg.index]) {
    console.warn('No match found for index:', msg.index);
    return;
  }

  const match = state.matchPositions[msg.index];

  try {
    let editorToDecorate = vscode.window.activeTextEditor;
    if (!editorToDecorate || editorToDecorate.document.fileName !== match.fileName) {
      const doc = await vscode.workspace.openTextDocument(match.fileName);
      await vscode.window.showTextDocument(doc, { preview: false });
      editorToDecorate = vscode.window.activeTextEditor;
    }

    if (!editorToDecorate) {
      console.error('Failed to get active editor after opening document');
      return;
    }

    await MagicSearchController.jumpTo(msg.sectionId, msg.index, msg.color);

    applyAllSectionHighlights(msg.color);

    await sendUpdatedResults(view, msg.sectionId, state);

  } catch (error) {
    console.error('Error in handleJumpTo:', error);
    vscode.window.showErrorMessage(`Jump failed: ${error}`);
  }
}

function applyAllSectionHighlights(currentColor: string): void {
  const allStates = MagicSearchController.getAllSectionStates();
  if (!allStates) return;

  for (const [, sectionState] of allStates.entries()) {
    const color = sectionState.color || currentColor;
    if (sectionState.matchPositions && sectionState.matchPositions.length > 0) {
      MagicSearchController.applyHighlightToAllEditors(color, sectionState);
    }
  }
}

async function sendUpdatedResults(view: vscode.WebviewView, sectionId: string, state: any): Promise<void> {
  try {
    const lines: string[] = [];
    for (const match of state.matchPositions) {
      try {
        if (match.lineText !== undefined) {
          lines.push(match.lineText);
        } else {
          const doc = await vscode.workspace.openTextDocument(match.fileName);
          lines.push(doc.lineAt(match.range.start.line).text);
        }
      } catch (error) {
        console.warn('Error getting line text:', error);
        lines.push('');
      }
    }

    const matches = state.matchPositions.map((match: any) => ({
      fileName: match.fileName,
      line: match.range.start.line,
      start: match.range.start.character,
      end: match.range.end.character
    }));

    view.webview.postMessage({
      command: 'showResults',
      sectionId,
      matches,
      currentIndex: state.currentIndex,
      lines
    });

  } catch (error) {
    console.error('Error sending updated results:', error);
  }
}
