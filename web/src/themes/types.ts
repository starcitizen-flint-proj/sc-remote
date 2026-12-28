export const THEME_SLOT_NAMES = [
  "Base",
  "Positive",
  "Moderate",
  "Critical",
  "Accent1",
  "Accent2",
  "Bright",
  "Selected",
  "Disabled",
  "Background",
  "ContactNeutral",
  "ContactParty",
  "ContactPositiveRep",
  "ContactNegativeRep",
  "ContactAgressive",
  "ContactUnknown",
  "MissionObjectives",
] as const;

export type ThemeSlotName = (typeof THEME_SLOT_NAMES)[number];

export type ThemeSlots = Record<ThemeSlotName, string>;

export type ThemeSource = "builtin" | "user";

export interface ThemeManufacturer {
  code: string;
  name_zh: string;
  name_en: string;
}

export interface ThemePalette {
  id: string;
  slots: ThemeSlots;
  source: ThemeSource;
  manufacturer?: ThemeManufacturer;
}

export interface ThemeCatalog {
  default: string;
  themes: ThemePalette[];
  manufacturer_themes: Record<string, string>;
}

export type ThemeMode = "follow_manufacturer" | "specified";

export interface ThemeSettings {
  mode: ThemeMode;
  specifiedThemeId: string;
}

export const DEFAULT_THEME_MODE: ThemeMode = "follow_manufacturer";

export const DEFAULT_THEME_ID = "DEFAULT";

export function defaultThemeSettings(): ThemeSettings {
  return {
    mode: DEFAULT_THEME_MODE,
    specifiedThemeId: DEFAULT_THEME_ID,
  };
}
