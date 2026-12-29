import { defineStore } from "pinia";
import { computed, ref } from "vue";

export type ZoomMode = "manual" | "fit";

export interface CanvasSettings {
  zoom_mode: ZoomMode;
  zoom: number;
}

export const CANVAS_SETTINGS_STORAGE_KEY = "sc-remote.canvas-settings.v1";
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
export const ZOOM_STEP = 0.05;

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  zoom_mode: "manual",
  zoom: 1,
};

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clampRatio(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
}

function clampManualZoom(value: number): number {
  const rounded = Math.round(value / ZOOM_STEP) * ZOOM_STEP;
  return Math.round(clampRatio(rounded) * 100) / 100;
}

export function loadCanvasSettings(
  storage: Storage | null = defaultStorage(),
): CanvasSettings {
  if (storage === null) return { ...DEFAULT_CANVAS_SETTINGS };
  let text: string | null;
  try {
    text = storage.getItem(CANVAS_SETTINGS_STORAGE_KEY);
  } catch {
    return { ...DEFAULT_CANVAS_SETTINGS };
  }
  if (!text) return { ...DEFAULT_CANVAS_SETTINGS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return { ...DEFAULT_CANVAS_SETTINGS };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ...DEFAULT_CANVAS_SETTINGS };
  }
  const record = parsed as Record<string, unknown>;
  const zoom_mode: ZoomMode =
    record.zoom_mode === "fit" ? "fit" : record.zoom_mode === "manual" ? "manual" : "manual";
  const zoom = isFiniteNumber(record.zoom)
    ? clampManualZoom(record.zoom)
    : DEFAULT_CANVAS_SETTINGS.zoom;
  return { zoom_mode, zoom };
}

export function saveCanvasSettings(
  settings: CanvasSettings,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(
      CANVAS_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        zoom_mode: settings.zoom_mode,
        zoom: clampManualZoom(settings.zoom),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export const useCanvasStore = defineStore("canvas", () => {
  const settings = ref<CanvasSettings>(loadCanvasSettings());
  const viewportWidth = ref(0);
  const viewportHeight = ref(0);
  const logicalWidth = ref(0);
  const logicalHeight = ref(0);

  const zoomMode = computed(() => settings.value.zoom_mode);
  const manualZoom = computed(() => settings.value.zoom);

  const fitZoom = computed(() => {
    if (logicalWidth.value <= 0 || logicalHeight.value <= 0) return 1;
    const vw =
      viewportWidth.value > 0
        ? viewportWidth.value
        : typeof window !== "undefined"
          ? window.innerWidth
          : 0;
    const vh =
      viewportHeight.value > 0
        ? viewportHeight.value
        : typeof window !== "undefined"
          ? window.innerHeight
          : 0;
    if (vw <= 0 || vh <= 0) return 1;
    return clampRatio(Math.min(vw / logicalWidth.value, vh / logicalHeight.value));
  });

  const effectiveZoom = computed(() =>
    settings.value.zoom_mode === "fit" ? fitZoom.value : settings.value.zoom,
  );
  const zoomPercent = computed(() => Math.round(effectiveZoom.value * 100));

  function persist(): void {
    saveCanvasSettings(settings.value);
  }

  function setViewport(width: number, height: number): void {
    viewportWidth.value = Math.max(0, width);
    viewportHeight.value = Math.max(0, height);
  }

  function setLogicalSize(width: number, height: number): void {
    logicalWidth.value = Math.max(0, width);
    logicalHeight.value = Math.max(0, height);
  }

  function setManualZoom(value: number): void {
    settings.value = { zoom_mode: "manual", zoom: clampManualZoom(value) };
    persist();
  }

  function stepZoom(delta: number): void {
    setManualZoom(effectiveZoom.value + delta);
  }

  function fitToScreen(): void {
    if (settings.value.zoom_mode === "fit") return;
    settings.value = { ...settings.value, zoom_mode: "fit" };
    persist();
  }

  return {
    settings,
    zoomMode,
    manualZoom,
    fitZoom,
    effectiveZoom,
    zoomPercent,
    viewportWidth,
    viewportHeight,
    logicalWidth,
    logicalHeight,
    setViewport,
    setLogicalSize,
    setManualZoom,
    stepZoom,
    fitToScreen,
  };
});
