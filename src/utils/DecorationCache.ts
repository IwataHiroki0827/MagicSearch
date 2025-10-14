import * as vscode from 'vscode';

/**
 * デコレーションのキャッシュ管理クラス
 * 同じ色のデコレーションを再利用してメモリを節約
 */
export class DecorationCache {
  private static highlightCache = new Map<string, vscode.TextEditorDecorationType>();
  private static currentCache = new Map<string, vscode.TextEditorDecorationType>();

  /**
   * ハイライト用のデコレーションを取得（キャッシュから再利用）
   */
  static getOrCreateHighlightDecoration(color: string): vscode.TextEditorDecorationType {
    const cacheKey = `highlight_${color}`;

    if (!this.highlightCache.has(cacheKey)) {
      const decoration = vscode.window.createTextEditorDecorationType({
        backgroundColor: color + '66',
        borderRadius: '2px'
      });
      this.highlightCache.set(cacheKey, decoration);
      console.log(`[DecorationCache] Created new highlight decoration for color: ${color}`);
    }

    return this.highlightCache.get(cacheKey)!;
  }

  /**
   * 現在フォーカス用のデコレーションを取得（キャッシュから再利用）
   */
  static getOrCreateCurrentDecoration(color: string): vscode.TextEditorDecorationType {
    const cacheKey = `current_${color}`;

    if (!this.currentCache.has(cacheKey)) {
      const decoration = vscode.window.createTextEditorDecorationType({
        backgroundColor: color + '99',
        border: '2px solid orange',
        borderRadius: '2px'
      });
      this.currentCache.set(cacheKey, decoration);
      console.log(`[DecorationCache] Created new current decoration for color: ${color}`);
    }

    return this.currentCache.get(cacheKey)!;
  }

  /**
   * すべてのキャッシュをクリア（拡張機能の無効化時）
   */
  static clearAll(): void {
    console.log('[DecorationCache] Clearing all decoration caches');

    for (const decoration of this.highlightCache.values()) {
      decoration.dispose();
    }
    this.highlightCache.clear();

    for (const decoration of this.currentCache.values()) {
      decoration.dispose();
    }
    this.currentCache.clear();
  }

  /**
   * 特定の色のキャッシュを削除
   */
  static removeColor(color: string): void {
    const highlightKey = `highlight_${color}`;
    const currentKey = `current_${color}`;

    const highlightDecoration = this.highlightCache.get(highlightKey);
    if (highlightDecoration) {
      highlightDecoration.dispose();
      this.highlightCache.delete(highlightKey);
    }

    const currentDecoration = this.currentCache.get(currentKey);
    if (currentDecoration) {
      currentDecoration.dispose();
      this.currentCache.delete(currentKey);
    }
  }

  /**
   * キャッシュサイズを取得（デバッグ用）
   */
  static getCacheSize(): { highlight: number; current: number } {
    return {
      highlight: this.highlightCache.size,
      current: this.currentCache.size
    };
  }
}
