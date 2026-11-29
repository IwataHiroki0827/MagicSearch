import * as assert from 'assert';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleJumpTo } from '../../view/handlers/handleJumpTo';
import { handleReplaceOne } from '../../view/handlers/handleReplaceOne';
import { handleReplaceAll } from '../../view/handlers/handleReplaceAll';
import { MagicSearchController } from '../../controller/MagicSearchController';
import {
  createFakeView, openFixture, closeAllEditors, searchMsg, isResults,
  writeTempFile, removeTempDir, fixturePath,
} from '../helpers';

/**
 * 拡張側(検索・移動・置換)の統合テスト。
 * README の機能が一通り動くことを確かめる。
 */
suite('検索(拡張側)', () => {
  teardown(async () => {
    for (const [id] of MagicSearchController.getAllSectionStates()) {
      MagicSearchController.clearHighlight(id);
    }
    await closeAllEditors();
    removeTempDir();
  });

  test('開いているファイルを大文字小文字を区別せずに検索する', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 5);
    assert.strictEqual(res.lines[0], 'foo bar Foo');
  });

  test('Aa: 大文字小文字を区別する', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { caseSensitive: true }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 3);
  });

  test('[ab]: 単語単位で検索する', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { word: true }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 4);
  });

  test('.*: 正規表現で検索する', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'ba[rz]', { regex: true }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 3);
  });

  test('一致が無いときは空の結果を返す', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'zzz'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 0);
  });

  test('🌐: プロジェクト全体を検索する', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { tabsOnlyMode: false }));
    const res = await fv.waitFor(isResults('s1'));
    const files = new Set(res.matches.map((m: any) => m.fileName));
    assert.ok(files.has(fixturePath('a.txt')));
    assert.ok(files.has(fixturePath('b.ts')));
  });

  test('include で対象を絞る', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { tabsOnlyMode: false, includePattern: '*.ts' }));
    const res = await fv.waitFor(isResults('s1'));
    const files = new Set(res.matches.map((m: any) => m.fileName));
    assert.deepStrictEqual([...files], [fixturePath('b.ts')]);
  });

  test('exclude で対象から外す', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { tabsOnlyMode: false, excludePattern: 'a.txt' }));
    const res = await fv.waitFor(isResults('s1'));
    const files = new Set(res.matches.map((m: any) => m.fileName));
    assert.ok(!files.has(fixturePath('a.txt')));
    assert.ok(files.has(fixturePath('b.ts')));
  });

  test('三: 選択範囲の中だけを検索する', async () => {
    const editor = await openFixture('a.txt');
    const doc = editor.document;
    // 2 行目だけを範囲にする
    const start = doc.offsetAt(new vscode.Position(1, 0));
    const end = doc.offsetAt(new vscode.Position(1, 10));
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: start, rangeEnd: end }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 2);
    assert.ok(res.matches.every((m: any) => m.line === 1));
  });

  test('結果をクリックすると、その位置を選択する', async () => {
    const editor = await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    await fv.waitFor(isResults('s1'));
    await handleJumpTo(fv.view, { command: 'jumpTo', sectionId: 's1', index: 3, color: '#ff0000' });
    const sel = vscode.window.activeTextEditor!.selection;
    assert.strictEqual(editor.document.getText(sel).toLowerCase(), 'foo');
    assert.strictEqual(sel.start.line, 1);
    // 4 件目は 2 行目 "FOO foobar" の foobar の foo(4 文字目)
    assert.strictEqual(sel.start.character, 4);
  });

  test('複数のセクションを同時に持てる', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { color: '#ff0000' }));
    await handleSearch(fv.view, searchMsg('s2', 'bar', { color: '#00ff00' }));
    assert.strictEqual(MagicSearchController.getSectionState('s1')!.matchPositions.length, 5);
    // 単語単位はオフなので "foo bar" と "foobar" の 2 か所
    assert.strictEqual(MagicSearchController.getSectionState('s2')!.matchPositions.length, 2);
  });

  test('1 件置換すると、今の一致だけを置き換えて Webview に再検索を頼む', async () => {
    const p = writeTempFile('r1.txt', 'cat dog cat\ncat\n');
    const doc = await vscode.workspace.openTextDocument(p);
    await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'cat'));
    await fv.waitFor(isResults('s1'));
    MagicSearchController.getSectionState('s1')!.currentIndex = 1;
    await handleReplaceOne(fv.view, { command: 'replaceOne', sectionId: 's1', replaceText: 'cow' });
    assert.strictEqual(doc.getText(), 'cat dog cow\ncat\n');
    const done = await fv.waitFor(m => m.command === 'replaceOneComplete');
    assert.strictEqual(done.replacedIndex, 1);
    await doc.save();
  });

  test('すべて置換する', async () => {
    const p = writeTempFile('r2.txt', 'cat dog cat\ncat\n');
    const doc = await vscode.workspace.openTextDocument(p);
    await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'cat'));
    await fv.waitFor(isResults('s1'));
    await handleReplaceAll(fv.view, { command: 'replaceAll', sectionId: 's1', replaceText: 'cow' });
    assert.strictEqual(doc.getText(), 'cow dog cow\ncow\n');
    await doc.save();
  });
});
