import * as assert from 'assert';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleJumpTo } from '../../view/handlers/handleJumpTo';
import { handleReplaceAll } from '../../view/handlers/handleReplaceAll';
import { MagicSearchController } from '../../controller/MagicSearchController';
import {
  createFakeView, openFixture, closeAllEditors, searchMsg, isResults, writeTempFile, removeTempDir,
} from '../helpers';

/**
 * 速度の改修で変えた振る舞い(改修計画の P1・P2・P3・B10)。
 */
suite('速度の改修の振る舞い', () => {
  teardown(async () => {
    for (const [id] of MagicSearchController.getAllSectionStates()) {
      MagicSearchController.clearHighlight(id);
    }
    await closeAllEditors();
    removeTempDir();
  });

  test('P1: プロジェクト全体の検索で、開いていないファイルを TextDocument として開かない', async () => {
    const p = writeTempFile('never-opened.txt', 'zz\nneedle here\n');
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'needle', { tabsOnlyMode: false }));
    const res = await fv.waitFor(isResults('s1'));
    const m = res.matches.find((x: any) => x.fileName === p);
    assert.ok(m, '開いていないファイルの一致も見つける');
    assert.strictEqual(m.line, 1);
    assert.strictEqual(m.start, 0);
    assert.strictEqual(res.lines[res.matches.indexOf(m)], 'needle here');
    assert.ok(!vscode.workspace.textDocuments.some(d => d.fileName === p), 'TextDocument を作らない');
  });

  test('P1: 開いている文書は、未保存の編集を含めて検索する', async () => {
    const p = writeTempFile('dirty.txt', 'nothing\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    await editor.edit(e => e.insert(new vscode.Position(0, 0), 'needle '));
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'needle', { tabsOnlyMode: false }));
    const res = await fv.waitFor(isResults('s1'));
    assert.ok(res.matches.some((x: any) => x.fileName === p));
  });

  test('P2: 移動では「今の位置」の番号だけを返し、全件を送り直さない', async () => {
    await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    await fv.waitFor(isResults('s1'));
    fv.clear();
    await handleJumpTo(fv.view, { command: 'jumpTo', sectionId: 's1', index: 3, color: '#ff0000' });
    assert.deepStrictEqual(fv.messages, [{ command: 'setCurrentIndex', sectionId: 's1', currentIndex: 3 }]);
  });

  test('B10: 全置換は、対象のファイルをタブで開かない', async () => {
    const p1 = writeTempFile('ra1.txt', 'cat cat\n');
    const p2 = writeTempFile('ra2.txt', 'a cat\n');
    await openFixture('a.txt');
    const tabsBefore = vscode.window.tabGroups.all.flatMap(g => g.tabs).length;
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'cat', { tabsOnlyMode: false }));
    await fv.waitFor(isResults('s1'));
    await handleReplaceAll(fv.view, { command: 'replaceAll', sectionId: 's1', replaceText: 'dog' });

    assert.strictEqual(vscode.window.tabGroups.all.flatMap(g => g.tabs).length, tabsBefore);
    const d1 = await vscode.workspace.openTextDocument(p1);
    const d2 = await vscode.workspace.openTextDocument(p2);
    assert.strictEqual(d1.getText(), 'dog dog\n');
    assert.strictEqual(d2.getText(), 'a dog\n');
    await d1.save();
    await d2.save();
  });
});
