import * as vscode from 'vscode';

/**
 * セクションごとのデコレーション情報
 */
interface SectionDecorationInfo {
  decoration: vscode.TextEditorDecorationType;
  color: string;
}

/**
 * デコレーションのキャッシュ管理クラス
 * セクションIDごとにデコレーションを管理（同じ色でも別セクションは別管理）
 */
export class DecorationCache {
  // セクションID -> デコレーション情報 のマッピング
  private static highlightCache = new Map<string, SectionDecorationInfo>();
  private static currentCache = new Map<string, SectionDecorationInfo>();

  /**
   * セクション用のハイライトデコレーションを取得または作成
   * 色が変わった場合は古いデコレーションを破棄して新規作成
   * @param sectionId セクションID
   * @param color ハイライト色
   */
  static getOrCreateHighlightDecoration(sectionId: string, color: string): vscode.TextEditorDecorationType {
    const existing = this.highlightCache.get(sectionId);

    // 既存のデコレーションがあり、色が同じならそのまま返す
    if (existing && existing.color === color) {
      return existing.decoration;
    }

    // 色が変わった場合は古いデコレーションを破棄
    if (existing) {
      existing.decoration.dispose();
      console.log(`[DecorationCache] Disposing old highlight decoration for section: ${sectionId}, old color: ${existing.color}`);
    }

    // 新しいデコレーションを作成
    const decoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '66',
      borderRadius: '2px',
      // スクロールバー(概要ルーラー)にも一致の位置を出す
      overviewRulerColor: color + 'cc',
      overviewRulerLane: vscode.OverviewRulerLane.Center
    });
    this.highlightCache.set(sectionId, { decoration, color });
    console.log(`[DecorationCache] Created new highlight decoration for section: ${sectionId}, color: ${color}`);

    return decoration;
  }

  /**
   * セクション用の現在フォーカスデコレーションを取得または作成
   * 色が変わった場合は古いデコレーションを破棄して新規作成
   * @param sectionId セクションID
   * @param color ハイライト色
   */
  static getOrCreateCurrentDecoration(sectionId: string, color: string): vscode.TextEditorDecorationType {
    const existing = this.currentCache.get(sectionId);

    // 既存のデコレーションがあり、色が同じならそのまま返す
    if (existing && existing.color === color) {
      return existing.decoration;
    }

    // 色が変わった場合は古いデコレーションを破棄
    if (existing) {
      existing.decoration.dispose();
      console.log(`[DecorationCache] Disposing old current decoration for section: ${sectionId}, old color: ${existing.color}`);
    }

    // 新しいデコレーションを作成
    const decoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: color + '99',
      border: '2px solid orange',
      borderRadius: '2px'
    });
    this.currentCache.set(sectionId, { decoration, color });
    console.log(`[DecorationCache] Created new current decoration for section: ${sectionId}, color: ${color}`);

    return decoration;
  }

  /**
   * 特定のセクションのキャッシュを削除
   * @param sectionId セクションID
   */
  static removeSection(sectionId: string): void {
    const highlightInfo = this.highlightCache.get(sectionId);
    if (highlightInfo) {
      highlightInfo.decoration.dispose();
      this.highlightCache.delete(sectionId);
      console.log(`[DecorationCache] Removed highlight decoration for section: ${sectionId}`);
    }

    const currentInfo = this.currentCache.get(sectionId);
    if (currentInfo) {
      currentInfo.decoration.dispose();
      this.currentCache.delete(sectionId);
      console.log(`[DecorationCache] Removed current decoration for section: ${sectionId}`);
    }
  }

  /**
   * すべてのキャッシュをクリア（拡張機能の無効化時）
   */
  static clearAll(): void {
    console.log('[DecorationCache] Clearing all decoration caches');

    for (const info of this.highlightCache.values()) {
      info.decoration.dispose();
    }
    this.highlightCache.clear();

    for (const info of this.currentCache.values()) {
      info.decoration.dispose();
    }
    this.currentCache.clear();
  }

  /** デコレーションを持っているセクションの ID */
  static getSectionIds(): string[] {
    return [...new Set([...this.highlightCache.keys(), ...this.currentCache.keys()])];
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
