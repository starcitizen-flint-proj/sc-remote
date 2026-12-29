import { isPlainObject } from "../contracts";
import { parsePresetJson, serializePreset, validatePreset } from "./schema";
import type { Preset } from "./types";

export const PRESET_STORAGE_KEY = "sc-remote.preset.v1";
export const PRESET_COLLECTION_STORAGE_KEY = "sc-remote.presets.v1";
export const PRESET_SELECTION_STORAGE_KEY = "sc-remote.preset-selection.v1";

export interface StoredPresetEntry {
  id: string;
  preset: Preset;
}

export interface PresetSelection {
  active_preset_id: string | null;
  pinned: boolean;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadStoredPreset(storage: Storage | null = defaultStorage()): Preset | null {
  if (storage === null) return null;
  let text: string | null;
  try {
    text = storage.getItem(PRESET_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!text) return null;
  const result = parsePresetJson(text);
  return result.ok ? result.preset : null;
}

export function saveStoredPreset(
  preset: Preset,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  const result = validatePreset(preset);
  if (!result.ok) return false;
  try {
    storage.setItem(PRESET_STORAGE_KEY, serializePreset(result.preset));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredPresetCollection(
  storage: Storage | null = defaultStorage(),
): StoredPresetEntry[] | null {
  if (storage === null) return null;
  let text: string | null;
  try {
    text = storage.getItem(PRESET_COLLECTION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const entries: StoredPresetEntry[] = [];
  const ids = new Set<string>();
  for (const item of parsed) {
    if (!isPlainObject(item) || typeof item.id !== "string" || !item.id) continue;
    if (ids.has(item.id)) continue;
    const result = validatePreset(item.preset);
    if (!result.ok) continue;
    ids.add(item.id);
    entries.push({ id: item.id, preset: result.preset });
  }
  return entries.length > 0 ? entries : null;
}

export function saveStoredPresetCollection(
  entries: readonly StoredPresetEntry[],
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(PRESET_COLLECTION_STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredPresetSelection(
  storage: Storage | null = defaultStorage(),
): PresetSelection {
  const fallback: PresetSelection = { active_preset_id: null, pinned: false };
  if (storage === null) return fallback;
  let text: string | null;
  try {
    text = storage.getItem(PRESET_SELECTION_STORAGE_KEY);
  } catch {
    return fallback;
  }
  if (!text) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return fallback;
  }
  if (!isPlainObject(parsed)) return fallback;
  return {
    active_preset_id:
      typeof parsed.active_preset_id === "string" && parsed.active_preset_id
        ? parsed.active_preset_id
        : null,
    pinned: parsed.pinned === true,
  };
}

export function saveStoredPresetSelection(
  selection: PresetSelection,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(
      PRESET_SELECTION_STORAGE_KEY,
      JSON.stringify({
        active_preset_id: selection.active_preset_id,
        pinned: selection.pinned === true,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearStoredPreset(storage: Storage | null = defaultStorage()): void {
  if (storage === null) return;
  try {
    storage.removeItem(PRESET_STORAGE_KEY);
    storage.removeItem(PRESET_COLLECTION_STORAGE_KEY);
    storage.removeItem(PRESET_SELECTION_STORAGE_KEY);
  } catch {
    // localStorage 不可用时忽略
  }
}
