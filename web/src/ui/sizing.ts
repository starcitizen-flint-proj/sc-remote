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
