# MagicSearch

**Enhanced multi-search and highlight tool for Visual Studio Code**

MagicSearchは、VSCodeの標準検索機能（Ctrl+F）を拡張し、複数の検索文字列を同時に実行・ハイライト表示できるパワフルな検索ツールです。

## ✨ Features

### 🔍 Multi-Search Capability
- **複数セクション**: 複数の検索条件を同時に管理
- **独立したハイライト**: 各検索条件ごとに異なる色でハイライト表示
- **リアルタイム検索**: 入力と同時にファイル全体を検索

### 🎨 Advanced Highlighting
- **カスタム色設定**: 各検索条件に任意の色を指定可能
- **全ファイル対応**: 開いているすべてのファイルでハイライト表示
- **ライブ更新**: ファイル切り替え時に自動でハイライトを適用

### 🔧 Powerful Search Options
- **大文字小文字区別**: Case sensitive search
- **単語境界**: Whole word matching
- **正規表現**: Regular expression support
- **範囲検索**: Selected text search mode
- **スコープ切り替え**: タブ表示ファイルのみ / プロジェクト全体の選択
- **ファイルフィルタリング**: Include/Excludeパターンでファイルを絞り込み

### 🔄 Replace Functionality
- **一件置換**: 現在フォーカスの単語を置換
- **全件置換**: 検索結果をすべて一括置換
- **ファイル横断**: 複数ファイルでの一括置換対応

### 📍 Smart Navigation
- **検索結果リスト**: ファイル別グループ化された結果表示
- **ファイル別表示切り替え**: クリックでファイルごとの結果を展開/折りたたみ
- **ワンクリックジャンプ**: 検索結果をクリックして該当箇所に移動
- **キーボードナビゲーション**: ↑↓ボタンで前後の検索結果に移動

## 🚀 Getting Started

### Installation
1. VSCodeの拡張機能マーケットプレースで「MagicSearch」を検索
2. インストールをクリック
3. VSCodeを再起動（必要に応じて）

### Usage

#### Basic Search
1. **サイドバー**のMagicSearchアイコンをクリック
2. **検索ボックス**に検索したい文字列を入力
3. **Enter**キーまたは**↓ボタン**で検索実行
4. 検索結果が**自動でハイライト**表示されます

#### Multi-Search
1. **＋ボタン**をクリックして新しい検索セクションを追加
2. 各セクションで**異なる検索条件**を設定
3. **異なる色**でそれぞれがハイライト表示されます

#### Replace Operations
1. **⮟ボタン**をクリックして置換UIを表示
2. **置換テキスト**を入力
3. **一件置換**: 現在の検索結果のみを置換
4. **全件置換**: すべての検索結果を一括置換

#### File Filtering
1. **includeボックス**: 検索対象ファイルを指定 (e.g., `*.ts,*.js`)
2. **excludeボックス**: 検索除外ファイルを指定 (e.g., `node_modules,*.min.js`)
3. **Enterキー**でフィルターを適用して検索実行

#### Result Management
1. **ファイル名をクリック**: そのファイルの検索結果を展開/折りたたみ
2. **▼/▶アイコン**: 現在の表示状態を表示
3. **状態の保持**: 次の検索でも展開/折りたたみ状態を維持

## ⌨️ Keyboard Shortcuts

- **Enter**: 次の検索結果へ移動
- **Shift + Enter**: 前の検索結果へ移動
- **置換ボックスでEnter**: 一件置換を実行
- **include/excludeボックスでEnter**: フィルターを適用して検索実行

## 🔧 Search Options

| ボタン | 機能 | 説明 |
|--------|------|------|
| **Aa** | Case Sensitive | 大文字小文字を区別 |
| **[ab]** | Whole Word | 単語境界での完全一致 |
| **.*** | Regular Expression | 正規表現での検索 |
| **⫸** | Range Search | 選択範囲内での検索 |
| **📄** | Tabs Only Mode | タブ表示ファイルのみで検索（デフォルト）|
| **🌐** | Project Mode | プロジェクト全体で検索 |

## 📁 File Filtering

### Include Patterns
- **ワイルドカード対応**: `*.ts` - TypeScriptファイルのみ
- **複数パターン**: `*.ts,*.js` - TypeScriptとJavaScriptファイル
- **フォルダパターン**: `test*` - testで始まるファイル名

### Exclude Patterns
- **フォルダ除外**: `node_modules` - node_modulesディレクトリを除外
- **ファイル拡張子**: `*.min.js` - ミニファイされたJSファイルを除外
- **複数除外**: `node_modules,*.test.*,dist` - 複数のパターンを除外

### Filter Usage
1. パターンを入力（自動検索はされない）
2. **Enterキー**でフィルターを適用
3. 結果にフィルター数がコンソールに表示

## 📊 Search Results Display

### File-grouped Results
- 検索結果は**ファイル別**にグループ化されて表示
- 各結果には**行番号**と**該当行の内容**を表示
- **現在フォーカス中**の結果は太字でハイライト
- **ファイル名クリック**で結果の展開/折りたたみが可能

### File Visibility Control
- **▼アイコン**: ファイルの結果が展開中
- **▶アイコン**: ファイルの結果が折りたたみ中
- **状態保持**: 展開/折りたたみ状態は次の検索でも維持
- **ホバー効果**: ファイルヘッダーにマウスを乗せるとハイライト

### Result Navigation
- 検索結果をクリックして該当箇所にジャンプ
- ファイルが異なる場合は自動でファイルを開いて移動
- 検索後は自動で検索ボックスにフォーカスが戻る

## 🎯 Use Cases

### パフォーマンス最適化
- **タブ表示ファイルのみ**: 📄ボタン（デフォルト）で高速検索
- **プロジェクト全体**: 🌐ボタンで必要時に切り替え
- **フィルタリング**: `include/exclude`パターンで結果を絞り込み

### コードレビュー時
- 複数の関数名やクラス名を同時に検索
- 異なる色で各要素をハイライト表示

### リファクタリング作業
- 変更対象の変数名や関数名を検索
- 一括置換で効率的な名前変更

### ドキュメント分析
- キーワードを複数設定して関連箇所を可視化
- マークダウンファイルでの章立て確認

### デバッグ作業
- エラーメッセージやログレベルを同時検索
- 問題箇所の特定を効率化

### ファイル管理タスク
- **TypeScriptプロジェクト**: `*.ts,*.tsx`で絞り込み
- **テストファイル除外**: `*.test.*,*.spec.*`をexcludeで除外
- **本番環境のみ**: `node_modules,dist,build`を除外してソースコードのみ検索

### 結果整理タスク
- **大量の結果**: ファイル別折りたたみで整理して表示
- **関連ファイルのみ**: 必要なファイルのみ展開して確認

## 🔧 Configuration

現在のバージョンでは設定はUIから直接変更できます。将来のバージョンでは以下の設定項目を予定しています：

```json
{
  "magicsearch.defaultHighlightColor": "#ffff00",
  "magicsearch.maxSearchResults": 1000,
  "magicsearch.autoSaveSearchHistory": true
}
```

## 📝 Known Issues

- 非常に大きなファイル（10MB以上）での検索時に性能が低下する場合があります
- バイナリファイルは検索対象外です
- 正規表現で複雑なパターンを使用する際は結果表示に時間がかかる場合があります
- 非常に大量のファイルがあるプロジェクトではフィルタリングを使用して性能を最適化してください

## 🚀 Release Notes

### 1.0.0 (Initial Release)
- ✅ マルチ検索・ハイライト機能
- ✅ ファイル横断検索・置換
- ✅ カスタマイズ可能なハイライト色
- ✅ 正規表現・大文字小文字区別・単語境界オプション
- ✅ 範囲検索モード
- ✅ セクション追加・削除機能
- ✅ ファイルフィルタリング機能 (Include/Excludeパターン)
- ✅ ファイル別結果の展開/折りたたみ機能

### Planned Features
- 🔄 検索履歴の保存・復元
- 🔄 キーボードショートカットのカスタマイズ
- 🔄 検索結果のエクスポート機能
- 🔄 除外ファイル・フォルダ設定

## 🤝 Contributing

MagicSearchの改善にご協力いただける場合は、以下の方法でお気軽にご参加ください：

- **Issue報告**: バグや改善提案をGitHubでお知らせください
- **機能提案**: 新機能のアイデアをお聞かせください
- **Pull Request**: コードの改善や新機能の実装

## 📄 License

このプロジェクトはMITライセンスの下で公開されています。

## 🔗 Links

- **GitHub Repository**: [magicsearch](https://github.com/username/magicsearch)
- **VS Code Marketplace**: [MagicSearch Extension](https://marketplace.visualstudio.com/items?itemName=publisher.magicsearch)

---

**MagicSearchで、より効率的なコーディング体験を！** 🎉
