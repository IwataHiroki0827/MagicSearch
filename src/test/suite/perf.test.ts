import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleJumpTo } from '../../view/handlers/handleJumpTo';
import { createFakeView, closeAllEditors, searchMsg, isResults, fixturePath, sleep } from '../helpers';

/**
 * 速度の計測。MAGICSEARCH_PERF=1 のときだけ動く(普段の npm test では飛ばす)。
 * 結果は out/perf-<MAGICSEARCH_PERF_LABEL>.json に書く。
 * main の版でも同じ条件で測れるよう、main にもある handleSearch / handleJumpTo だけを使う。
 */
const enabled = !!process.env.MAGICSEARCH_PERF;
const label = process.env.MAGICSEARCH_PERF_LABEL || 'current';

const N_FILES = 2000;
const LINES_PER_FILE = 200;
const BIG_MATCHES = 5000;
const JUMPS = 50;

(enabled ? suite : suite.skip)('速度の計測', function () {
  this.timeout(600000);
  const genDir = () => fixturePath('perf-gen');
  const results: Record<string, unknown> = { label, nFiles: N_FILES, linesPerFile: LINES_PER_FILE };

  suiteSetup(() => {
    fs.rmSync(genDir(), { recursive: true, force: true });
    fs.mkdirSync(genDir(), { recursive: true });
    const filler = 'const value = computeSomething(alpha, beta, gamma); // lorem ipsum dolor sit amet';
    for (let i = 0; i < N_FILES; i++) {
      const lines: string[] = [];
      for (let l = 0; l < LINES_PER_FILE; l++) {
        lines.push(l === 100 ? `${filler} needle_${i}` : filler);
      }
      fs.writeFileSync(path.join(genDir(), `f${String(i).padStart(4, '0')}.ts`), lines.join('\n'), 'utf-8');
    }
    const big: string[] = [];
    for (let l = 0; l < BIG_MATCHES; l++) {
      big.push(`line ${l} has a hit in it`);
    }
    fs.writeFileSync(path.join(genDir(), 'big.txt'), big.join('\n'), 'utf-8');
  });

  suiteTeardown(async () => {
    await closeAllEditors();
    fs.rmSync(genDir(), { recursive: true, force: true });
    fs.mkdirSync(path.resolve(__dirname, '..', '..', '..', 'out'), { recursive: true });
    const out = path.resolve(__dirname, '..', '..', '..', 'out', `perf-${label}.json`);
    fs.writeFileSync(out, JSON.stringify(results, null, 2), 'utf-8');
    console.log('[perf]', JSON.stringify(results));
  });

  test('プロジェクト全体の検索(2000 ファイル)', async () => {
    const runs: unknown[] = [];
    for (let r = 0; r < 3; r++) {
      const fv = createFakeView();
      const rssBefore = process.memoryUsage().rss;
      const t0 = performance.now();
      await handleSearch(fv.view, searchMsg(`p${r}`, 'needle_', { tabsOnlyMode: false, includePattern: 'f*.ts' }));
      const res = await fv.waitFor(isResults(`p${r}`), 600000);
      const ms = performance.now() - t0;
      const opened = vscode.workspace.textDocuments.filter(d => d.fileName.includes('perf-gen')).length;
      runs.push({
        ms: Math.round(ms),
        matches: res.matches.length,
        openedDocuments: opened,
        rssDeltaMB: Math.round((process.memoryUsage().rss - rssBefore) / 1024 / 1024),
        resultBytes: JSON.stringify(res).length,
      });
      assert.strictEqual(res.matches.length, N_FILES);
      await sleep(200);
    }
    results.projectSearch = runs;
  });

  test('1 ファイル 5000 件の検索と、↓ で 50 回移る', async () => {
    const doc = await vscode.workspace.openTextDocument(path.join(genDir(), 'big.txt'));
    await vscode.window.showTextDocument(doc);
    const fv = createFakeView();
    const t0 = performance.now();
    await handleSearch(fv.view, searchMsg('big', 'hit'));
    const res = await fv.waitFor(isResults('big'));
    const searchMs = performance.now() - t0;
    assert.strictEqual(res.matches.length, BIG_MATCHES);

    fv.clear();
    const t1 = performance.now();
    for (let i = 1; i <= JUMPS; i++) {
      await handleJumpTo(fv.view, { command: 'jumpTo', sectionId: 'big', index: i, color: '#ff0000' });
    }
    const jumpMs = performance.now() - t1;
    const bytes = fv.messages.reduce((n, m) => n + JSON.stringify(m).length, 0);
    results.bigFile = {
      searchMs: Math.round(searchMs),
      jumpAvgMs: Math.round((jumpMs / JUMPS) * 10) / 10,
      jumpBytesPerStep: Math.round(bytes / JUMPS),
    };
  });
});
