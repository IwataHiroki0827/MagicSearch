import * as assert from 'assert';
import { loadSidebar, Sidebar } from './webviewHarness';

/**
 * サイドバーの Webview の単体テスト(jsdom)。
 */
suite('Webview: セクション', () => {
  let sb: Sidebar;
  teardown(() => sb?.close());

  test('sidebar.html にインラインのスクリプトとイベントハンドラが無い(CSP で止まるため)', () => {
    const html = require('fs').readFileSync(
      require('path').resolve(__dirname, '..', '..', '..', 'src', 'view', 'html', 'sidebar.html'), 'utf-8');
    assert.doesNotMatch(html, /<script>/);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
    assert.doesNotMatch(html, /\son[a-z]+=/i);
  });

  test('セクションを消すと、そのファイルの折りたたみ状態も忘れる', () => {
    sb = loadSidebar();
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();
    sb.win.StateManager.fileVisibilityStates.set('section-2-C:/w/a.ts', false);
    sb.win.StateManager.fileVisibilityStates.set('section-1-C:/w/a.ts', false);
    sb.sections()[1].querySelector<HTMLElement>('.remove-section-btn')!.click();
    assert.deepStrictEqual([...sb.win.StateManager.fileVisibilityStates.keys()], ['section-1-C:/w/a.ts']);
  });

  test('☰ をオンにしたときは、範囲が届いてから検索する', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'query').value = 'foo';
    sb.q(s1, 'rangeBtn').click();
    assert.strictEqual(sb.posted.filter(m => m.command === 'search').length, 0, '範囲が届く前には検索しない');
    assert.ok(sb.posted.some(m => m.command === 'getSelectionRange'));
    sb.receive({ command: 'setSelectionRange', sectionId: 'section-1', rangeStart: 4, rangeEnd: 9 });
    const msg = sb.posted.filter(m => m.command === 'search').at(-1);
    assert.strictEqual(msg.rangeMode, true);
    assert.strictEqual(msg.rangeStart, 4);
    assert.strictEqual(msg.rangeEnd, 9);
  });

  test('範囲のファイル名を検索に添え、編集でずれた範囲(rangeChanged)は覚えるだけで検索しない', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'query').value = 'foo';
    sb.q(s1, 'rangeBtn').click();
    sb.receive({ command: 'setSelectionRange', sectionId: 'section-1', rangeStart: 4, rangeEnd: 9, rangeFileName: 'C:/w/a.ts' });
    assert.strictEqual(sb.posted.filter(m => m.command === 'search').at(-1).rangeFileName, 'C:/w/a.ts');

    const searches = sb.posted.filter(m => m.command === 'search').length;
    sb.receive({ command: 'rangeChanged', sectionId: 'section-1', rangeStart: 6, rangeEnd: 11, rangeFileName: 'C:/w/a.ts' });
    assert.strictEqual(sb.posted.filter(m => m.command === 'search').length, searches, 'rangeChanged では検索しない');

    sb.q(s1, 'searchBtn').click();
    const msg = sb.posted.filter(m => m.command === 'search').at(-1);
    assert.strictEqual(msg.rangeStart, 6);
    assert.strictEqual(msg.rangeEnd, 11);
  });

  test('☰ をオフにしたら、届いた rangeChanged で範囲を持ち直さない', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'rangeBtn').click();
    sb.receive({ command: 'setSelectionRange', sectionId: 'section-1', rangeStart: 4, rangeEnd: 9, rangeFileName: 'C:/w/a.ts' });
    sb.q(s1, 'rangeBtn').click();
    sb.receive({ command: 'rangeChanged', sectionId: 'section-1', rangeStart: 6, rangeEnd: 11, rangeFileName: 'C:/w/a.ts' });
    const st = sb.win.StateManager.getSectionState('section-1');
    assert.strictEqual(st.rangeStart, null);
    assert.strictEqual(st.rangeFileName, null);
  });

  test('初期化の後で webviewReady を送る', () => {
    sb = loadSidebar();
    assert.ok(sb.posted.some(m => m.command === 'webviewReady'));
  });

  test('webviewReady に画面にあるセクションの ID を添える(拡張はほかのセクションのハイライトを消す)', () => {
    sb = loadSidebar();
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();
    sb.win.StateManager.saveState();
    const saved = sb.saved();
    sb.close();
    sb = loadSidebar(saved);
    // jsdom の Array は別の realm なので、こちらの配列に写してから比べる
    assert.deepStrictEqual([...sb.posted.find(m => m.command === 'webviewReady').sectionIds], ['section-1', 'section-2']);
  });

  test('検索欄を空にしたら、Enter を待たずに結果とハイライトを消す', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    const query = sb.q(s1, 'query');
    query.value = ':';
    sb.q(s1, 'searchBtn').click();
    sb.posted.length = 0;
    query.value = '';
    query.dispatchEvent(new sb.win.Event('input', { bubbles: true }));
    const msg = sb.posted.find(m => m.command === 'search');
    assert.ok(msg, '空の検索を送る(拡張は結果とハイライトを消す)');
    assert.strictEqual(msg.text, '');
  });

  test('サイドバーを作り直したとき、検索欄が空のセクションは拡張に残ったハイライトを消させる', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'query').value = ':';
    sb.q(s1, 'searchBtn').click();
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();
    sb.q(sb.sections()[1], 'query').value = 'keep';
    sb.win.StateManager.saveState();
    // 検索欄だけ消して(input の保存)、Enter を押さずにサイドバーを隠した
    sb.q(s1, 'query').value = '';
    sb.win.StateManager.saveState();
    const saved = sb.saved();
    sb.close();

    sb = loadSidebar(saved);
    assert.ok(sb.posted.some(m => m.command === 'clearHighlight' && m.sectionId === 'section-1'));
    assert.ok(!sb.posted.some(m => m.command === 'clearHighlight' && m.sectionId === 'section-2'));
  });

  test('検索ボタンで、入力欄とオプションの内容を拡張へ送る', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'query').value = 'foo';
    sb.q(s1, 'searchBtn').click();
    const msg = sb.posted.find(m => m.command === 'search');
    assert.strictEqual(msg.text, 'foo');
    assert.strictEqual(msg.sectionId, 'section-1');
    assert.strictEqual(msg.tabsOnlyMode, true);
  });

  test('B8: セクションを追加しても、1 つ目のオプションの有効表示は写らない', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'caseBtn').click();
    sb.q(s1, 'regexBtn').click();
    sb.q(s1, 'replaceToggleBtn').click();
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();

    const s2 = sb.sections()[1];
    for (const role of ['caseBtn', 'wordBtn', 'regexBtn', 'rangeBtn']) {
      assert.strictEqual(sb.q(s2, role).style.background, '', `${role} の見た目`);
      assert.notStrictEqual(sb.q(s2, role).getAttribute('aria-pressed'), 'true', `${role} の aria-pressed`);
    }
    assert.strictEqual(sb.q(s2, 'replaceBox').style.display, 'none');
    assert.strictEqual(sb.q(s2, 'replaceToggleBtn').textContent, '⮟');

    // 内部の設定も既定のまま
    sb.q(s2, 'query').value = 'bar';
    sb.q(s2, 'searchBtn').click();
    const msg = sb.posted.filter(m => m.command === 'search').at(-1);
    assert.strictEqual(msg.sectionId, 'section-2');
    assert.strictEqual(msg.caseSensitive, false);
    assert.strictEqual(msg.regex, false);
  });

  test('右クリック検索は、使っていない空のセクションがあればそこで検索する(セクションを足さない)', async () => {
    sb = loadSidebar();
    sb.receive({ command: 'addSectionWithSearch', selectedText: 'hello', color: '#ff0080' });
    await new Promise(r => setTimeout(r, 200));
    assert.strictEqual(sb.sections().length, 1);
    const s1 = sb.sections()[0];
    assert.strictEqual(sb.q(s1, 'query').value, 'hello');
    assert.strictEqual(sb.q(s1, 'highlightColor').value, '#ff0080');
    assert.ok(sb.posted.some(m => m.command === 'search' && m.text === 'hello' && m.sectionId === 'section-1'));
  });

  test('右クリック検索は、オプションや include を設定したセクションを空でも使わない', async () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'caseBtn').click();
    sb.receive({ command: 'addSectionWithSearch', selectedText: 'hello', color: '#ff0080' });
    await new Promise(r => setTimeout(r, 200));
    assert.strictEqual(sb.sections().length, 2);
    assert.strictEqual(sb.q(sb.sections()[1], 'query').value, 'hello');
  });

  test('検索欄の Enter: 1 回目は検索、結果が出たら Enter で次・Shift+Enter で前、語を変えたら検索し直す', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    const query = sb.q(s1, 'query');
    const enter = (shiftKey = false) =>
      query.dispatchEvent(new sb.win.KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true }));
    const searches = () => sb.posted.filter(m => m.command === 'search').length;
    const lastJump = () => sb.posted.filter(m => m.command === 'jumpTo').at(-1)?.index;

    query.value = 'foo';
    enter();
    assert.strictEqual(searches(), 1);
    assert.strictEqual(lastJump(), undefined, '1 回目の Enter では移動しない');
    // 前の語の結果が出ている間に検索の途中で Enter を押しても、前の結果の中で移動しない
    sb.win.StateManager.getSectionState('section-1').matches = [{ fileName: 'C:/w/old.ts', line: 0, start: 0, end: 3 }];
    enter();
    assert.strictEqual(lastJump(), undefined, '結果が届く前の Enter は移動しない');
    assert.strictEqual(searches(), 2, '結果が届く前の Enter は検索し直す');
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0,
      matches: [0, 1, 2].map(i => ({ fileName: 'C:/w/a.ts', line: i, start: 0, end: 3 })),
      lines: ['foo 0', 'foo 1', 'foo 2'],
    });

    enter();
    assert.strictEqual(searches(), 2, '同じ語の Enter は検索し直さない');
    assert.strictEqual(lastJump(), 1);
    enter(true);
    assert.strictEqual(lastJump(), 0);
    enter(true);
    assert.strictEqual(lastJump(), 2, '先頭から前へ戻ると末尾へ');

    query.value = 'bar';
    enter();
    assert.strictEqual(searches(), 3, '語を変えた後の Enter は検索する');

    // オプションを変えると検索し直すので、その結果が届いた後の Enter は移動になる
    sb.q(s1, 'caseBtn').click();
    assert.strictEqual(searches(), 4);
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0,
      matches: [0, 1].map(i => ({ fileName: 'C:/w/a.ts', line: i, start: 0, end: 3 })),
      lines: ['bar 0', 'bar 1'],
    });
    enter();
    assert.strictEqual(searches(), 4);
    assert.strictEqual(lastJump(), 1);
  });

  test('+ で足したセクションの既定の色は、テーマの検索の色の色相でいちばん鮮やかな色', () => {
    sb = loadSidebar();
    const vivid = sb.win.EventHandlers.toVividColor;
    assert.strictEqual(vivid('#ea5c00'), '#ff6400');
    assert.strictEqual(vivid('#623315'), '#ff6300');
    assert.strictEqual(vivid('#515c6a'), '#0070ff');
    assert.strictEqual(vivid('#808080'), '#ff0000', '灰色はピッカーの既定と同じ赤');
    assert.strictEqual(vivid('#ffff00'), '#ffff00');
    sb.win.document.documentElement.style.setProperty('--vscode-editor-findMatchHighlightBackground', 'rgba(98, 51, 21, 0.6)');
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();
    assert.strictEqual(sb.q(sb.sections()[1], 'highlightColor').value, '#ff6300');
  });

  test('右クリック検索(addSectionWithSearch)で、使っているセクションの後ろに新しいセクションを作って検索する', async () => {
    sb = loadSidebar();
    sb.q(sb.sections()[0], 'query').value = 'used';
    sb.receive({ command: 'addSectionWithSearch', selectedText: 'hello', color: '#ff0080' });
    await new Promise(r => setTimeout(r, 200));
    const s2 = sb.sections()[1];
    assert.strictEqual(sb.q(s2, 'query').value, 'hello');
    assert.strictEqual(sb.q(s2, 'highlightColor').value, '#ff0080');
    assert.ok(sb.posted.some(m => m.command === 'search' && m.text === 'hello' && m.sectionId === 'section-2'));
  });

  test('一致が上限で切られたときは、件数に「(上限)」を付けて理由をツールチップに出す', () => {
    sb = loadSidebar();
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0, truncated: true, limit: 2,
      matches: [0, 1].map(i => ({ fileName: 'C:/w/a.ts', line: i, start: 0, end: 3 })),
      lines: ['foo 0', 'foo 1'],
    });
    const status = sb.q(sb.sections()[0], 'resultStatus');
    assert.strictEqual(status.textContent, '1件目/2件(上限)');
    assert.match(status.title, /2 件で検索を止めました/);
    sb.receive({ command: 'setCurrentIndex', sectionId: 'section-1', currentIndex: 1 });
    assert.strictEqual(status.textContent, '2件目/2件(上限)');
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0, truncated: false, limit: 2,
      matches: [{ fileName: 'C:/w/a.ts', line: 0, start: 0, end: 3 }], lines: ['foo 0'],
    });
    assert.strictEqual(status.textContent, '1件目/1件');
    assert.strictEqual(status.getAttribute('title'), null);
  });

  test('P2: 「今の位置」だけが変わったときは、結果一覧を作り直さず印を付け替える', () => {
    sb = loadSidebar();
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0,
      matches: [0, 1, 2].map(i => ({ fileName: 'C:/w/a.ts', line: i, start: 0, end: 3 })),
      lines: ['foo 0', 'foo 1', 'foo 2'],
    });
    const s1 = sb.sections()[0];
    const items = () => [...s1.querySelectorAll<HTMLElement>('.result-item')];
    const before = items();
    assert.ok(before[0].classList.contains('active'));

    sb.q(s1, 'searchDown').click();
    sb.receive({ command: 'setCurrentIndex', sectionId: 'section-1', currentIndex: 1 });
    const after = items();
    assert.strictEqual(after[1], before[1], '同じ DOM の要素のまま');
    assert.ok(after[1].classList.contains('active'));
    assert.ok(!after[0].classList.contains('active'));
    assert.match(sb.q(s1, 'resultStatus').textContent!, /^2件目\/3件/);
    assert.deepStrictEqual(sb.posted.filter(m => m.command === 'jumpTo').at(-1).index, 1);
  });

  test('U3: ボタンに名前があり、トグルは aria-pressed で状態を表す', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    for (const btn of s1.querySelectorAll('button')) {
      assert.ok(btn.getAttribute('aria-label'), `${btn.outerHTML.slice(0, 60)} に aria-label`);
    }
    const caseBtn = sb.q(s1, 'caseBtn');
    assert.strictEqual(caseBtn.getAttribute('aria-pressed'), 'false');
    caseBtn.click();
    assert.strictEqual(caseBtn.getAttribute('aria-pressed'), 'true');
    assert.strictEqual(caseBtn.getAttribute('style'), null, '見た目は CSS に任せ、style を書かない');
    const scope = sb.q(s1, 'scopeBtn');
    scope.click();
    assert.strictEqual(scope.getAttribute('aria-pressed'), 'false');
    assert.match(scope.getAttribute('aria-label')!, /プロジェクト全体/);
  });

  test('U4: 結果の行・ファイル見出し・結果の見出しをキーボードで操作できる', () => {
    sb = loadSidebar();
    sb.receive({
      command: 'showResults', sectionId: 'section-1', currentIndex: 0,
      matches: [0, 1].map(i => ({ fileName: 'C:/w/a.ts', line: i, start: 0, end: 3 })),
      lines: ['foo 0', 'foo 1'],
    });
    const s1 = sb.sections()[0];
    const key = (el: Element, k: string, shiftKey = false) =>
      el.dispatchEvent(new sb.win.KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));

    const items = s1.querySelectorAll<HTMLElement>('.result-item');
    assert.strictEqual(items[1].tabIndex, 0);
    key(items[1], 'Enter');
    assert.strictEqual(sb.posted.filter(m => m.command === 'jumpTo').at(-1).index, 1);

    // F3 / Shift+F3 で次 / 前へ
    key(sb.q(s1, 'query'), 'F3');
    assert.strictEqual(sb.posted.filter(m => m.command === 'jumpTo').at(-1).index, 0);
    key(sb.q(s1, 'query'), 'F3', true);
    assert.strictEqual(sb.posted.filter(m => m.command === 'jumpTo').at(-1).index, 1);

    const fileHeader = s1.querySelector<HTMLElement>('.file-header')!;
    key(fileHeader, 'Enter');
    assert.strictEqual(fileHeader.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(s1.querySelector<HTMLElement>('.result-item')!.style.display, 'none');

    const header = sb.q(s1, 'resultHeader');
    key(header, 'Enter');
    assert.strictEqual(header.getAttribute('aria-expanded'), 'false');
  });

  test('保存した状態から、セクションと入力を戻す', () => {
    sb = loadSidebar();
    const s1 = sb.sections()[0];
    sb.q(s1, 'query').value = 'foo';
    sb.q(s1, 'caseBtn').click();
    sb.doc.querySelector<HTMLElement>('.add-section-btn')!.click();
    sb.q(sb.sections()[1], 'query').value = 'bar';
    sb.win.StateManager.saveState();
    const saved = sb.saved();
    sb.close();

    sb = loadSidebar(saved);
    const [r1, r2] = sb.sections();
    assert.strictEqual(sb.q(r1, 'query').value, 'foo');
    assert.strictEqual(sb.q(r2, 'query').value, 'bar');
    assert.strictEqual(sb.win.StateManager.getSectionState('section-1').options.case, true);
    assert.strictEqual(sb.win.StateManager.getSectionState('section-2').options.case, false);
  });
});
