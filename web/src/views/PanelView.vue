<script setup lang="ts">
import { darkTheme, NConfigProvider } from "naive-ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import PanelEditorDrawer from "../components/PanelEditorDrawer.vue";
import PanelNotices from "../components/PanelNotices.vue";
import PanelRail from "../components/PanelRail.vue";
import PanelSettingsDrawer from "../components/PanelSettingsDrawer.vue";
import PresetRenderer from "../components/PresetRenderer.vue";
import { minInputHeightCells } from "../presets/schema";
import { type RailPlacement, resolveRailPlacement } from "../shell/railPlacement";
import { useCanvasStore } from "../stores/canvas";
import { useRemoteConnection } from "../stores/connection";
import { useContextStore } from "../stores/context";
import { useEditorStore } from "../stores/editor";
import { useNormalizedState } from "../stores/normalizedState";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import { useThemeStore } from "../stores/theme";
import { useUiPackStore } from "../stores/uiPack";
import { buildNaiveThemeOverrides } from "../themes/naive";

const router = useRouter();
const normalized = useNormalizedState();
const session = useSessionStore();
const connection = useRemoteConnection();
const context = useContextStore();
const presetStore = usePresetStore();
const editor = useEditorStore();
const theme = useThemeStore();
const uiPack = useUiPackStore();
const canvas = useCanvasStore();

const railEl = ref<HTMLElement | null>(null);
const viewportEl = ref<HTMLElement | null>(null);
const railPlacement = ref<RailPlacement>(
  typeof window !== "undefined"
    ? resolveRailPlacement(window.innerWidth, window.innerHeight, null)
    : "top",
);
const railSize = ref(56);
const settingsOpen = ref(false);

let railObserver: ResizeObserver | null = null;
let viewportObserver: ResizeObserver | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;

const panelThemeOverrides = computed(() =>
  buildNaiveThemeOverrides(theme.activePalette.slots),
);

const logicalWidth = computed(
  () => presetStore.preset.layout.columns * presetStore.preset.layout.cell_size,
);
const logicalHeight = computed(
  () => presetStore.preset.layout.rows * presetStore.preset.layout.cell_size,
);

const displayedPreset = computed(() => {
  const preview = editor.preview;
  if (preview === null) return presetStore.preset;
  return {
    ...presetStore.preset,
    components: presetStore.preset.components.map((item) =>
      item.id === preview.id ? { ...item, placement: preview.placement } : item,
    ),
  };
});

function onCanvasPointerDown(event: PointerEvent): void {
  if (!editor.editing) return;
  if (event.button !== undefined && event.button !== 0) return;
  const target = event.target as HTMLElement | null;
  const handle = target?.closest("[data-edit-handle]") as HTMLElement | null;
  if (!handle) {
    editor.select(null);
    return;
  }
  const id = handle.dataset.componentId;
  const kind = handle.dataset.editHandle;
  if (!id || (kind !== "move" && kind !== "resize")) return;
  const instance = presetStore.preset.components.find((item) => item.id === id);
  if (!instance) return;
  editor.select(id);
  event.preventDefault();
  event.stopPropagation();

  const startX = event.clientX;
  const startY = event.clientY;
  const startPlacement = { ...instance.placement };
  const zoom = canvas.effectiveZoom || 1;
  const cell = presetStore.preset.layout.cell_size || 1;
  const { columns, rows } = presetStore.preset.layout;
  let moved = false;

  const onMove = (moveEvent: PointerEvent): void => {
    const dx = (moveEvent.clientX - startX) / (zoom * cell);
    const dy = (moveEvent.clientY - startY) / (zoom * cell);
    if (dx !== 0 || dy !== 0) moved = true;
    if (kind === "move") {
      const x = Math.min(
        columns - startPlacement.w,
        Math.max(0, Math.round(startPlacement.x + dx)),
      );
      const y = Math.min(
        rows - startPlacement.h,
        Math.max(0, Math.round(startPlacement.y + dy)),
      );
      editor.setPreview(id, { ...startPlacement, x, y });
    } else {
      const w = Math.min(
        columns - startPlacement.x,
        Math.max(1, Math.round(startPlacement.w + dx)),
      );
      const minH = minInputHeightCells(instance.component, cell);
      const h = Math.min(
        rows - startPlacement.y,
        Math.max(minH, Math.round(startPlacement.h + dy)),
      );
      editor.setPreview(id, { ...startPlacement, w, h });
    }
  };

  const cleanup = (): void => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };
  const onUp = (): void => {
    cleanup();
    const preview = editor.preview;
    editor.clearPreview();
    if (preview === null || preview.id !== id || !moved) return;
    const next = preview.placement;
    if (
      next.x === startPlacement.x &&
      next.y === startPlacement.y &&
      next.w === startPlacement.w &&
      next.h === startPlacement.h
    ) {
      return;
    }
    editor.setComponentPlacement(id, next);
  };
  const onCancel = (): void => {
    cleanup();
    editor.clearPreview();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}

function onKeydown(event: KeyboardEvent): void {
  if (!editor.editing) return;
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
  const target = event.target as HTMLElement | null;
  const tag = target?.tagName?.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
    return;
  }
  event.preventDefault();
  if (event.shiftKey) editor.redo();
  else editor.undo();
}

const stageStyle = computed(() => ({
  width: `${logicalWidth.value * canvas.effectiveZoom}px`,
  height: `${logicalHeight.value * canvas.effectiveZoom}px`,
}));
const contentStyle = computed(() => ({
  width: `${logicalWidth.value}px`,
  height: `${logicalHeight.value}px`,
  transform: `scale(${canvas.effectiveZoom})`,
}));

function measureRail(): void {
  const rect = railEl.value?.getBoundingClientRect();
  const left = railPlacement.value === "left";
  const measured = left ? (rect?.width ?? 0) : (rect?.height ?? 0);
  const fallback = left ? 88 : 56;
  railSize.value = measured > 0 ? Math.round(measured) : fallback;
}

function measureViewport(): void {
  const el = viewportEl.value;
  let width = el?.clientWidth ?? 0;
  let height = el?.clientHeight ?? 0;
  if (width <= 0) {
    width =
      typeof window !== "undefined"
        ? Math.max(
            0,
            railPlacement.value === "left" ? window.innerWidth - railSize.value : window.innerWidth,
          )
        : 0;
  }
  if (height <= 0) {
    height =
      typeof window !== "undefined"
        ? Math.max(
            0,
            railPlacement.value === "top" ? window.innerHeight - railSize.value : window.innerHeight,
          )
        : 0;
  }
  canvas.setViewport(width, height);
}

function measureAll(): void {
  measureRail();
  measureViewport();
}

function updateRailPlacement(): void {
  if (typeof window === "undefined") return;
  railPlacement.value = resolveRailPlacement(
    window.innerWidth,
    window.innerHeight,
    railPlacement.value,
  );
}

function handleResize(): void {
  updateRailPlacement();
  void nextTick(() => measureAll());
}

watch(
  railPlacement,
  () => {
    void nextTick(() => measureAll());
  },
  { flush: "post" },
);

watch(
  () => context.currentId,
  (id) => presetStore.applyContext(id),
  { immediate: true },
);

watch(
  () => [logicalWidth.value, logicalHeight.value] as const,
  ([width, height]) => canvas.setLogicalSize(width, height),
  { immediate: true },
);

watch(
  () => presetStore.notice,
  (notice) => {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    if (notice === null) return;
    noticeTimer = setTimeout(() => {
      noticeTimer = null;
      presetStore.clearNotice();
    }, 3500);
  },
);

onMounted(async () => {
  if (!session.authenticated) {
    await session.refreshSession();
  }
  if (!session.authenticated) {
    await router.replace({ name: "pair" });
    return;
  }
  connection.connect();
  void theme.loadCatalog();
  void uiPack.activateForPage();
  updateRailPlacement();
  await nextTick();
  measureAll();
  if (typeof ResizeObserver !== "undefined") {
    if (railEl.value) {
      railObserver = new ResizeObserver(() => measureAll());
      railObserver.observe(railEl.value);
    }
    if (viewportEl.value) {
      viewportObserver = new ResizeObserver(() => measureViewport());
      viewportObserver.observe(viewportEl.value);
    }
  }
  window.addEventListener("resize", handleResize);
  window.addEventListener("keydown", onKeydown);
});

watch(
  () => uiPack.ready,
  (ready) => {
    if (ready) void nextTick(() => measureAll());
  },
);

watch(
  () => connection.sessionInvalid,
  (invalid) => {
    if (invalid) void router.replace({ name: "pair" });
  },
);

onBeforeUnmount(() => {
  connection.disconnect();
  uiPack.release();
  railObserver?.disconnect();
  viewportObserver?.disconnect();
  window.removeEventListener("resize", handleResize);
  window.removeEventListener("keydown", onKeydown);
  if (noticeTimer !== null) clearTimeout(noticeTimer);
});
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="panelThemeOverrides">
    <main
      class="app-shell panel-shell"
      :class="`panel-shell--rail-${railPlacement}`"
      :style="[theme.cssVariables, { '--panel-rail-size': `${railSize}px` }]"
      :data-theme="theme.activePalette.id"
      :data-rail-placement="railPlacement"
    >
      <div ref="railEl" class="panel-shell__rail">
        <PanelRail :placement="railPlacement" @open-settings="settingsOpen = true" />
      </div>

      <div class="panel-shell__body">
        <div ref="viewportEl" class="panel-shell__canvas" data-testid="canvas-viewport">
          <div v-if="uiPack.ready" class="panel-shell__stage" :style="stageStyle">
            <div
              class="panel-shell__content"
              :style="contentStyle"
              @pointerdown="onCanvasPointerDown"
            >
              <PresetRenderer
                :preset="displayedPreset"
                :preset-key="presetStore.activeId"
                :state="normalized.state"
                :editing="editor.editing"
                :selected-id="editor.selectedId"
              />
            </div>
          </div>
          <div
            v-else
            class="panel-shell__pack-loading"
            data-testid="ui-pack-loading"
            role="status"
          >
            组件外观包加载中…
          </div>
        </div>
        <PanelEditorDrawer v-if="editor.editing" />
        <div v-if="presetStore.notice" class="panel-shell__notice" role="status">
          {{ presetStore.notice.text }}
        </div>
        <div
          v-if="uiPack.fallbackNotice"
          class="panel-shell__notice panel-shell__notice--pack"
          role="status"
          data-testid="ui-pack-fallback-notice"
        >
          {{ uiPack.fallbackNotice }}
          <button
            type="button"
            class="panel-shell__notice-close"
            aria-label="关闭外观包提示"
            data-testid="ui-pack-notice-dismiss"
            @click="uiPack.dismissFallbackNotice()"
          >
            关闭
          </button>
        </div>
        <PanelSettingsDrawer :open="settingsOpen" @close="settingsOpen = false" />
        <PanelNotices />
      </div>
    </main>
  </NConfigProvider>
</template>

<style scoped>
.app-shell.panel-shell {
  width: 100%;
  max-width: none;
  height: 100vh;
  min-height: 100vh;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.app-shell.panel-shell[data-rail-placement="left"] {
  flex-direction: row;
}

.panel-shell__rail {
  flex: none;
  min-width: 0;
  min-height: 0;
  z-index: 20;
}

.panel-shell__body {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
}

.panel-shell__canvas {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: auto;
  background: var(--sc-background);
}

.panel-shell__stage {
  position: relative;
  flex: none;
  margin: auto;
}

.panel-shell__content {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}

.panel-shell__pack-loading {
  margin: auto;
  color: var(--sc-muted);
  font-size: 0.9rem;
}

.panel-shell__notice--pack {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-shell__notice-close {
  padding: 2px 8px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  cursor: pointer;
}

.panel-shell__notice {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: 35;
  max-width: min(520px, calc(100% - 24px));
  padding: 8px 12px;
  border: 1px solid var(--sc-border);
  background: var(--sc-surface);
  color: var(--sc-text);
  font-size: 0.82rem;
  pointer-events: none;
  transform: translateX(-50%);
}
</style>
