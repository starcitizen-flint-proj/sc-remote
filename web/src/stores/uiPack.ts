import { defineStore } from "pinia";
import { computed, ref, shallowRef, type Component } from "vue";

import { fetchUiPackCatalog } from "../api/uiPacks";
import { ApiError } from "../api/pairing";
import {
  BUILTIN_SELECTION,
  PackLoadError,
  type LoadedPack,
  type PackSelection,
  type ResolvedPackManifest,
  type UiPackCatalog,
} from "../packs/api/pack";
import type { ComponentKey } from "../packs/api/types";
import { setActiveExternalViews } from "../packs/core/activeViews";
import { loadPack } from "../packs/loader/loadPack";
import { installPackRuntime } from "../packs/loader/runtime";
import {
  forcedBuiltinFromSearch,
  loadPackSelection,
  savePackSelection,
  selectionKey,
} from "../packs/loader/storage";

const PACK_LOAD_TIMEOUT_MS = 5000;

export const useUiPackStore = defineStore("ui-pack", () => {
  const savedSelection = ref<PackSelection>(loadPackSelection());
  const activeSelection = ref<PackSelection>(BUILTIN_SELECTION);
  const loadedPack = shallowRef<LoadedPack | null>(null);
  const activeManifest = ref<ResolvedPackManifest | null>(null);
  const catalog = ref<UiPackCatalog | null>(null);
  const catalogLoading = ref(false);
  const catalogError = ref<string | null>(null);
  const loading = ref(false);
  const ready = ref(false);
  const failed = ref(false);
  const loadErrorCode = ref<string | null>(null);
  const fallbackNotice = ref<string | null>(null);
  const storageError = ref<string | null>(null);
  const forcedBuiltin = ref(false);
  let catalogInflight: Promise<boolean> | null = null;
  let activationInflight: Promise<void> | null = null;

  const reloadRequired = computed(
    () =>
      savedSelection.value.source !== activeSelection.value.source ||
      savedSelection.value.id !== activeSelection.value.id,
  );
  const activeLabel = computed(() =>
    activeManifest.value === null
      ? "内置默认（builtin:default）"
      : `${activeManifest.value.name}（external:${activeManifest.value.id} · ${activeManifest.value.version}）`,
  );
  const savedExternalAvailable = computed(() => {
    if (savedSelection.value.source !== "external") return true;
    if (catalog.value === null) return true;
    return catalog.value.packs.some((pack) => pack.id === savedSelection.value.id);
  });

  function activationForcedByQuery(): boolean {
    if (typeof window === "undefined") return false;
    return forcedBuiltinFromSearch(window.location.search);
  }

  function resetActiveToBuiltin(): void {
    loadedPack.value?.dispose();
    loadedPack.value = null;
    activeManifest.value = null;
    setActiveExternalViews(null);
    activeSelection.value = BUILTIN_SELECTION;
  }

  async function loadCatalog(force = false): Promise<boolean> {
    if (!force && catalog.value !== null) return true;
    if (catalogInflight !== null) return catalogInflight;
    catalogLoading.value = true;
    catalogInflight = (async () => {
      try {
        const next = await fetchUiPackCatalog();
        catalog.value = next;
        catalogError.value = null;
        return true;
      } catch (cause) {
        catalogError.value =
          cause instanceof ApiError ? cause.message : "组件外观包目录加载失败";
        return false;
      } finally {
        catalogLoading.value = false;
        catalogInflight = null;
      }
    })();
    return catalogInflight;
  }

  async function activateForPage(): Promise<void> {
    if (activationInflight !== null) return activationInflight;
    activationInflight = (async () => {
      installPackRuntime();
      ready.value = false;
      failed.value = false;
      loadErrorCode.value = null;
      fallbackNotice.value = null;
      forcedBuiltin.value = activationForcedByQuery();
      const stored = loadPackSelection();
      savedSelection.value = stored;
      if (forcedBuiltin.value) {
        resetActiveToBuiltin();
        ready.value = true;
        return;
      }
      const selection = stored;
      if (selection.source === "builtin") {
        resetActiveToBuiltin();
        ready.value = true;
        return;
      }
      loading.value = true;
      resetActiveToBuiltin();
      let loaded: LoadedPack | null = null;
      try {
        if (catalog.value === null) await loadCatalog();
        const entry = catalog.value?.packs.find((pack) => pack.id === selection.id);
        if (entry === undefined) {
          failed.value = true;
          loadErrorCode.value =
            catalog.value === null ? "catalog_unavailable" : "pack_not_found";
          fallbackNotice.value =
            catalog.value === null
              ? "组件外观包目录不可用，已使用内置外观"
              : "所选组件外观包不可用，已使用内置外观";
          return;
        }
        loaded = await loadPack(entry.id, entry.revision, {
          timeoutMs: PACK_LOAD_TIMEOUT_MS,
        });
        const views: Partial<Record<ComponentKey, Component>> = {};
        for (const key of loaded.manifest.components) {
          const component = loaded.components[key];
          if (component !== undefined) views[key as ComponentKey] = component;
        }
        setActiveExternalViews(views, {
          id: loaded.manifest.id,
          version: loaded.manifest.version,
          settings: loaded.manifest.settings,
          assets: loaded.manifest.assets,
        });
        loadedPack.value = loaded;
        activeManifest.value = loaded.manifest;
        activeSelection.value = { source: "external", id: entry.id };
      } catch (cause) {
        loaded?.dispose();
        resetActiveToBuiltin();
        failed.value = true;
        loadErrorCode.value =
          cause instanceof PackLoadError
            ? `${cause.stage}:${cause.code}`
            : "unexpected_load_error";
        fallbackNotice.value = "组件外观包加载失败，已使用内置外观";
      } finally {
        loading.value = false;
        ready.value = true;
      }
    })();
    try {
      await activationInflight;
    } finally {
      activationInflight = null;
    }
  }

  function selectPack(selection: PackSelection): boolean {
    if (!savePackSelection(selection)) {
      storageError.value = "无法保存组件外观包选择，已保持当前选择";
      return false;
    }
    storageError.value = null;
    savedSelection.value = { source: selection.source, id: selection.id };
    return true;
  }

  function restoreBuiltinSelection(): boolean {
    return selectPack(BUILTIN_SELECTION);
  }

  function selectByKey(key: string): boolean {
    if (key === selectionKey(BUILTIN_SELECTION)) return selectPack(BUILTIN_SELECTION);
    if (key.startsWith("external:")) {
      const id = key.slice("external:".length);
      if (id.length > 0) return selectPack({ source: "external", id });
    }
    return false;
  }

  function dismissFallbackNotice(): void {
    fallbackNotice.value = null;
  }

  function release(): void {
    resetActiveToBuiltin();
    ready.value = false;
    loading.value = false;
    failed.value = false;
    activeManifest.value = null;
  }

  return {
    savedSelection,
    activeSelection,
    loadedPack,
    activeManifest,
    catalog,
    catalogLoading,
    catalogError,
    loading,
    ready,
    failed,
    loadErrorCode,
    fallbackNotice,
    storageError,
    forcedBuiltin,
    reloadRequired,
    activeLabel,
    savedExternalAvailable,
    loadCatalog,
    activateForPage,
    selectPack,
    restoreBuiltinSelection,
    selectByKey,
    dismissFallbackNotice,
    release,
  };
});
