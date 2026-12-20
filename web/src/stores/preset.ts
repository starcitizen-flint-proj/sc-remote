import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { defaultPreset } from "../presets/defaultPreset";
import { parsePresetJson, serializePreset, validatePreset } from "../presets/schema";
import { loadStoredPreset, saveStoredPreset } from "../presets/storage";
import type { Preset } from "../presets/types";

export const usePresetStore = defineStore("preset", () => {
  const preset = ref<Preset>(loadStoredPreset() ?? structuredClone(defaultPreset));
  const importError = ref<string | null>(null);

  const exportJson = computed(() => serializePreset(preset.value));

  function setPreset(next: Preset): void {
    const result = validatePreset(next);
    if (!result.ok) {
      importError.value = result.errors.join("; ");
      return;
    }
    preset.value = result.preset;
    importError.value = null;
    saveStoredPreset(result.preset);
  }

  function importJson(text: string): boolean {
    const result = parsePresetJson(text);
    if (!result.ok) {
      importError.value = result.errors.join("; ");
      return false;
    }
    preset.value = result.preset;
    importError.value = null;
    saveStoredPreset(result.preset);
    return true;
  }

  function resetDefault(): void {
    preset.value = structuredClone(defaultPreset);
    importError.value = null;
    saveStoredPreset(preset.value);
  }

  return { preset, importError, exportJson, setPreset, importJson, resetDefault };
});
