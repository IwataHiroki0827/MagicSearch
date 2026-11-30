import * as assert from 'assert';
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleReplaceOne } from '../../view/handlers/handleReplaceOne';
import { handleReplaceAll } from '../../view/handlers/handleReplaceAll';
import { MagicSearchController } from '../../controller/MagicSearchController';
import { DecorationCache } from '../../utils/DecorationCache';
import { CONFIG } from '../../constants/Config';
import {
  createFakeView, closeAllEditors, searchMsg, isResults, writeTempFile, removeTempDir, fixturePath, sleep,
} from '../helpers';

/**
 * レビューで残した指摘(#11)の修正。
 */
suite('#11 レビューで残した指摘', () => {
  const originalRunner = MagicSearchController.runWithProgress;

  teardown(async () => {
    MagicSearchController.runWithProgress = originalRunner;
    for (const [id] of MagicSearchController.getAllSectionStates()) {
      MagicSearchController.clearHighlight(id);
    }
    await closeAllEditors();
    removeTempDir();
  });

  /** withProgress の代わり。task を呼ぶ前後に、テストの操作を挟む */
  function stubRunner(opts: {
    token?: vscode.CancellationToken;
    after?: () => Promise<void> | void;
  }): void {
    const token = opts.token ?? new vscode.CancellationTokenSource().token;
    MagicSearchController.runWithProgress = (async (_options: unknown, task: any) => {
      const result = await task({ report: () => undefined }, token);
      await opts.after?.();
      return result;
    }) as typeof vscode.window.withProgress;
  }

  function projectSearch(sectionId: string, text: string, include: string) {
    return searchMsg(sectionId, text, { tabsOnlyMode: false, includePattern: include });
  }

  test('通知の「キャンセル」で止めると、前の結果を消して「検索を中断しました」と返す', async () => {
    writeTempFile('uc.txt', 'cat\n');
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'cat', 'uc.txt'));
    assert.strictEqual((await fv.waitFor(isResults('s1'))).matches.length, 1);
    fv.clear();

    const cancelled = new vscode.CancellationTokenSource();
    cancelled.cancel();
    stubRunner({ token: cancelled.token });
    await handleSearch(fv.view, projectSearch('s1', 'cat', 'uc.txt'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.error, '検索を中断しました');
    assert.strictEqual(res.matches.length, 0);
    const state = MagicSearchController.getSectionState('s1')!;
    assert.strictEqual(state.matchPositions.length, 0);
    assert.strictEqual(state.searchParams, undefined, 'リアルタイム検索で前の語がよみがえらない');
    assert.strictEqual(MagicSearchController.isSearching('s1'), false);
  });

  test('検索が返ってから結果を書くまでの間にセクションを消したら、結果を書かない', async () => {
    writeTempFile('gap.txt', 'cat\n');
    const fv = createFakeView();
    stubRunner({ after: () => MagicSearchController.clearHighlight('s1') });
    await handleSearch(fv.view, projectSearch('s1', 'cat', 'gap.txt'));
    await sleep(50);
    assert.strictEqual(MagicSearchController.getSectionState('s1'), undefined);
    assert.ok(!fv.messages.some(isResults('s1')), '消したセクションに結果を送らない');
  });

  test('検索の途中に編集した文書は、検索が終わってから検索し直す', async () => {
    const p = writeTempFile('during.txt', 'cat\n');
    const doc = await vscode.workspace.openTextDocument(p);
    const editor = await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    stubRunner({
      // 検索が文書を読んだ後に編集し、リアルタイム検索(デバウンスの後に呼ばれる)を検索の途中に起こす
      after: async () => {
        await editor.edit(e => e.insert(new vscode.Position(1, 0), 'cat again\n'));
        await MagicSearchController.reSearchInFile('s1', doc);
      },
    });
    await handleSearch(fv.view, searchMsg('s1', 'cat'));
    const res = await fv.waitFor(isResults('s1'));
    assert.deepStrictEqual(res.matches.map((m: any) => m.line), [0, 1]);
  });

  test('開いていないファイルが検索の後に外で変わっても、全置換は今の中身の位置で置換する', async () => {
    const p = writeTempFile('ext-all.txt', 'cat one\ncat two\n');
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'cat', 'ext-all.txt'));
    assert.deepStrictEqual((await fv.waitFor(isResults('s1'))).matches.map((m: any) => m.line), [0, 1]);

    fs.writeFileSync(p, 'new top\ncat one\ncat two\n', { encoding: 'utf-8' }); // git checkout などで変わった
    await handleReplaceAll(fv.view, { command: 'replaceAll', sectionId: 's1', replaceText: 'dog' });
    const doc = vscode.workspace.textDocuments.find(d => d.fileName === p)!;
    assert.strictEqual(doc.getText(), 'new top\ndog one\ndog two\n');
  });

  test('開いていないファイルが外で変わって今の一致が動いたら、1 件置換は置換せずに結果を取り直す', async () => {
    const p = writeTempFile('ext-one.txt', 'cat one\n');
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'cat', 'ext-one.txt'));
    await fv.waitFor(isResults('s1'));

    fs.writeFileSync(p, 'new top\ncat one\n', { encoding: 'utf-8' });
    await handleReplaceOne(fv.view, { command: 'replaceOne', sectionId: 's1', replaceText: 'dog', index: 0 });
    assert.strictEqual(fs.readFileSync(p, 'utf-8'), 'new top\ncat one\n');
    assert.ok(!vscode.workspace.textDocuments.some(d => d.fileName === p && d.isDirty), '置換していない');
    const state = MagicSearchController.getSectionState('s1')!;
    assert.deepStrictEqual(state.matchPositions.map(m => m.range.start.line), [1], '結果を今の位置に取り直す');
  });

  test('BOM 付きの UTF-16 のファイルも、開かずに検索する', async () => {
    const p = writeTempFile('u16.txt', '');
    fs.writeFileSync(p, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('x\nneedle16 here\n', 'utf16le')]));
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'needle16', 'u16.txt'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 1);
    assert.strictEqual(res.matches[0].line, 1);
    assert.strictEqual(res.matches[0].start, 0);
    assert.ok(!vscode.workspace.textDocuments.some(d => d.fileName === p), 'TextDocument を作らない');
  });

  test('UTF-8 でないファイルは、files.encoding で読み、TextDocument を作らない(推定が無効のとき)', async () => {
    const p = writeTempFile('sjis.txt', '');
    // 「検索」(Shift_JIS)+ ASCII
    fs.writeFileSync(p, Buffer.concat([Buffer.from([0x8c, 0x9f, 0x8d, 0xf5]), Buffer.from(' needlesj\n')]));
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'needlesj', 'sjis.txt'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 1);
    assert.ok(!vscode.workspace.textDocuments.some(d => d.fileName === p), 'TextDocument を作らない');
  });

  test('サイドバーを作り直したとき、画面に無いセクションのハイライトを消す(":" が残る不具合)', async () => {
    writeTempFile('colon.txt', 'a: 1\nb: 2\n');
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('gone', ':', 'colon.txt'));
    await handleSearch(fv.view, projectSearch('kept', ':', 'colon.txt'));
    assert.ok(DecorationCache.getSectionIds().includes('gone'));

    MagicSearchController.clearSectionsExcept(['kept']);
    assert.strictEqual(MagicSearchController.getSectionState('gone'), undefined);
    assert.ok(!DecorationCache.getSectionIds().includes('gone'), 'デコレーションを dispose して全エディタから消す');
    assert.ok(MagicSearchController.getSectionState('kept'));
  });

  test('状態が無くてデコレーションだけ残ったセクションも、clearHighlight で消せる', () => {
    DecorationCache.getOrCreateHighlightDecoration('orphan', '#ff0000');
    MagicSearchController.clearHighlight('orphan');
    assert.ok(!DecorationCache.getSectionIds().includes('orphan'));
  });

  test('files.encoding が UTF-8 以外なら、UTF-8 として読めるファイルも VS Code と同じ符号化で読む(置換の位置がずれない)', async () => {
    const files = vscode.workspace.getConfiguration('files');
    await files.update('encoding', 'shiftjis', vscode.ConfigurationTarget.Workspace);
    try {
      const p = writeTempFile('enc.txt', '日本語 needleenc\n'); // UTF-8 で書く
      const fv = createFakeView();
      await handleSearch(fv.view, projectSearch('s1', 'needleenc', 'enc.txt'));
      const res = await fv.waitFor(isResults('s1'));
      assert.strictEqual(res.matches.length, 1);
      const doc = await vscode.workspace.openTextDocument(p);
      const expected = doc.positionAt(doc.getText().indexOf('needleenc'));
      assert.strictEqual(res.matches[0].start, expected.character, 'VS Code が開いた文書と同じ桁');
    } finally {
      await files.update('encoding', undefined, vscode.ConfigurationTarget.Workspace);
      // 設定を書いたときに作られた .vscode/settings.json を残さない
      fs.rmSync(fixturePath('.vscode'), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  test('一致が上限を超えたら上限で止め、全置換は断る(1 ファイルに 30 万件あっても落ちない)', async () => {
    const perf = CONFIG.PERFORMANCE as { MAX_RESULTS: number };
    const original = perf.MAX_RESULTS;
    perf.MAX_RESULTS = 1000;
    try {
      // 1 ファイルに 30 万件。以前は push(...配列) の引数が多すぎて検索ごと失敗した
      const p = writeTempFile('many.txt', 'a'.repeat(300000));
      const fv = createFakeView();
      await handleSearch(fv.view, projectSearch('s1', 'a', 'many.txt'));
      const res = await fv.waitFor(isResults('s1'), 60000);
      assert.strictEqual(res.error, undefined);
      assert.strictEqual(res.matches.length, 1000);
      assert.strictEqual(res.truncated, true);
      assert.strictEqual(res.limit, 1000);
      assert.strictEqual(res.matches[0].start, 0, '前から残す');

      const before = fs.readFileSync(p, 'utf-8');
      await handleReplaceAll(fv.view, { command: 'replaceAll', sectionId: 's1', replaceText: 'b' });
      assert.ok(!vscode.workspace.textDocuments.some(d => d.fileName === p && d.isDirty), '一部だけ置換しない');
      assert.strictEqual(fs.readFileSync(p, 'utf-8'), before);
    } finally {
      perf.MAX_RESULTS = original;
    }
  });

  test('上限に届かない検索は truncated にならない', async () => {
    writeTempFile('few.txt', 'a a a\n');
    const fv = createFakeView();
    await handleSearch(fv.view, projectSearch('s1', 'a', 'few.txt'));
    const res = await fv.waitFor(isResults('s1'));
    assert.strictEqual(res.matches.length, 3);
    assert.strictEqual(res.truncated, false);
  });

  test('既定で外すフォルダは大文字小文字を区別せず、最初の検索とリアルタイム検索で同じに外す', async () => {
    writeTempFile('keep.txt', 'needleB\n');
    const dir = fixturePath(path.join('tmp-gen', 'Build'));
    fs.mkdirSync(dir, { recursive: true });
    const built = path.join(dir, 'x.txt');
    fs.writeFileSync(built, 'needleB\n', { encoding: 'utf-8' });

    const fv = createFakeView();
    await handleSearch(fv.view, searchMsg('s1', 'needleB', { tabsOnlyMode: false }));
    const res = await fv.waitFor(isResults('s1'));
    assert.deepStrictEqual(res.matches.map((m: any) => path.basename(m.fileName)), ['keep.txt']);

    const doc = await vscode.workspace.openTextDocument(built);
    await MagicSearchController.reSearchInFile('s1', doc);
    const state = MagicSearchController.getSectionState('s1')!;
    assert.ok(!state.matchPositions.some(m => m.fileName === built), 'リアルタイム検索でも Build/ を外す');
  });
});
