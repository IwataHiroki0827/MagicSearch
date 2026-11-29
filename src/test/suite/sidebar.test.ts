import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import { MagicSearchSidebarView } from '../../view/MagicSearchSidebarView';

/**
 * サイドバーの生成と、拡張からサイドバーへの依頼(改修計画の B2)。
 */
function createResolvableView() {
  const posted: any[] = [];
  let onMessage: ((m: any) => void) | undefined;
  const webview = {
    options: {},
    html: '',
    cspSource: 'vscode-resource:',
    asWebviewUri: (u: vscode.Uri) => u,
    postMessage: (m: any) => { posted.push(m); return Promise.resolve(true); },
    onDidReceiveMessage: (h: (m: any) => void) => { onMessage = h; return { dispose() { /* noop */ } }; },
  };
  const view = {
    webview,
    visible: true,
    onDidChangeVisibility: () => ({ dispose() { /* noop */ } }),
  } as unknown as vscode.WebviewView;
  return { view, posted, send: (m: any) => onMessage?.(m), html: () => webview.html };
}

suite('サイドバー', () => {
  const extensionRoot = vscode.Uri.file(path.resolve(__dirname, '..', '..', '..'));

  test('サイドバーの HTML を作れる', () => {
    const provider = new MagicSearchSidebarView(extensionRoot);
    const v = createResolvableView();
    provider.resolveWebviewView(v.view);
    assert.match(v.html(), /data-role="query"/);
    // CSP を入れ、インラインのスクリプトを使わない
    assert.match(v.html(), /Content-Security-Policy/);
    assert.match(v.html(), /script-src vscode-resource:;/);
    assert.doesNotMatch(v.html(), /<script>/);
    assert.match(v.html(), /src="[^"]*view\/html\/sidebar_main\.js"/);
    // 置き換え漏れ(相対パスのまま)と、CSP で動かないインラインのイベントハンドラが無い
    assert.doesNotMatch(v.html(), /(src|href)="(modules\/)?[\w.-]+\.(js|css)"/);
    assert.doesNotMatch(v.html(), /\son[a-z]+=/i);
  });

  test('B2: サイドバーを開く前の右クリック検索を預かり、準備ができたら送る', () => {
    const provider = new MagicSearchSidebarView(extensionRoot);
    provider.startSearchWithSelection('hello', '#ff0080');

    const v = createResolvableView();
    provider.resolveWebviewView(v.view);
    assert.strictEqual(v.posted.length, 0, '準備完了の前には送らない');

    v.send({ command: 'webviewReady' });
    assert.deepStrictEqual(v.posted.at(-1), { command: 'addSectionWithSearch', selectedText: 'hello', color: '#ff0080' });
  });

  test('準備ができた後の右クリック検索は、すぐに送る', () => {
    const provider = new MagicSearchSidebarView(extensionRoot);
    const v = createResolvableView();
    provider.resolveWebviewView(v.view);
    v.send({ command: 'webviewReady' });
    provider.startSearchWithSelection('world', '#00ff00');
    assert.strictEqual(v.posted.at(-1).selectedText, 'world');
  });
});
