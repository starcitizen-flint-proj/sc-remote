/** 按组件实际高度判档的四档显示组件档位（UI_STYLE 3.4.2）。 */
export type DisplayTier = "small" | "standard" | "large" | "xlarge";

/** 允许 display 档的组件档位（UI_STYLE 3.9.3 / 3.11）。 */
export type ExtendedTier = DisplayTier | "display";

export function resolveDisplayTier(heightPx: number): DisplayTier {
  if (heightPx < 44) return "small";
  if (heightPx < 60) return "standard";
  if (heightPx < 80) return "large";
  return "xlarge";
}

export function resolveTitleTier(heightPx: number): ExtendedTier {
  if (heightPx < 44) return "small";
  if (heightPx < 60) return "standard";
  if (heightPx < 80) return "large";
  if (heightPx < 120) return "xlarge";
  return "display";
}

export interface TitleTierTokens {
  fontSize: number;
  paddingX: number;
  lineGap: number;
}

/** UI_STYLE 3.9.3 title 尺寸档位。 */
export const TITLE_TIERS: Readonly<Record<ExtendedTier, TitleTierTokens>> = {
  small: { fontSize: 16, paddingX: 8, lineGap: 8 },
  standard: { fontSize: 20, paddingX: 10, lineGap: 10 },
  large: { fontSize: 24, paddingX: 12, lineGap: 12 },
  xlarge: { fontSize: 28, paddingX: 14, lineGap: 14 },
  display: { fontSize: 32, paddingX: 16, lineGap: 16 },
};

export interface TextTierTokens {
  fontSize: number;
  padY: number;
  padX: number;
}

/** UI_STYLE 3.10.2 text 尺寸档位。 */
export const TEXT_TIERS: Readonly<Record<DisplayTier, TextTierTokens>> = {
  small: { fontSize: 14, padY: 3, padX: 8 },
  standard: { fontSize: 16, padY: 2, padX: 10 },
  large: { fontSize: 20, padY: 4, padX: 12 },
  xlarge: { fontSize: 24, padY: 6, padX: 14 },
};

/** 按钮 / icon / 输入组件七档尺寸（UI_STYLE 3.2.1 / 3.11）。 */
export type ButtonTier = "micro" | "compact" | "small" | "standard" | "large" | "xlarge" | "display";

export function resolveButtonTier(heightPx: number): ButtonTier {
  if (heightPx < 24) return "micro";
  if (heightPx < 32) return "compact";
  if (heightPx < 44) return "small";
  if (heightPx < 60) return "standard";
  if (heightPx < 80) return "large";
  if (heightPx < 120) return "xlarge";
  return "display";
}

/** 七档对应的主字号 / 图标边长。 */
export const BUTTON_TIER_MAIN_FONT: Readonly<Record<ButtonTier, number>> = {
  micro: 12,
  compact: 14,
  small: 16,
  standard: 20,
  large: 24,
  xlarge: 28,
  display: 32,
};

export interface LampTierTokens {
  fontSize: number;
  padRight: number;
}

/** UI_STYLE 3.8.2 lamp 尺寸档位（四档沿用显示组件阈值）。 */
export const LAMP_TIERS: Readonly<Record<DisplayTier, LampTierTokens>> = {
  small: { fontSize: 16, padRight: 8 },
  standard: { fontSize: 18, padRight: 12 },
  large: { fontSize: 22, padRight: 14 },
  xlarge: { fontSize: 26, padRight: 16 },
};

/** UI_STYLE 3.5.3 progress_bar / progress_segmented 条体高度。 */
export const PROGRESS_BAR_HEIGHT: Readonly<Record<DisplayTier, number>> = {
  small: 6,
  standard: 8,
  large: 10,
  xlarge: 12,
};

export const PROGRESS_SEGMENTED_HEIGHT: Readonly<Record<DisplayTier, number>> = {
  small: 8,
  standard: 10,
  large: 12,
  xlarge: 14,
};

/** UI_STYLE 3.6.1 环形进度条边框粗细。 */
export const CIRCLE_STROKE: Readonly<Record<DisplayTier, number>> = {
  small: 6,
  standard: 8,
  large: 10,
  xlarge: 12,
};

export interface ButtonTierTokens {
  mainFont: number;
  subFont: number;
  bottomBorder: number;
  padX: number;
}

/** UI_STYLE 3.2.1 横向尺寸档位与纵向档位的副字号 / 粗边 / 水平内边距。 */
export const BUTTON_TIERS: Readonly<Record<ButtonTier, ButtonTierTokens>> = {
  micro: { mainFont: 12, subFont: 10, bottomBorder: 2, padX: 6 },
  compact: { mainFont: 14, subFont: 11, bottomBorder: 2, padX: 8 },
  small: { mainFont: 16, subFont: 12, bottomBorder: 3, padX: 10 },
  standard: { mainFont: 20, subFont: 14, bottomBorder: 4, padX: 12 },
  large: { mainFont: 24, subFont: 16, bottomBorder: 4, padX: 16 },
  xlarge: { mainFont: 28, subFont: 18, bottomBorder: 4, padX: 20 },
  display: { mainFont: 32, subFont: 20, bottomBorder: 4, padX: 24 },
};

/** 纵向每侧水平内边距 = round(档位主字号 × 0.25)。 */
export function resolveVerticalButtonTier(widthPx: number): ButtonTier {
  if (widthPx < 48) return "micro";
  if (widthPx < 56) return "compact";
  if (widthPx < 64) return "small";
  if (widthPx < 72) return "standard";
  if (widthPx < 88) return "large";
  if (widthPx < 96) return "xlarge";
  return "display";
}

export function verticalButtonPadX(tier: ButtonTier): number {
  return Math.round(BUTTON_TIERS[tier].mainFont * 0.25);
}

export interface ValueTierTokens {
  mainFont: number;
  valueFont: number;
  labelFont: number;
  unitFont: number;
  padY: number;
  padX: number;
  lampWidth: number;
}

/** UI_STYLE 3.4.2 value 尺寸档位（进度条 / lamp / trace 沿用部分字号）。 */
export const VALUE_TIERS: Readonly<Record<DisplayTier, ValueTierTokens>> = {
  small: { mainFont: 16, valueFont: 22, labelFont: 14, unitFont: 14, padY: 3, padX: 8, lampWidth: 6 },
  standard: { mainFont: 20, valueFont: 26, labelFont: 14, unitFont: 18, padY: 2, padX: 10, lampWidth: 8 },
  large: { mainFont: 24, valueFont: 32, labelFont: 18, unitFont: 22, padY: 4, padX: 12, lampWidth: 8 },
  xlarge: { mainFont: 28, valueFont: 36, labelFont: 22, unitFont: 26, padY: 6, padX: 14, lampWidth: 8 },
};
