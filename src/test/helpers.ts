import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

/**
 * 統合テスト用のヘルパー。
 * テストは VS Code の拡張ホストの中で、src をそのまま tsc でコンパイルした out/ のモジュールを直接呼ぶ。
 * Webview は動かせないので、postMessage を記録する偽の WebviewView を渡す。
 */

export interface FakeView {
  view: vscode.WebviewView;
  messages: any[];
  /** 条件に合うメッセージが届くまで待つ(届いていればすぐ返す) */
  waitFor(pred: (m: any) => boolean, timeoutMs?: number): Promise<any>;
  clear(): void;
}

export function createFakeView(): FakeView {
  const messages: any[] = [];
  const waiters: { pred: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  const webview = {
    postMessage(m: any): Thenable<boolean> {
      messages.push(m);
      for (const w of [...waiters]) {
        if (w.pred(m)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(m);
        }
      }
      return Promise.resolve(true);
    },
  };
  const view = { webview, visible: true } as unknown as vscode.WebviewView;
  return {
    view,
    messages,
    clear: () => { messages.length = 0; },
    waitFor(pred, timeoutMs = 5000) {
      const hit = messages.find(pred);
      if (hit) { return Promise.resolve(hit); }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('waitFor timeout')), timeoutMs);
        waiters.push({ pred, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      });
    },
  };
}

export function workspaceRoot(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) { throw new Error('テスト用ワークスペースが開かれていない'); }
  return folder.uri.fsPath;
}

export function fixturePath(rel: string): string {
  return path.join(workspaceRoot(), rel);
}

export async function openFixture(rel: string, column = vscode.ViewColumn.One): Promise<vscode.TextEditor> {
  const doc = await vscode.workspace.openTextDocument(fixturePath(rel));
  return vscode.window.showTextDocument(doc, { viewColumn: column, preview: false });
}

/** テストの中で書き換えてよい一時ファイル(tmp-gen/ 以下。テストの後で消す) */
export function writeTempFile(name: string, content: string): string {
  const dir = fixturePath('tmp-gen');
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, name);
  fs.writeFileSync(p, content, { encoding: 'utf-8' });
  return p;
}

export function removeTempDir(): void {
  // Windows では VS Code のファイル監視がディレクトリを少しの間握り、EPERM になることがある(Node の maxRetries はこのためのもの)。
  // 消せないまま残すとプロジェクト全体の検索の件数が狂うので、やり直しても駄目なら落とす
  fs.rmSync(fixturePath('tmp-gen'), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

export async function closeAllEditors(): Promise<void> {
  // 未保存の文書があると、閉じるときに保存の確認が出てテストが止まるので、先に元に戻す
  for (const doc of vscode.workspace.textDocuments) {
    if (doc.isDirty && !doc.isClosed) {
      await vscode.window.showTextDocument(doc);
      await vscode.commands.executeCommand('workbench.action.files.revert');
    }
  }
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}

export function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

/** Webview が送る search メッセージと同じ形を作る */
export function searchMsg(sectionId: string, text: string, extra: Record<string, unknown> = {}): any {
  return {
    command: 'search',
    sectionId,
    text,
    direction: undefined,
    color: '#ff0000',
    caseSensitive: false,
    word: false,
    regex: false,
    rangeMode: false,
    rangeStart: null,
    rangeEnd: null,
    includePattern: '',
    excludePattern: '',
    tabsOnlyMode: true,
    ...extra,
  };
}

export function isResults(sectionId: string) {
  return (m: any) => m.command === 'showResults' && m.sectionId === sectionId;
}
