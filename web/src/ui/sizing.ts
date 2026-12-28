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
