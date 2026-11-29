import * as assert from 'assert';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleJumpTo } from '../../view/handlers/handleJumpTo';
import { handleReplaceOne } from '../../view/handlers/handleReplaceOne';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { EditorEventHandlers } from '../../events/EditorEventHandlers';
import { DecorationSink } from '../../utils/DecorationRenderer';
import {
  createFakeView, openFixture, closeAllEditors, searchMsg, isResults,
  writeTempFile, removeTempDir, sleep,
} from '../helpers';

/**
 * ハイライトと「今の位置」の同期(改修計画の B1・B4・B5・B6・B7)。
 * DecorationSink を差し替え、ファイルとデコレーションごとに最後に描いた範囲を記録して確かめる。
 */
suite('ハイライトと今の位置の同期', () => {
  const drawn = new Map<string, vscode.Range[]>();
  const original = DecorationSink.apply;
  const subscriptions: vscode.Disposable[] = [];

  function lastDrawn(fileName: string, type: vscode.TextEditorDecorationType | undefined): vscode.Range[] {
    assert.ok(type, 'decoration type should exist');
    return drawn.get(`${fileName}|${type.key}`) ?? [];
  }

  suiteSetup(() => {
    DecorationSink.apply = (editor, type, ranges) => {
      drawn.set(`${editor.document.fileName}|${type.key}`, [...ranges]);
      original(editor, type, ranges);
    };
    EditorEventHandlers.registerAllHandlers({ subscriptions } as unknown as vscode.ExtensionContext);
  });

  suiteTeardown(() => {
    DecorationSink.apply = original;
    subscriptions.forEach(d => d.dispose());
  });

  teardown(async () => {
    for (const [id] of MagicSearchController.getAllSectionStates()) {
      MagicSearchController.clearHighlight(id);
    }
    MagicSearchController.setWebviewUpdateCallback(() => undefined);
    MagicSearchController.setRangeChangeCallback(() => undefined);
    drawn.clear();
    await closeAllEditors();
    removeTempDir();
  });

  test('B1: 検索し直して一致が無くなったエディタからハイライトを消す', async () => {
    const a = await openFixture('a.txt', vscode.ViewColumn.One);
    const b = await openFixture('b.ts', vscode.ViewColumn.Two);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(lastDrawn(a.document.fileName, state.highlightDecoration).length, 5);

    // 同じセクション・同じ色で、b.ts にしか無い語を検索する
    await handleSearch(fv.view, searchMsg('s1', 'return'));
    assert.strictEqual(lastDrawn(a.document.fileName, state.highlightDecoration).length, 0);
    assert.strictEqual(lastDrawn(b.document.fileName, state.highlightDecoration).length, 1);
  });

  test('B1: 編集で一致しなくなった語のハイライトを消す(リアルタイム検索)', async () => {
    const p = writeTempFile('rt1.txt', 'break here\nbreak there\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'break'));
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(lastDrawn(p, state.highlightDecoration).length, 2);

    await editor.edit(e => e.replace(new vscode.Range(0, 4, 0, 5), 'x')); // break → breax
    await sleep(700);
    const ranges = lastDrawn(p, state.highlightDecoration);
    assert.strictEqual(ranges.length, 1);
    assert.strictEqual(ranges[0].start.line, 1);
  });

  test('B4: 件数が同じでも、行がずれたら結果一覧を更新する', async () => {
    const p = writeTempFile('rt2.txt', 'alpha\nbeta alpha\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'alpha'));
    const updates: number[][] = [];
    MagicSearchController.setWebviewUpdateCallback((_id, st) => {
      updates.push(st.matchPositions.map(m => m.range.start.line));
    });

    await editor.edit(e => e.insert(new vscode.Position(0, 0), 'new line\n'));
    await sleep(700);
    assert.deepStrictEqual(updates.at(-1), [1, 2]);
  });

  test('B5: 範囲検索のリアルタイム検索は範囲の外を拾わない', async () => {
    const p = writeTempFile('rt3.txt', 'foo\nfoo\nfoo\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    const start = doc.offsetAt(new vscode.Position(1, 0));
    const end = doc.offsetAt(new vscode.Position(1, 3));
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: start, rangeEnd: end }));
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(state.matchPositions.length, 1);

    // 範囲の前の行を編集する(範囲は後ろへずれる)
    await editor.edit(e => e.insert(new vscode.Position(0, 0), 'foo '));
    await sleep(700);
    assert.strictEqual(state.matchPositions.length, 1);
    assert.strictEqual(state.matchPositions[0].range.start.line, 1);
  });

  test('範囲がずれたら、ずれた範囲を画面側に知らせる(1 回の編集に複数の変更があっても)', async () => {
    const p = writeTempFile('rt-range-shift.txt', 'aaa\nfoo\nbbb\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    const got: { sectionId: string; fileName: string; start: number; end: number }[] = [];
    MagicSearchController.setRangeChangeCallback((sectionId, r) => got.push({ sectionId, ...r }));
    const fv = createFakeView();
    // 範囲は 2 行目の "foo"(オフセット 4〜7)
    await handleSearch(fv.view, searchMsg('s1', 'foo', { rangeMode: true, rangeStart: 4, rangeEnd: 7, rangeFileName: doc.fileName }));
    assert.strictEqual(MagicSearchController.getSectionState('s1')!.matchPositions.length, 1);

    // 範囲の前に 2 文字、範囲の中に 1 文字を、1 回の編集で入れる
    await editor.edit(e => {
      e.insert(doc.positionAt(0), 'XX');
      e.insert(doc.positionAt(5), 'Z');
    });
    await sleep(300);
    const last = got.at(-1);
    assert.ok(last, '範囲のずれを知らせる');
    assert.strictEqual(last.sectionId, 's1');
    assert.strictEqual(last.fileName, doc.fileName);
    assert.strictEqual(doc.getText(new vscode.Range(doc.positionAt(last.start), doc.positionAt(last.end))), 'fZoo');
  });

  test('B6: 新しい語で検索すると、前の語の「今の位置」の枠を消す', async () => {
    const a = await openFixture('a.txt');
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'foo'));
    await fv.waitFor(isResults('s1'));
    await handleJumpTo(fv.view, { command: 'jumpTo', sectionId: 's1', index: 2, color: '#ff0000' });
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(lastDrawn(a.document.fileName, state.currentDecoration).length, 1);

    await handleSearch(fv.view, searchMsg('s1', 'bar'));
    assert.strictEqual(lastDrawn(a.document.fileName, state.currentDecoration).length, 0);
  });

  test('B7: タブを切り替えても「今の位置」は変わらず、1 件置換は画面の番号の箇所を置換する', async () => {
    const p = writeTempFile('rt4.txt', 'cat\ncat\ncat\n');
    const doc = await vscode.workspace.openTextDocument(p);
    await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'cat'));
    await fv.waitFor(isResults('s1'));
    await handleJumpTo(fv.view, { command: 'jumpTo', sectionId: 's1', index: 2, color: '#ff0000' });

    await openFixture('b.ts');
    await vscode.window.showTextDocument(doc);
    await sleep(100);
    assert.strictEqual(MagicSearchController.getSectionState('s1')!.currentIndex, 2);

    await handleReplaceOne(fv.view, { command: 'replaceOne', sectionId: 's1', replaceText: 'dog', index: 2 });
    assert.strictEqual(doc.getText(), 'cat\ncat\ndog\n');
    await doc.save();
  });
});
