import { isPlainObject } from "../contracts";
import { defaultThemeSettings } from "./types";
import type { ThemeSettings } from "./types";

export const THEME_SETTINGS_STORAGE_KEY = "sc-remote.theme-settings.v1";

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadThemeSettings(storage: Storage | null = defaultStorage()): ThemeSettings {
  const defaults = defaultThemeSettings();
  if (storage === null) return defaults;
  let text: string | null;
  try {
    text = storage.getItem(THEME_SETTINGS_STORAGE_KEY);
  } catch {
    return defaults;
  }
  if (!text) return defaults;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return defaults;
  }
  if (!isPlainObject(parsed)) return defaults;
  const mode =
    parsed.mode === "specified" || parsed.mode === "follow_manufacturer"
      ? parsed.mode
      : defaults.mode;
  const specifiedThemeId =
    typeof parsed.specifiedThemeId === "string" && parsed.specifiedThemeId.trim()
      ? parsed.specifiedThemeId.trim()
      : defaults.specifiedThemeId;
  return { mode, specifiedThemeId };
}

export function saveThemeSettings(
  settings: ThemeSettings,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(
      THEME_SETTINGS_STORAGE_KEY,
      JSON.stringify({ mode: settings.mode, specifiedThemeId: settings.specifiedThemeId }),
    );
    return true;
  } catch {
    return false;
  }
}
