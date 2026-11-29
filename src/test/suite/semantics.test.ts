import * as assert from 'assert';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleReplaceOne } from '../../view/handlers/handleReplaceOne';
import { handleReplaceAll } from '../../view/handlers/handleReplaceAll';
import { MagicSearchController } from '../../controller/MagicSearchController';
import {
  createFakeView, openFixture, closeAllEditors, searchMsg, isResults, fixturePath,
} from '../helpers';

/**
 * 検索の意味の修正(改修計画の B3・B9・B11・B13)。
 */
suite('検索の意味(拡張側)', () => {
  teardown(async () => {
    for (const [id] of MagicSearchController.getAllSectionStates()) {
      MagicSearchController.clearHighlight(id);
    }
    await closeAllEditors();
  });

  test('B3: 📄 タブのみは、裏に隠れているタブも検索する', async () => {
    await openFixture('b.ts');
    await openFixture('a.txt'); // 同じグループで前に出す。b.ts は裏のタブになる
    assert.strictEqual(vscode.window.visibleTextEditors.length, 1);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    const res = await fv.waitFor(isResults('s1'));
    const files = new Set(res.matches.map((m: any) => m.fileName));
    assert.ok(files.has(fixturePath('a.txt')));
    assert.ok(files.has(fixturePath('b.ts')));
  });

  test('B9: 日本語の語を [ab] で検索する', async () => {
    await openFixture('jp.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', '検索', { word: true }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 1);
    assert.strictEqual(res.matches[0].start, 0);
  });

  test('B11: 壊れた正規表現は理由を返し、前の結果とハイライトを消す', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    await fv.waitFor(isResults('s1'));
    fv.clear();

    await handleSearch(fv.view, searchMsg('s1', 'foo(', { regex: true }));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 0);
    assert.match(res.error, /正規表現/);
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(state.matchPositions.length, 0);
    assert.strictEqual(state.searchParams, undefined);
  });

  test('B13: テキストのエディタが無くても、プロジェクト全体を検索できる', async () => {
    await closeAllEditors();
    assert.strictEqual(vscode.window.activeTextEditor, undefined);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { tabsOnlyMode: false }));
    const res = await fv.waitFor(isResults('s1'));
    assert.ok(res.matches.length >= 6);
  });

  test('空の範囲(カーソルだけ)では、文書全体を検索せず理由を返す', async () => {
    const a = await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: 4, rangeEnd: 4, rangeFileName: a.document.fileName }));
    const res = await fv.waitFor(isResults('s1'));
    assert.match(res.error, /範囲を選んで/);
    assert.strictEqual(res.matches.length, 0);
    assert.ok(!MagicSearchController.getSectionState('s1')?.matchPositions.length, '一致を持たない');
  });

  test('別のファイルで選んだ範囲を、今のファイルに当てない', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: 0, rangeEnd: 3, rangeFileName: fixturePath('b.ts') }));
    const res = await fv.waitFor(isResults('s1'));
    assert.match(res.error, /b\.ts.*開いてから/);
  });

  test('検索の途中は、古い位置で置換しない', async () => {
    const a = await openFixture('a.txt');
    const before = a.document.getText();
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    await fv.waitFor(isResults('s1'));
    const state = MagicSearchController.getSectionState('s1')!;
    state.isSearching = true; // 検索が走っている間の状態を作る
    try {
      await handleReplaceOne(fv.view, { command: 'replaceOne', sectionId: 's1', replaceText: 'zzz' });
      await handleReplaceAll(fv.view, { command: 'replaceAll', sectionId: 's1', replaceText: 'zzz' });
    } finally {
      state.isSearching = false;
    }
    assert.strictEqual(a.document.getText(), before);
  });

  test('B13: 範囲検索はエディタが無いと理由を返す', async () => {
    await closeAllEditors();
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: 0, rangeEnd: 3 }));
    const res = await fv.waitFor(isResults('s1'));
    assert.match(res.error, /範囲検索/);
  });
});
