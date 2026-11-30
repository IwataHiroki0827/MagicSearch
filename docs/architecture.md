# MagicSearch の構成

## 層

| 層 | 場所 | vscode への依存 | 役割 |
|---|---|---|---|
| core | `src/core/` | なし | 正規表現の組み立て・一致位置の列挙・行の索引・include/exclude と既定で外すフォルダの判定・結果の並び順・ファイルの文字コードの見分け(`encoding.ts`) |
| utils | `src/utils/` | あり | core と vscode の型(`Range`・`TextDocument`・`Uri`)をつなぐ。対象ファイルの列挙、デコレーションのキャッシュ |
| controller | `src/controller/MagicSearchController.ts` | あり | セクションごとの検索状態、検索の実行と取り消し、ハイライトの適用 |
| events | `src/events/EditorEventHandlers.ts` | あり | エディタの切り替え・編集に合わせたハイライトの再適用とリアルタイム検索 |
| view | `src/view/` | あり | サイドバーの Webview の生成と、Webview から届くメッセージの処理(`handlers/`) |
| webview | `src/view/html/` | なし(ブラウザ) | サイドバーの画面。素の JavaScript で、`acquireVsCodeApi()` で拡張とメッセージをやり取りする |

vscode に依存しない処理は `src/core/` に置く。ここは Node だけで単体テストできる。

## ファイルの読み方

プロジェクト全体の検索は、開いていないファイルを TextDocument にせず `FileUtils.readTextFile` で読む。
VS Code が開いたときと同じ文字列になるように、VS Code の判定の順に寄せる。

1. 10 MB を超えるファイルは読まない
2. BOM(UTF-8・UTF-16 LE/BE)があれば、その符号化で読む
3. 先頭に NUL があれば、NUL の位置で BOM の無い UTF-16 を推定する。推定できなければバイナリとして外す
4. `files.autoGuessEncoding` が無効で `files.encoding` が UTF-8 以外なら、UTF-8 として読めるファイルもその符号化で読む(VS Code と同じ。違うと置換の桁がずれる)
5. それ以外は、UTF-8 として読めれば UTF-8。読めなければ、推定が無効なら読めない文字を置き換えて UTF-8 で読む
6. 推定が有効で UTF-8 として読めないとき・TextDecoder が読めない符号化(`cp437` など)のときだけ、`openTextDocument` で VS Code に読ませる。TextDocument を作るので、1 回の検索で `CONFIG.PERFORMANCE.MAX_OPENED_NON_UTF8_FILES`(200)個までにし、超えた分は検索せずに警告で知らせる

既定で外すフォルダ(`node_modules`・`build`・`out` など)は `CONFIG.SEARCH.DEFAULT_EXCLUDED_DIRS` の 1 か所にあり、
findFiles の除外と `FileUtils.isProjectSearchTarget`(最初の検索の後の絞り込みと、リアルタイム検索の対象の判定)の両方が使う。
名前は大文字小文字を区別しない。ワークスペースの外のファイルはプロジェクト全体の検索の対象にしない(findFiles と同じ)。

## 一致の上限

1 つのセクションで持つ一致は `CONFIG.PERFORMANCE.MAX_RESULTS`(20,000。VS Code の `search.maxResults` の既定と同じ)まで。
超えたら残りのファイルを読まずに止め、並べた先頭から上限までを残し、`state.truncated` を立てる。
リアルタイム検索で超えたときも切り、次の検索まで `truncated` のままにする(捨てた一致は分からないため)。

- 画面には `showResults` / `updateResults` の `truncated` と `limit` で知らせ、件数に「(上限)」を付ける
- 上限で止めたセクションの全置換は断る(上限より後ろの一致が置換されずに残るため)
- 計測(2026-11-30): 上限が無いと、40 万件の検索で `showResults` が 84.5MB、拡張のメモリが +218MB、結果一覧の描画は Chromium で 10 万件 2.1 秒(40 万件ならおよそ 8 秒)。
  上限ありでは 40 万件の検索が 0.19 秒・4.2MB・+18MB、2 万件の一覧の描画は 0.4 秒
- 結果一覧は、一致の番号から要素を引く表(`state.resultItems`)を作り、「今の位置」の付け替えは探さずに行う(↑↓ は 2 万件でも 0.05ms)

## リアルタイム検索

`EditorEventHandlers` は、編集された文書を 1 つの集合に集め、最後の編集から 300ms(`CONFIG.UI.DOCUMENT_CHANGE_DEBOUNCE`)後に
`MagicSearchController.reSearchDocuments` でまとめて検索し直す。結果の差し替え・描き直し・画面への `updateResults` は、セクションごとに 1 回。

- 見えていない文書(全置換が裏で開いた文書・複数ファイルの取り消し・ほかの拡張の編集)も検索し直す。
  以前は「表示したときに検索し直す」印を付けるだけで、全置換を Ctrl+Z で戻しても開いていないファイルの一致が結果に戻らなかった
- 「📄 タブのみ」のセクションは、タブで開いている文書と、既に一致のある文書だけを検索し直す(全置換が裏で開いただけの文書は対象に足さない)

## 置換の前の取り直しと、検索の途中の編集

- 置換(1 件・全部)の前に `MagicSearchController.refreshFiles` で、一致のあるファイルを今の中身で検索し直す。
  開いている文書は未保存の編集を含めて、開いていないファイルはディスクから読み直す(検索の後に `git checkout` などで外から変わったとき)。
  1 件置換は、今の一致が動いていたら置換せずに結果を更新して知らせる。
  消えたファイルは一致なしにし、ロック中などで読めなかったファイルは前の一致を残す。
  読み直しの間に別の検索が始まったり終わったりしたら(`isSameSearch`: `searchParams` が別のオブジェクトになる)置換しない
- 検索の途中に編集された文書は `reSearchInFile` が預かり(`pendingReSearch`)、検索が終わってから検索し直す。
  検索が取り消されたとき(後の検索が始まった)は、後の検索が終わったときに検索し直す
- `withProgress` が返ってから結果を書くまでの間にも取り消し(セクションの削除・後の検索)を確かめ、消えたセクションに結果を書かない

## ハイライトを残さないための決まり

拡張は「最後に実行した検索」を覚えて、リアルタイム検索でハイライトを付け直し続ける。画面の検索欄と食い違うと、
欄に無い語のハイライトが残り続ける(`:` が消えない、という報告があった)。そこで次を守る。

- 検索欄を空にしたら、Enter を待たずに空の検索を送り、結果とハイライトを消す
- Webview は隠すと破棄され、表示し直すと保存した状態から作り直す(`retainContextWhenHidden` は使わない)。
  作り直したとき、検索欄が空のセクションは `clearHighlight` を送り、画面に無いセクションは `webviewReady` の `sectionIds` で拡張が消す
- セクションの削除(`clearHighlight`)は、状態が無くてもデコレーションの種類を dispose する(dispose すると全エディタから消える)
- await の後で描き直す処理(`selectAndDecorate`)は、その間にセクションが消されていたら描かない(消したセクションのデコレーションを作り直すと、二度と消せない)

## Webview のスクリプト

| ファイル | 役割 |
|---|---|
| `modules/stateManager.js` | セクションごとの状態、保存と復元(`vscode.setState`)、ボタンの表示(`setPressed`・`setScopeButton`・`resetSectionView`) |
| `modules/searchHandlers.js` | 検索メッセージの組み立て(`buildSearchMessage`。ここだけで作る)、結果一覧の描画、「今の位置」だけの軽い更新。最後に送った検索の条件(`searchKey`)を覚える |
| `modules/eventHandlers.js` | ボタン・入力欄の操作、セクションの追加と削除。検索欄の Enter は、条件が最後の検索と同じで結果があれば次の一致へ(Shift+Enter で前へ)、違えば検索する。既定の色(テーマの検索の色の色相で、彩度と明るさを最大にした色) |
| `modules/messageHandlers.js` | 拡張から届くメッセージの処理。右クリック検索は、使っていない空のセクション(入力が空・結果なし・オプションが既定)があればそこを使い、無ければセクションを足す |
| `sidebar_main.js` | 起動。復元とイベントの登録が終わってから `webviewReady` を送る |

Webview には CSP を入れ、スクリプトは拡張の中のファイルだけを読む(インラインのスクリプトは使わない)。

## 拡張と Webview のメッセージ

| 向き | command | 中身 |
|---|---|---|
| Webview → 拡張 | `webviewReady` | 準備完了。預かっていた右クリック検索を送ってよい。画面にあるセクションの ID(`sectionIds`)を添え、拡張はそれ以外のセクションの状態とハイライトを消す(`clearSectionsExcept`) |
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

統合テストでは、`MagicSearchController.runWithProgress`(既定は `vscode.window.withProgress`)を差し替えて、
通知の「キャンセル」や、検索が返ってから結果を書くまでの間の取り消しを再現する(`leftovers.test.ts`)。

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
