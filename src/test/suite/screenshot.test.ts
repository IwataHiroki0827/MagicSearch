import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { closeAllEditors, fixturePath, sleep } from '../helpers';

/**
 * README のスクリーンショット用の場面を作る。MAGICSEARCH_SHOT=1 のときだけ動く。
 * 本物の拡張(dist)のコマンドで 2 つの語を検索し、MAGICSEARCH_SHOT_HOLD_MS の間そのまま止まる。
 * 止まっている間に、外から VS Code のウィンドウを撮る(準備ができたら out/shot-ready を作る)。
 */
const enabled = !!process.env.MAGICSEARCH_SHOT;

(enabled ? suite : suite.skip)('スクリーンショットの場面', function () {
  this.timeout(120000);

  test('2 つの語をハイライトしてサイドバーに結果を出す', async () => {
    await closeAllEditors();
    const file = fixturePath(path.join('shot', 'searchController.ts'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // 単体で型エラーが出ない中身にする(赤い波線が写らないように)
    fs.writeFileSync(file, [
      'type SearchResult = { line: number; text: string };',
      '',
      'export class SearchController {',
      '  private results: SearchResult[] = [];',
      '',
      '  search(lines: string[], query: string): SearchResult[] {',
      "    const regex = new RegExp(query, 'i');",
      '    this.results = lines',
      '      .map((text, line) => ({ line, text }))',
      '      .filter(r => regex.test(r.text));',
      '    return this.results;',
      '  }',
      '',
      '  clear(): void {',
      '    this.results = [];',
      '  }',
      '}',
      '',
    ].join('\n'), 'utf-8');

    const doc = await vscode.workspace.openTextDocument(file);
    const editor = await vscode.window.showTextDocument(doc);
    await vscode.commands.executeCommand('workbench.view.extension.MagicSearchSidebar');
    await sleep(3000);

    const select = async (line: number, word: string) => {
      const ch = doc.lineAt(line).text.indexOf(word);
      editor.selection = new vscode.Selection(line, ch, line, ch + word.length);
      await vscode.commands.executeCommand('magicsearch.startSearch');
      await sleep(2500);
    };
    await select(3, 'results');
    await vscode.window.showTextDocument(doc);
    await select(6, 'regex');
    await vscode.window.showTextDocument(doc);
    editor.selection = new vscode.Selection(0, 0, 0, 0);
    // 本筋と関係ない Chat のパネルと、前のテストの通知を写さない
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
    await vscode.commands.executeCommand('notifications.clearAll');
    await sleep(500);

    const ready = path.resolve(__dirname, '..', '..', '..', 'out', 'shot-ready');
    try {
      fs.writeFileSync(ready, String(Date.now()), 'utf-8');
      await sleep(Number(process.env.MAGICSEARCH_SHOT_HOLD_MS || 12000));
    } finally {
      // 残すと、外の撮影の側が次の実行で「準備ができた」と取り違える
      fs.rmSync(ready, { force: true });
      fs.rmSync(path.dirname(file), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
