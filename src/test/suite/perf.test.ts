import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { handleSearch } from '../../view/handlers/handleSearch';
import { handleJumpTo } from '../../view/handlers/handleJumpTo';
import { createFakeView, closeAllEditors, searchMsg, isResults, fixturePath, sleep, openFixture } from '../helpers';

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
// 回数と 1 回の上限は環境変数で変えられる(main の版は遅いので 1 回だけ長めに測る、など)
const RUNS = Number(process.env.MAGICSEARCH_PERF_RUNS || 3);
const RUN_TIMEOUT_MS = Number(process.env.MAGICSEARCH_PERF_RUN_TIMEOUT_MS || 600000);

(enabled ? suite : suite.skip)('速度の計測', function () {
  this.timeout(RUNS * RUN_TIMEOUT_MS + 120000);
  const outDir = () => path.resolve(__dirname, '..', '..', '..', 'out');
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
    results.projectSearch = runs;
    fs.mkdirSync(outDir(), { recursive: true });
    const timeline = path.join(outDir(), `perf-${label}.timeline.jsonl`);
    fs.writeFileSync(timeline, '', 'utf-8');
    const openedCount = () => vscode.workspace.textDocuments.filter(d => d.fileName.includes('perf-gen')).length;
    // main の版は開いているエディタが無いとプロジェクト全体の検索も結果を返さない(B13)。条件を揃えるため 1 つ開いておく
    await openFixture('a.txt');
    for (let r = 0; r < RUNS; r++) {
      const fv = createFakeView();
      const rssBefore = process.memoryUsage().rss;
      const t0 = performance.now();
      // 終わらないときに「遅いだけ」か「止まっている」かを見分けるため、10 秒ごとに様子を残す
      const sampler = setInterval(() => {
        const last = fv.messages.at(-1);
        fs.appendFileSync(timeline, JSON.stringify({
          run: r,
          elapsedMs: Math.round(performance.now() - t0),
          messages: fv.messages.length,
          lastCommand: last?.command,
          lastProgress: last?.command === 'searchProgress' ? { processed: last.processed, total: last.total } : undefined,
          openedDocuments: openedCount(),
          rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
        }) + '\n', 'utf-8');
      }, 10000);
      try {
        await handleSearch(fv.view, searchMsg(`p${r}`, 'needle_', { tabsOnlyMode: false, includePattern: 'f*.ts' }));
        const res = await fv.waitFor(isResults(`p${r}`), RUN_TIMEOUT_MS);
        runs.push({
          ms: Math.round(performance.now() - t0),
          matches: res.matches.length,
          openedDocuments: openedCount(),
          rssDeltaMB: Math.round((process.memoryUsage().rss - rssBefore) / 1024 / 1024),
          resultBytes: JSON.stringify(res).length,
        });
        assert.strictEqual(res.matches.length, N_FILES);
      } catch (e) {
        runs.push({ timedOutAfterMs: Math.round(performance.now() - t0), messages: fv.messages.length, openedDocuments: openedCount(), error: String(e) });
        throw e;
      } finally {
        clearInterval(sampler);
        // 途中で落ちても、ここまでの数字を残す
        fs.writeFileSync(path.join(outDir(), `perf-${label}.json`), JSON.stringify(results, null, 2), 'utf-8');
      }
      await sleep(200);
    }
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
