import { parsePresetJson, serializePreset, validatePreset } from "./schema";
import type { Preset } from "./types";

export const PRESET_STORAGE_KEY = "sc-remote.preset.v1";

export function loadStoredPreset(storage: Storage = localStorage): Preset | null {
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

export function saveStoredPreset(preset: Preset, storage: Storage = localStorage): boolean {
  const result = validatePreset(preset);
  if (!result.ok) return false;
  try {
    storage.setItem(PRESET_STORAGE_KEY, serializePreset(result.preset));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredPreset(storage: Storage = localStorage): void {
  try {
    storage.removeItem(PRESET_STORAGE_KEY);
  } catch {
    // localStorage 不可用时忽略
  }
}
