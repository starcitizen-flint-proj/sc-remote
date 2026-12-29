export const RAIL_SETTINGS_STORAGE_KEY = "sc-remote.rail-settings.v1";

export interface RailSettings {
  expanded: boolean;
}

export const DEFAULT_RAIL_SETTINGS: RailSettings = {
  expanded: false,
};

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadRailSettings(storage: Storage | null = defaultStorage()): RailSettings {
  if (storage === null) return { ...DEFAULT_RAIL_SETTINGS };
  let text: string | null;
  try {
    text = storage.getItem(RAIL_SETTINGS_STORAGE_KEY);
  } catch {
    return { ...DEFAULT_RAIL_SETTINGS };
  }
  if (!text) return { ...DEFAULT_RAIL_SETTINGS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return { ...DEFAULT_RAIL_SETTINGS };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ...DEFAULT_RAIL_SETTINGS };
  }
  const expanded = (parsed as Record<string, unknown>).expanded;
  return { expanded: typeof expanded === "boolean" ? expanded : DEFAULT_RAIL_SETTINGS.expanded };
}

export function saveRailSettings(
  settings: RailSettings,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(RAIL_SETTINGS_STORAGE_KEY, JSON.stringify({ expanded: settings.expanded }));
    return true;
  } catch {
    return false;
  }
}
