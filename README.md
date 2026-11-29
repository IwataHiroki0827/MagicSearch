# MagicSearch

**Advanced Multi-Search & Highlight Tool for VSCode**

A powerful search extension that enables multiple simultaneous searches with color-coded highlighting for each search pattern.

![MagicSearch in VS Code: two search sections, "results" in red and "regex" in pink, highlighted at the same time in the editor, each with its match count and a list of matching lines](docs/images/magicsearch-in-vscode.png)

The sidebar follows your color theme, including high contrast themes, and works in narrow sidebars.

| Dark (replace box open) | High contrast | Light, narrow sidebar |
| --- | --- | --- |
| ![Sidebar in a dark theme with the replace box open](docs/images/sidebar-dark.png) | ![Sidebar in a high contrast theme](docs/images/sidebar-hc.png) | ![Sidebar in a light theme at 260px width](docs/images/sidebar-light-narrow.png) |

## ✨ Key Features

### 🔍 Multi-Search
- **Multiple search patterns** running simultaneously
- **Unique colors** for each search pattern
- **Real-time search**: Auto-update results during file editing
- **Fast response** with optimized memory efficiency

### 🎯 Quick Search
- **Context menu search**: Select text → Right-click → "Start Magic Search"
- **Command palette**: `Ctrl+Shift+P` → "MagicSearch: Start Magic Search"
- **Auto-section creation** with instant search execution

### 🎨 Highlight Features
- **Custom colors**: Assign any color to each search pattern
- **Scrollbar marks**: Matches are also shown in the editor's scrollbar (overview ruler)
- **All files supported**: Highlights across all open files
- **State persistence**: Search state maintained after tab switching
- **Auto-update**: Real-time highlight and result updates during code editing

### 🔄 Replace Features
- **Single replace**: Replace current focused occurrence
- **Replace all**: Batch replace all matches
- **Cross-file**: Bulk replacement across multiple files as one edit (one Ctrl+Z undoes it). Files are not opened in tabs; changed files stay unsaved until you save them (e.g. **File > Save All**)

## 🚀 How to Use

### Basic Search
1. Click the **MagicSearch** icon in the sidebar
2. Enter search text in the search box
3. Press **🔍 button** or **Enter** key to execute search
4. Press **Enter** again to go to the next match and **Shift+Enter** to go to the previous one (as in VS Code's find box), or use the **↑↓ buttons**
5. Clear the search box to remove that section's results and highlights right away

### Context Menu Search (Recommended)
1. **Select text** in the editor
2. **Right-click** → "**Start Magic Search**"
3. Search starts immediately in an empty, unused section (no search text, no filters, default options); if there is none, a new section is added
4. Text is highlighted with a random color
5. Works even if the MagicSearch sidebar has never been opened in the window

### Multi-Search
1. Click **+ button** to add new search section
2. Set different search patterns for each section
3. Each pattern is highlighted with a different color. A new section starts with the most vivid color of your theme's find-highlight hue (the top-right of the color picker); change it with the color box

### Replace Operations
1. Click **⮟ button** to show replace UI
2. Enter replacement text
3. Execute **single replace** or **replace all**

While a search is still running, replacing is refused with a message; replace after it finishes. Before replacing, MagicSearch re-reads the files with matches, including files that are not open (for example after `git checkout`), so text is replaced where it is now. If the current match moved, single replace refreshes the results and asks you to replace again instead of replacing the wrong text.

## 🔧 Search Options

| Button | Feature | Description |
|--------|---------|-------------|
| **Aa** | Case Sensitive | Match case exactly (also in regex mode) |
| **[ab]** | Whole Word | Match whole words only (works with Japanese and symbols such as `$var`, also in regex mode) |
| **.*** | Regular Expression | Use regex patterns |
| **▼** | Replace | Enable replace mode |
| **☰** | Range Search | Search within selection |
| **📄** | Tabs Only | Search all files opened in tabs, including tabs hidden behind others (faster) |
| **🌐** | Project Mode | Search entire project |

## 📁 File Filtering

### Include/Exclude Patterns
- **Include**: `*.ts,*.js` - Search specific files only
- **Exclude**: `node_modules,dist` - Exclude specific files/folders
- `*` matches any characters and `?` matches one character. Other words match if the file name or path contains them
- Project search always skips the folders `node_modules`, `build`, `dist`, `out`, `coverage`, `.git`, `.vscode`, `temp` and `tmp` (in any letter case, e.g. `Build`), and files outside the workspace folders
- An invalid regular expression is reported in the result header, and the previous results are cleared
- Searching tabs or the whole project works even when the focus is on a panel (e.g. Output); only range search needs a text editor
- Range search (**☰**) uses the text selected when you turn it on. With no selection (just a cursor) it asks you to select a range instead of searching the whole file, and it only searches the file the range was selected in
- When you edit above or inside the range, the range moves and grows with the text
- Press **Enter** to apply filters

### Recommended Patterns
```
Include: *.ts,*.tsx,*.js,*.jsx
Exclude: node_modules,dist,build,coverage,.git
```

## 🔄 Real-time Search

MagicSearch **automatically updates** search results during file editing.

### Example
1. Execute search for "break" keyword
2. Add new "break" in the editor
3. **Search results update automatically** and new line is highlighted

### Features
- **Debounce processing**: 500ms wait to reduce unnecessary searches
- **Memory efficient**: Re-search only modified files
- **Same target**: Re-search uses the same options and target as the original search (range, include/exclude)
- **No stale highlights**: Highlights disappear as soon as the text no longer matches
- **Background operation**: Lightweight design that doesn't interfere with editing

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| **Alt+Shift+M** | Start Magic Search with selected text |
| **Enter** in search box | Execute search (highlight only). Once results are shown, go to the next match |
| **Shift+Enter** in search box | Go to the previous match |
| **Enter in replace box** | Execute single replace |
| **Enter in filter box** | Apply filter and search |
| **F3 / Shift+F3** (in a section) | Go to next / previous match |
| **Tab, then Enter / Space** | Jump to a result, fold a file, or show/hide the result list |

### Customizing Shortcuts
Open keyboard shortcuts settings with `Ctrl+K Ctrl+S` and search for "Start Magic Search" to customize the keybinding.

## 🎯 Common Use Cases

### Code Review
- Select variable/function name and right-click search
- Highlight multiple elements with color coding

### Debugging
- Select error message to identify related locations
- Search multiple log levels simultaneously

### Refactoring
- Search target elements to check impact scope
- Efficient renaming with bulk replace

### API Exploration
- Select method name to find usage locations
- Cross-search library features

## 💡 Performance Tips

### Real-time Search Optimization
- **Debounce**: Wait 500ms after file edit before re-searching
- **Differential updates**: Update the result list only when matches change (count or position)
- **No document loading**: Project search reads files that are not open directly, without loading them as editor documents. Open files are searched including unsaved edits. Files are decoded the way VS Code would: by BOM (UTF-8 / UTF-16), as UTF-16 without BOM, as UTF-8, or with your `files.encoding` setting. Only when `files.autoGuessEncoding` is on (or the encoding is one the extension cannot decode) does VS Code open the file, up to 200 files per search; MagicSearch tells you if it skipped any. Files over 10 MB are skipped
- **Edits during a search**: Files you edit while a search is running are searched again as soon as it finishes
- **Light navigation**: ↑↓ and clicking a result only move the current mark; the result list is not rebuilt
- **Quiet progress**: Only project-wide searches show a notification; tab and range searches show progress in the status bar
- **Batch processing**: Efficiently process multiple files in parallel

### Large Projects
- Use **📄 Tabs Only** mode (default)
- Actively use **Include/Exclude** patterns
- Real-time search targets only opened files

---

**Enjoy efficient searching with MagicSearch!** 🚀
