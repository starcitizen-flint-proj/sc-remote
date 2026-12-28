import type { GlobalThemeOverrides } from "naive-ui";

import type { ThemeSlots } from "./types";

function parseHex(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(red: number, green: number, blue: number): string {
  const channel = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

/** UI_STYLE 的组件背景：Background + (14, 14, 14)。 */
export function componentBackground(background: string): string {
  const [red, green, blue] = parseHex(background);
  return toHex(red + 14, green + 14, blue + 14);
}

/** 以 leftRatio 混合 left 与 right 两个槽位色。 */
export function mixSlotColor(left: string, right: string, leftRatio: number): string {
  const [lr, lg, lb] = parseHex(left);
  const [rr, rg, rb] = parseHex(right);
  return toHex(
    lr * leftRatio + rr * (1 - leftRatio),
    lg * leftRatio + rg * (1 - leftRatio),
    lb * leftRatio + rb * (1 - leftRatio),
  );
}

/** 当前 Naive UI 控件与槽位色的临时适配；Phase 2 组件以 CSS 变量为准。 */
export function buildNaiveThemeOverrides(slots: ThemeSlots): GlobalThemeOverrides {
  return {
    common: {
      primaryColor: slots.Base,
      primaryColorHover: slots.Selected,
      primaryColorPressed: slots.Accent1,
      bodyColor: slots.Background,
      cardColor: componentBackground(slots.Background),
      modalColor: componentBackground(slots.Background),
      borderColor: mixSlotColor(slots.Base, slots.Background, 0.25),
      textColorBase: slots.Bright,
      borderRadius: "6px",
    },
  };
}
