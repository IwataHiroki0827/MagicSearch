import * as assert from 'assert';
import { loadSidebar, Sidebar } from './webviewHarness';

/**
 * サイドバーの Webview の単体テスト(jsdom)。
 */
suite('Webview: セクション', () => {
  let sb: Sidebar;
  teardown(() => sb?.close());

  test('初期化の後で webviewReady を送る', () => {
    sb = loadSidebar();
    assert.ok(sb.posted.some(m => m.command === 'webviewReady'));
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

  test('右クリック検索(addSectionWithSearch)で、新しいセクションを作って検索する', async () => {
    sb = loadSidebar();
    sb.receive({ command: 'addSectionWithSearch', selectedText: 'hello', color: '#ff0080' });
    await new Promise(r => setTimeout(r, 200));
    const s2 = sb.sections()[1];
    assert.strictEqual(sb.q(s2, 'query').value, 'hello');
    assert.strictEqual(sb.q(s2, 'highlightColor').value, '#ff0080');
    assert.ok(sb.posted.some(m => m.command === 'search' && m.text === 'hello' && m.sectionId === 'section-2'));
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
