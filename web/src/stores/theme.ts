import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { fetchThemeCatalog } from "../api/themes";
import { ApiError } from "../api/pairing";
import {
  extractManufacturer,
  resolveActiveTheme,
  resolveManufacturerTheme,
  resolveSpecifiedTheme,
  themeCssVariables,
} from "../themes/resolve";
import {
  loadThemeSettings,
  saveThemeSettings,
} from "../themes/storage";
import type {
  ThemeCatalog,
  ThemeMode,
  ThemePalette,
  ThemeSettings,
} from "../themes/types";
import { useNormalizedState } from "./normalizedState";

export const useThemeStore = defineStore("theme", () => {
  const normalized = useNormalizedState();
  const catalog = ref<ThemeCatalog | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const settings = ref<ThemeSettings>(loadThemeSettings());
  let inflight: Promise<boolean> | null = null;

  const manufacturer = computed(() => extractManufacturer(normalized.state));
  const activePalette = computed<ThemePalette>(() =>
    resolveActiveTheme(catalog.value, settings.value, manufacturer.value),
  );
  const cssVariables = computed(() => themeCssVariables(activePalette.value));
  const availableThemes = computed<ThemePalette[]>(() => catalog.value?.themes ?? []);
  const specifiedPalette = computed<ThemePalette>(() =>
    resolveSpecifiedTheme(catalog.value, settings.value.specifiedThemeId),
  );
  const manufacturerPalette = computed<ThemePalette | null>(() =>
    resolveManufacturerTheme(catalog.value, manufacturer.value),
  );

  function persist(): void {
    saveThemeSettings(settings.value);
  }

  function setMode(mode: ThemeMode): void {
    if (settings.value.mode === mode) return;
    settings.value = { ...settings.value, mode };
    persist();
  }

  function setSpecifiedTheme(themeId: string): void {
    const next = themeId.trim();
    if (!next || settings.value.specifiedThemeId === next) return;
    settings.value = { ...settings.value, specifiedThemeId: next };
    persist();
  }

  async function loadCatalog(): Promise<boolean> {
    if (inflight !== null) return inflight;
    loading.value = true;
    inflight = (async () => {
      try {
        const next = await fetchThemeCatalog();
        catalog.value = next;
        error.value = null;
        return true;
      } catch (cause) {
        catalog.value = null;
        if (cause instanceof ApiError) {
          error.value = cause.message;
        } else {
          error.value = "主题目录加载失败";
        }
        return false;
      } finally {
        loading.value = false;
        inflight = null;
      }
    })();
    return inflight;
  }

  return {
    catalog,
    loading,
    error,
    settings,
    manufacturer,
    activePalette,
    cssVariables,
    availableThemes,
    specifiedPalette,
    manufacturerPalette,
    loadCatalog,
    setMode,
    setSpecifiedTheme,
  };
});
