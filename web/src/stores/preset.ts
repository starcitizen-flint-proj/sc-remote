import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { contextLabel } from "../contexts";
import { defaultPreset, defaultPresetEntries } from "../presets/defaultPreset";
import { parsePresetJson, serializePreset, validatePreset } from "../presets/schema";
import {
  loadStoredPresetCollection,
  loadStoredPresetSelection,
  saveStoredPresetCollection,
  saveStoredPresetSelection,
  type StoredPresetEntry,
} from "../presets/storage";
import type { Preset } from "../presets/types";

export interface PresetNotice {
  text: string;
  kind: "auto" | "pinned" | "fallback";
}

export interface PresetOption {
  id: string;
  name: string;
  contextId?: string;
}

function makePresetId(): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `preset-${uuid}`;
}

function defaultEntries(): StoredPresetEntry[] {
  return defaultPresetEntries.map((entry) => ({
    id: entry.id,
    preset: structuredClone(entry.preset),
  }));
}

function fallbackDefaultEntry(entries: readonly StoredPresetEntry[]): StoredPresetEntry {
  return (
    entries.find((entry) => !entry.preset.context_id) ??
    entries[0] ?? { id: "default", preset: structuredClone(defaultPreset) }
  );
}

export const usePresetStore = defineStore("preset", () => {
  const loaded = loadStoredPresetCollection();
  const entries = ref<StoredPresetEntry[]>(
    loaded !== null && loaded.length > 0 ? loaded : defaultEntries(),
  );

  const selection = loadStoredPresetSelection();
  const storedActive =
    selection.active_preset_id !== null &&
    entries.value.some((entry) => entry.id === selection.active_preset_id)
      ? selection.active_preset_id
      : null;
  const fallbackEntry = fallbackDefaultEntry(entries.value);
  const activeId = ref(storedActive ?? fallbackEntry.id);
  const pinned = ref(storedActive !== null ? selection.pinned : false);
  const currentContextId = ref<string | null>(null);
  const notice = ref<PresetNotice | null>(null);
  const importError = ref<string | null>(null);

  function activeEntry(): StoredPresetEntry {
    return (
      entries.value.find((entry) => entry.id === activeId.value) ??
      fallbackDefaultEntry(entries.value)
    );
  }

  const preset = computed<Preset>(() => activeEntry().preset);
  const exportJson = computed(() => serializePreset(preset.value));
  const presetOptions = computed<PresetOption[]>(() =>
    entries.value.map((entry) => ({
      id: entry.id,
      name: entry.preset.name,
      ...(entry.preset.context_id !== undefined ? { contextId: entry.preset.context_id } : {}),
    })),
  );

  function persistEntries(): void {
    saveStoredPresetCollection(entries.value);
  }

  function persistSelection(): void {
    saveStoredPresetSelection({ active_preset_id: activeId.value, pinned: pinned.value });
  }

  function conflictWithOther(contextId: string | undefined, exceptId?: string): string | null {
    if (!contextId) return null;
    const other = entries.value.find(
      (entry) =>
        entry.id !== exceptId && entry.preset.context_id === contextId,
    );
    if (!other) return null;
    return `预设 context_id 冲突：${contextId} 已被预设「${other.preset.name}」使用`;
  }

  function selectPreset(id: string): boolean {
    if (!entries.value.some((entry) => entry.id === id)) return false;
    activeId.value = id;
    pinned.value = true;
    notice.value = null;
    importError.value = null;
    persistSelection();
    return true;
  }

  function applyContext(contextId: string | null | undefined): void {
    currentContextId.value = contextId ?? null;
    if (!contextId) return;
    const label = contextLabel(contextId);
    const matching = entries.value.find((entry) => entry.preset.context_id === contextId);
    if (pinned.value) {
      notice.value = {
        text: `上下文已切换为「${label}」，当前预设已钉住，不会自动切换`,
        kind: "pinned",
      };
      return;
    }
    if (matching) {
      if (activeId.value !== matching.id) {
        activeId.value = matching.id;
        persistSelection();
        notice.value = { text: `已自动切换预设：${matching.preset.name}`, kind: "auto" };
      }
      return;
    }
    const fallback =
      entries.value.find((entry) => !entry.preset.context_id) ?? entries.value[0];
    if (fallback && activeId.value !== fallback.id) {
      activeId.value = fallback.id;
      persistSelection();
      notice.value = {
        text: `没有与「${label}」匹配的预设，已回到「${fallback.preset.name}」`,
        kind: "fallback",
      };
    }
  }

  function togglePin(): boolean {
    if (pinned.value) {
      pinned.value = false;
      persistSelection();
      applyContext(currentContextId.value);
    } else {
      pinned.value = true;
      notice.value = null;
      persistSelection();
    }
    return pinned.value;
  }

  function setPreset(next: Preset): boolean {
    const result = validatePreset(next);
    if (!result.ok) {
      importError.value = result.errors.join("; ");
      return false;
    }
    const conflict = conflictWithOther(result.preset.context_id, activeId.value);
    if (conflict !== null) {
      importError.value = conflict;
      return false;
    }
    const entry = activeEntry();
    entry.preset = result.preset;
    importError.value = null;
    persistEntries();
    return true;
  }

  function importJson(text: string): boolean {
    const result = parsePresetJson(text);
    if (!result.ok) {
      importError.value = result.errors.join("; ");
      return false;
    }
    const conflict = conflictWithOther(result.preset.context_id);
    if (conflict !== null) {
      importError.value = conflict;
      return false;
    }
    const id = makePresetId();
    entries.value.push({ id, preset: result.preset });
    activeId.value = id;
    pinned.value = true;
    notice.value = null;
    importError.value = null;
    persistEntries();
    persistSelection();
    return true;
  }

  function deletePreset(id: string): boolean {
    if (entries.value.length <= 1) {
      importError.value = "至少保留一个预设";
      return false;
    }
    const index = entries.value.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    entries.value.splice(index, 1);
    if (activeId.value === id) {
      const next = entries.value[0];
      if (next) {
        activeId.value = next.id;
        pinned.value = true;
      }
    }
    importError.value = null;
    persistEntries();
    persistSelection();
    return true;
  }

  function resetDefault(): void {
    entries.value = defaultEntries();
    activeId.value = fallbackDefaultEntry(entries.value).id;
    pinned.value = true;
    notice.value = null;
    importError.value = null;
    persistEntries();
    persistSelection();
  }

  function clearNotice(): void {
    notice.value = null;
  }

  return {
    entries,
    preset,
    presetOptions,
    activeId,
    pinned,
    currentContextId,
    notice,
    importError,
    exportJson,
    selectPreset,
    applyContext,
    togglePin,
    setPreset,
    importJson,
    deletePreset,
    resetDefault,
    clearNotice,
  };
});
