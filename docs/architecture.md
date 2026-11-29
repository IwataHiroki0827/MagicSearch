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

## テスト

| コマンド | 中身 | VS Code の起動 |
|---|---|---|
| `npm run test:unit` | `src/test/unit/` の単体テスト。core と、サイドバーの Webview(jsdom で `src/view/html` を動かす。`webviewHarness.ts`) | しない |
| `npm test` | `src/test/suite/` の統合テスト。テスト用の VS Code を起動し、`test-fixtures/workspace` を開いて拡張側の処理を呼ぶ | する |

型検査は `npx tsc -p . --noEmit`、lint は `npm run lint`。

## Webview のプレビュー

`node scripts/build-webview-preview.js` で、サイドバーの画面を VS Code を起動せずにブラウザで開けるページを
`out/preview/{dark,light,hc}.html` に作る。VS Code のテーマ変数と `acquireVsCodeApi()` の偽物を差し込み、
検索の要求には見本のファイルから作った結果で答える。`file://` では読み込めないので、
`python -m http.server` などで配信して開く。ページの `window.__demo()` は、スクリーンショット用の見本操作をする。
