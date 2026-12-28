import { THEME_SLOT_CSS_VARIABLES } from "../themes/resolve";

/** UI_STYLE 3.1.3 可自定义配色集合（tone）。 */
export const UI_TONES = [
  "Bright",
  "Base",
  "Accent1",
  "Accent2",
  "Positive",
  "Moderate",
  "Critical",
  "Disabled",
] as const;

export type UiTone = (typeof UI_TONES)[number];

/** 返回 tone 对应的主题槽位 CSS 变量引用。 */
export function uiToneCssValue(tone: UiTone): string {
  return `var(${THEME_SLOT_CSS_VARIABLES[tone]})`;
}

/** 组件背景：Background + (14, 14, 14)；使用相对颜色语法按当前主题背景计算。 */
export const UI_SURFACE_BACKGROUND =
  "rgb(from var(--sc-background, #080808) calc(r + 14) calc(g + 14) calc(b + 14))";

/** 外边框：25% Base + 75% Background。 */
export const UI_OUTER_BORDER_COLOR =
  "color-mix(in srgb, var(--sc-base, #b3e5fc) 25%, var(--sc-background, #080808) 75%)";
