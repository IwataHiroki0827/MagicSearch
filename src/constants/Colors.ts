/**
 * MagicSearch color constants
 * カラーパレットの右上エリアから選出された鮮やかで明るい色のコレクション
 */

export const BRIGHT_COLORS = [
  '#ff0080', // 鮮やかなマゼンタ
  '#ff0040', // 鮮やかなピンク
  '#ff8000', // 鮮やかなオレンジ
  '#ffff00', // 鮮やかな黄色
  '#80ff00', // 鮮やかなライムグリーン
  '#00ff00', // 鮮やかな緑
  '#00ff80', // 鮮やかなスプリンググリーン
  '#00ffff', // 鮮やかなシアン
  '#0080ff', // 鮮やかなスカイブルー
  '#0000ff', // 鮮やかな青
  '#8000ff', // 鮮やかな紫
  '#ff00ff', // 鮮やかなマジェンタ
  '#ff4000', // 鮮やかな赤オレンジ
  '#ff0000', // 鮮やかな赤
  '#c0ff00', // 鮮やかな黄緑
] as const;

export const DEFAULT_HIGHLIGHT_COLOR = '#ffff00';

/**
 * カラーパレットからランダムな鮮やかな色を取得
 */
export function getRandomBrightColor(): string {
  return BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)];
}
