import { JSDOM } from 'jsdom';
import * as fs from 'fs';
import * as path from 'path';

/**
 * サイドバーの Webview(src/view/html)を jsdom で動かすための道具。
 * acquireVsCodeApi() の偽物を入れ、拡張へ送ったメッセージを記録する。
 */

const htmlDir = path.resolve(__dirname, '..', '..', '..', 'src', 'view', 'html');

/** sidebar.html が読み込む順 */
const SCRIPTS = [
  'modules/searchCache.js',
  'modules/stateManager.js',
  'modules/searchHandlers.js',
  'modules/eventHandlers.js',
  'modules/messageHandlers.js',
  'sidebar_main.js',
];

export interface Sidebar {
  win: any;
  doc: Document;
  posted: any[];
  saved(): any;
  /** 拡張からのメッセージを届ける */
  receive(msg: any): void;
  sections(): HTMLElement[];
  q(section: HTMLElement, role: string): HTMLElement & { value: string };
  close(): void;
}

export function loadSidebar(savedState?: any): Sidebar {
  const html = fs.readFileSync(path.join(htmlDir, 'sidebar.html'), 'utf-8')
    .replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window as any;
  const posted: any[] = [];
  let state = savedState;
  win.acquireVsCodeApi = () => ({
    postMessage: (m: any) => posted.push(m),
    getState: () => state,
    setState: (s: any) => { state = s; },
  });
  win.console = { log: () => undefined, warn: () => undefined, error: console.error };
  // ブラウザでは別々の <script> でも const を共有するので、1 つにつなげて評価する
  const code = SCRIPTS.map(f => fs.readFileSync(path.join(htmlDir, f), 'utf-8')).join('\n;\n');
  win.eval(code);
  win.document.dispatchEvent(new win.Event('DOMContentLoaded'));

  const doc = win.document as Document;
  return {
    win,
    doc,
    posted,
    saved: () => state,
    receive: (msg) => win.dispatchEvent(new win.MessageEvent('message', { data: msg })),
    sections: () => [...doc.querySelectorAll<HTMLElement>('.section-frame')],
    q: (section, role) => section.querySelector(`[data-role="${role}"]`) as any,
    close: () => win.close(),
  };
}
