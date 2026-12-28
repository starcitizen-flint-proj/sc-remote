import type { ThemePalette, ThemeSlots } from "./types";

/** 与 themes/v1/palettes/DEFAULT.json 对齐的本地基线，供未连接/未授权与接口失败时使用。 */
export const DEFAULT_THEME_SLOTS: ThemeSlots = {
  Base: "#b3e5fc",
  Positive: "#4cc38a",
  Moderate: "#f0b429",
  Critical: "#e5544b",
  Accent1: "#4aa8ff",
  Accent2: "#64d8d0",
  Bright: "#e8edf2",
  Selected: "#80d4ff",
  Disabled: "#526675",
  Background: "#080808",
  ContactNeutral: "#c8d2dc",
  ContactParty: "#5ab0ff",
  ContactPositiveRep: "#59cf72",
  ContactNegativeRep: "#ff8a3d",
  ContactAgressive: "#ff4545",
  ContactUnknown: "#919eab",
  MissionObjectives: "#f3dc6e",
};

export const BASELINE_THEME: ThemePalette = {
  id: "DEFAULT",
  slots: DEFAULT_THEME_SLOTS,
  source: "builtin",
};
