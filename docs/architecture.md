# MagicSearch の構成

## 層

| 層 | 場所 | vscode への依存 | 役割 |
|---|---|---|---|
| core | `src/core/` | なし | 正規表現の組み立て・一致位置の列挙・行の索引・include/exclude の絞り込み・結果の並び順 |
| utils | `src/utils/` | あり | core と vscode の型(`Range`・`TextDocument`・`Uri`)をつなぐ。対象ファイルの列挙、デコレーションのキャッシュ |
| controller | `src/controller/MagicSearchController.ts` | あり | セクションごとの検索状態、検索の実行と取り消し、ハイライトの適用 |
| events | `src/events/EditorEventHandlers.ts` | あり | エディタの切り替え・編集に合わせたハイライトの再適用とリアルタイム検索 |
| view | `src/view/` | あり | サイドバーの Webview の生成と、Webview から届くメッセージの処理(`handlers/`) |
| webview | `src/view/html/` | なし(ブラウザ) | サイドバーの画面。素の JavaScript で、`acquireVsCodeApi()` で拡張とメッセージをやり取りする |

vscode に依存しない処理は `src/core/` に置く。ここは Node だけで単体テストできる。

## Webview のスクリプト

| ファイル | 役割 |
|---|---|
| `modules/stateManager.js` | セクションごとの状態、保存と復元(`vscode.setState`)、ボタンの表示(`setPressed`・`setScopeButton`・`resetSectionView`) |
| `modules/searchHandlers.js` | 検索メッセージの組み立て(`buildSearchMessage`。ここだけで作る)、結果一覧の描画、「今の位置」だけの軽い更新 |
| `modules/eventHandlers.js` | ボタン・入力欄の操作、セクションの追加と削除 |
| `modules/messageHandlers.js` | 拡張から届くメッセージの処理 |
| `sidebar_main.js` | 起動。復元とイベントの登録が終わってから `webviewReady` を送る |

Webview には CSP を入れ、スクリプトは拡張の中のファイルだけを読む(インラインのスクリプトは使わない)。

## 拡張と Webview のメッセージ

| 向き | command | 中身 |
|---|---|---|
| Webview → 拡張 | `webviewReady` | 準備完了。預かっていた右クリック検索を送ってよい |
| Webview → 拡張 | `search` | 検索語・オプション・対象(`SearchMessage`) |
| Webview → 拡張 | `jumpTo` | 番号の一致へ移る(`JumpToMessage`) |
| Webview → 拡張 | `replaceOne` / `replaceAll` | 置換(`ReplaceMessage`。1 件置換は画面の番号を送る) |
| Webview → 拡張 | `getSelectionRange` / `clearHighlight` | 範囲検索の範囲を取る / セクションのハイライトを消す |
| 拡張 → Webview | `showResults` | 検索結果の全件と行の文字列。検索できなかったときは `error` |
| 拡張 → Webview | `setCurrentIndex` | 「今の位置」だけが変わった(↑↓・クリック) |
| 拡張 → Webview | `updateResults` | リアルタイム検索で結果が変わった |
| 拡張 → Webview | `addSectionWithSearch` | 右クリック検索 |
| 拡張 → Webview | `replaceOneComplete` / `search` / `setSelectionRange` | 置換の後の再検索の依頼 / 範囲(オフセットと選んだファイル名。エディタが無ければ null) |
| 拡張 → Webview | `rangeChanged` | 編集でずれた範囲。Webview は覚えるだけで検索しない(範囲は拡張側の `scope.range` が正本で、Webview は次の検索で送るための写し) |

型と検証は `src/types/index.ts`(`isJumpToMessage`・`isReplaceMessage`)と `MagicSearchSidebarView.isSearchMessage`。

## テスト

| コマンド | 中身 | VS Code の起動 |
|---|---|---|
| `npm run test:unit` | `src/test/unit/` の単体テスト。core と、サイドバーの Webview(jsdom で `src/view/html` を動かす。`webviewHarness.ts`) | しない |
| `npm test` | `src/test/suite/` の統合テスト。テスト用の VS Code を起動し、`test-fixtures/workspace` を開いて拡張側の処理を呼ぶ | する |

型検査は `npx tsc -p . --noEmit`、lint は `npm run lint`。

`npm test` には、環境変数で動く条件付きのテストが 2 つある(普段は飛ばす)。

| 環境変数 | 中身 |
|---|---|
| `MAGICSEARCH_PERF=1`(`MAGICSEARCH_PERF_LABEL`・`_RUNS`・`_RUN_TIMEOUT_MS`) | `perf.test.ts`。2000 ファイルのプロジェクト全体の検索と、1 ファイル 5000 件での移動を測り、`out/perf-<label>.json` と 10 秒ごとの様子 `out/perf-<label>.timeline.jsonl` に書く。main の版と比べるときは、main の worktree にこのファイルと `helpers.ts` を写して同じ条件で回す |
| `MAGICSEARCH_SHOT=1`(`MAGICSEARCH_SHOT_HOLD_MS`) | `screenshot.test.ts`。本物の拡張のコマンドで 2 語を検索した場面を作り、`out/shot-ready` を置いて止まる。その間に外からウィンドウを撮る(README の `docs/images/magicsearch-in-vscode.png`) |

## Webview のプレビュー

`node scripts/build-webview-preview.js` で、サイドバーの画面を VS Code を起動せずにブラウザで開けるページを
`out/preview/{dark,light,hc}.html` に作る。VS Code のテーマ変数と `acquireVsCodeApi()` の偽物を差し込み、
検索の要求には見本のファイルから作った結果で答える。`file://` では読み込めないので、
`python -m http.server` などで配信して開く。ページの `window.__demo()` は、スクリーンショット用の見本操作をする。
