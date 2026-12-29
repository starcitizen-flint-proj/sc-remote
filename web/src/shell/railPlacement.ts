export type RailPlacement = "top" | "left";

/** 进入左侧竖栏的宽高比阈值（严格，避免临界抖动）。 */
export const RAIL_ENTER_LEFT_RATIO = 1.25;
/** 从左侧竖栏退回顶部横栏的宽高比阈值。 */
export const RAIL_EXIT_LEFT_RATIO = 1.15;

/**
 * 根据视口宽高与当前方向决定常驻栏位置。
 * - 顶部模式下，宽高比 >= 1.25 才进入左栏；
 * - 左栏模式下，宽高比 < 1.15 才退回顶部；
 * - 介于两者之间保持当前方向（滞回）；
 * - 初始方向（current 为空）按进入阈值判定。
 */
export function resolveRailPlacement(
  width: number,
  height: number,
  current: RailPlacement | null = null,
): RailPlacement {
  if (!(width > 0) || !(height > 0)) return current ?? "top";
  const ratio = width / height;
  if (current === "left") {
    return ratio < RAIL_EXIT_LEFT_RATIO ? "top" : "left";
  }
  return ratio >= RAIL_ENTER_LEFT_RATIO ? "left" : "top";
}
