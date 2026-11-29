/**
 * サイドバーの起動処理
 */
const vscode = acquireVsCodeApi();

document.addEventListener('DOMContentLoaded', () => {
  window.MessageHandlers.setupMessageHandlers();

  const restored = window.StateManager.restoreState();
  if (restored) {
    // 2 つ目以降のセクションは restoreState の中でイベントを付けている
    const firstSection = document.querySelector('.section-frame');
    if (firstSection) {
      window.EventHandlers.bindSectionEvents(firstSection);
    }
  } else {
    const color = window.EventHandlers.defaultHighlightColor();
    document.querySelectorAll('.section-frame').forEach(section => {
      section.querySelectorAll('input[type="color"]').forEach(input => { input.value = color; });
      window.StateManager.setScopeButton(section.querySelector('[data-role="scopeBtn"]'), true);
      window.EventHandlers.bindSectionEvents(section);
    });
  }

  const addBtn = document.querySelector('.add-section-btn');
  if (addBtn) {
    addBtn.onclick = window.EventHandlers.addSection;
  }

  // セクションの復元とイベントの登録が終わってから、拡張に準備完了を知らせる
  // (先に知らせると、預かっていた右クリック検索が復元の途中に届く)
  // 画面にあるセクションの ID を添える(拡張は、これ以外のセクションのハイライトを消す)
  const sectionIds = [...document.querySelectorAll('.section-frame')].map(s => s.dataset.sectionId);
  vscode.postMessage({ command: 'webviewReady', sectionIds });
});
