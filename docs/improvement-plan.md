# MagicSearch 改修計画(2026-11-29 の調査)

main(3eb138a)のコードを全部読み、Webview をブラウザで再現(`scripts/build-webview-preview.js`)し、
統合テスト(`npm test`)で拡張側を動かして洗い出した問題と、直す順番。

重大度: **高** = 主要な機能が誤動作する / **中** = 条件付きで誤動作する・使いにくい / **低** = 軽微。

## 1. バグ

| ID | 重大度 | 内容 | 根拠(該当箇所・再現手順) |
|---|---|---|---|
| B1 | 高 | ハイライトが残る。新しい検索で一致が無くなったエディタの古いハイライトが消えない。リアルタイム検索で一致が消えた語(例: `break` → `breax`)も強調されたまま | `MagicSearchController.applyHighlightToAllEditors` は一致が 1 件以上あるエディタにしか `setDecorations` しない |
| B2 | 高 | サイドバーを一度も開いていないと、右クリック / Alt+Shift+M の検索が捨てられる(サイドバーは開くが空) | `MagicSearchSidebarView.startSearchWithSelection` が `_view` 未生成で return。`multi_searcher` ブランチでは直っている |
| B3 | 高 | 「📄 タブのみ」が、実際は「画面に見えているエディタのみ」。裏のタブは検索されない(README は「開いているタブ」) | `FileUtils.getSearchTargetFiles` が `visibleTextEditors` を使う |
| B4 | 中 | リアルタイム検索で、一致の数が変わらない編集(上に行を足す等)では、結果一覧の行番号と行の文字列が古いまま | `reSearchInFile` と Webview の `handleIncrementalUpdate` が件数の変化しか見ない |
| B5 | 中 | リアルタイム検索が、範囲検索(☰)と include / exclude を無視してファイル全体を検索し直す | `reSearchInFile` は検索語とオプションしか保存していない |
| B6 | 中 | 新しい語で検索し直すと、前の語の「今の位置」の枠(オレンジ)が残る | `handleSearchResults` が方向指定なしの検索で `currentDecoration` を消さない |
| B7 | 中 | タブを切り替えると拡張側の「今の位置」だけが変わり、画面の表示とずれる。「1 件置換」が画面と違う箇所を置換する | `EditorEventHandlers.updateSectionStates` が Webview に知らせずに `currentIndex` を書き換える |
| B8 | 中 | セクションを追加すると、1 つ目のセクションの Aa/[ab]/.*/☰ の有効表示と置換の矢印がそのまま写り、内部の設定とずれる(画面で確認) | `eventHandlers.js addSection` がボタンの見た目を初期化しない |
| B9 | 中 | 正規表現モードで Aa が効かない(常に区別する)。正規表現モードで [ab] が効かない。日本語や記号で始まる語(`検索`・`$var`)は [ab] で一致しない | `createSearchRegex` が正規表現モードで `i` を付けない。単語境界に ASCII のみの `\b` を使う |
| B10 | 中 | 全置換が、対象のファイルをすべてタブとして開く | `handleReplaceAll` がファイルごとに `showTextDocument` する |
| B11 | 低 | 壊れた正規表現で検索すると、エラーの後も前の結果とハイライトが残る | 例外の後も `handleSearchCompletion` が前の状態を送る |
| B12 | 低 | include の `*.ts` の `.` が任意の 1 文字として扱われる(`xts` にも当たる) | `compilePatterns` が `.` をエスケープしない |
| B13 | 低 | 出力パネルなどテキスト以外にフォーカスがあると、プロジェクト全体の検索でも何も起きないか「Unsupported file type」になる | `handleSearch` がアクティブなエディタを必須にしている |
| B14 | 低 | コマンドパレットに実装の無い「Hello World」が出る(実行するとエラー)。repository の URL が仮の値 | `package.json` |
| B15 | 低 | 同じセクションで検索が重なると、古い検索の後始末が新しい検索の取り消し用トークンを消す | `executeSearch` の `finally` |
| B16 | 低 | ハイコントラストテーマでは既定のハイライト色が `#000000`(透明な色を変換したもの)になり、ほぼ見えない | `toColorInputValue` が透明度を捨てる |

## 2. パフォーマンス

| ID | 重大度 | 内容 | 根拠 |
|---|---|---|---|
| P1 | 高 | プロジェクト全体の検索で、全ファイル(最大 5000)を `openTextDocument` で開く。拡張ホストのメモリが増え、言語拡張の解析も誘発する | `searchInFile`。計測は PR に記載 |
| P2 | 高 | ↑↓ や結果のクリックのたびに、全結果を送り直し(一致ごとに `openTextDocument`)、Webview が結果一覧を 2 回作り直す | `handleJumpTo.sendUpdatedResults`、`updateResultView` |
| P3 | 中 | 検索結果の行の文字列を、一致ごとに `openTextDocument` で取り直す | `handleSearch.convertSearchResults` |
| P4 | 低 | 検索のたびに通知(右下のトースト)が出る | `withProgress({ location: Notification })` |
| P5 | 低 | 結果一覧の件数に上限が無い(`MAX_VISIBLE_RESULTS` は定義だけ) | `Config.ts` |

## 3. UI

| ID | 重大度 | 内容 |
|---|---|---|
| U1 | 中 | ダーク・ハイコントラストで、ボタンと入力欄が白いまま(テーマの色を使っていない) |
| U2 | 中 | ハイコントラストで、有効なトグル(Aa など)が「ボタンが消えた」ように見える |
| U3 | 中 | ↓ ↑ Aa [ab] .* と色の欄に説明(title / aria-label)が無い。トグルに `aria-pressed` が無い。説明が日本語と英語で混在 |
| U4 | 中 | 検索結果・ファイル見出し・結果の見出しがキーボードで操作できない(`div` + `onclick`) |
| U5 | 中 | サイドバーの幅が 340px 未満だと横スクロールが出て、☰ と × が隠れる(`html { min-width: 340px }`) |
| U6 | 低 | 「今の位置」の枠がオレンジ固定。スクロールバー(概要ルーラー)に一致の印が無い |

## 4. アーキテクチャ

| ID | 重大度 | 内容 |
|---|---|---|
| A1 | 中 | 拡張と Webview のメッセージに型が無い(`any`)。`MagicSearchController.search` が 19 個の位置引数 |
| A2 | 中 | 「今の位置」を拡張と Webview の両方が持ち、食い違う(B7 の原因) |
| A3 | 中 | Webview の使われていないコード: `searchCache.js`(保存するだけで読まれない)、`eventHandlers.js` の 6 関数の二重定義、`requestStateRestore` など |
| A4 | 中 | 検索メッセージの組み立てが Webview の 5 か所に重複 |
| A5 | 低 | Webview に CSP と `<meta charset>` が無い |
| A6 | 低 | テストがサンプル 1 件だけ(本改修で追加) |

## 5. 直す順番(1 PR = 1 目的)

| 順 | PR | 対象 |
|---|---|---|
| 1 | 土台: 純粋なロジックを `src/core` に切り出し単体テスト + この計画 | A6 の一部 |
| 2 | 統合テストの土台 | A6 |
| 3 | ハイライトと「今の位置」の同期 | B1・B4・B5・B6・B7・B15 |
| 4 | 検索の意味の修正 | B3・B9・B11・B12・B13・B16 |
| 5 | サイドバー操作の修正 | B2・B8・B14 |
| 6 | 速度: 開いていないファイルを開かずに検索、移動で結果を送り直さない、全置換を WorkspaceEdit に | P1〜P5・B10 |
| 7 | Webview の整理: 型付きメッセージ・死にコード・重複・CSP | A1・A3・A4・A5 |
| 8 | UI: テーマの色・アクセシビリティ・キーボード・狭い幅 | U1〜U6 |

7 と 8 は、計画のときと順番を入れ替えた。UI の修正で触るトグル表示の処理が 5 か所に重複していたので、先に整理した。

大きな作り直し(Webview をフレームワークに載せ替える、状態を拡張側に一本化する等)はしない。
各 PR は、その PR で直すバグを先にテストで再現(赤)してから直す(緑)。

## 6. ブランチの状況(2026-11-29)

| ブランチ | main に入っているか | 中身 |
|---|---|---|
| feature/file_organization | 入っている | ファイル分割 |
| feature/quick_all_file_search | 入っている | Enter の移動の高速化 |
| feature/right_click_command | 入っている | 右クリックからの検索 |
| feature/save_search_status | 入っている | タブを切り替えても検索を保持 |
| feature/search_update | 入っている | 検索まわりの更新 |
| multi_searcher | 入っていない(main より 7 件先、3 件後ろ) | 拡張名を MultiSearcher に変える作業と、main と並行に入れたバグ修正。名前をそろえて比べると、main に無い機能の差は B2 の修正と「初期化の後で webviewReady を送る」の 2 点だけ。B2 は PR 5 で取り込む。名称変更は採否が決まっていないので触らない |

## 7. レビューで残した指摘(#11、2026-11-29)

PR 2〜8 のレビューで重大度が低く残した指摘は、#11 でまとめて直した。

| 内容 | 対応 |
|---|---|
| 開いていないファイルが検索の後に外で変わると、古い位置で置換する | 置換の前に、開いていないファイルもディスクから読み直す(`refreshFiles`) |
| `withProgress` が返ってから結果を書くまでの間の取り消し | 結果を書く直前にトークンを確かめる |
| 通知の「キャンセル」の経路にテストが無い | `runWithProgress` を差し替えて統合テストを足した |
| UTF-8 でないファイルを毎回 `openTextDocument` で開く。UTF-16 が検索されない | BOM・UTF-16 の推定・`files.encoding` で読み、開くのは推定が有効なときだけ(1 回 200 個まで) |
| 既定で外すフォルダの判定が大文字小文字を区別する・ワークスペースの外の扱い・一覧の二重 | `Config.ts` の 1 か所にし、区別せずに比べる。ワークスペースの外は対象にしない |
| 検索の途中に編集したファイルが、次に編集するまで再検索されない | 預かって、検索が終わってから検索し直す |
| 右クリック検索が、空のセクションを残して新しいセクションを足す | 使っていない空のセクションがあればそこを使う |
| lint の警告 | 0 件にした |
| (#11 の後に報告)検索欄を消しても `:` のハイライトが残る | 検索欄を空にしたら消す。Webview を作り直したとき、画面に無い検索のハイライトを消す |
| `multi_searcher` ブランチ(MultiSearcher への改名) | 持ち主の判断を待つので触らない |
