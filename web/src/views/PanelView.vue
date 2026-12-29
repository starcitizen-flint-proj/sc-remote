<script setup lang="ts">
import { darkTheme, NConfigProvider } from "naive-ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import PanelEditorDrawer from "../components/PanelEditorDrawer.vue";
import PanelNotices from "../components/PanelNotices.vue";
import PanelSettingsDrawer from "../components/PanelSettingsDrawer.vue";
import PanelTopbar from "../components/PanelTopbar.vue";
import PresetRenderer from "../components/PresetRenderer.vue";
import { useCanvasStore } from "../stores/canvas";
import { useRemoteConnection } from "../stores/connection";
import { useContextStore } from "../stores/context";
import { useEditorStore } from "../stores/editor";
import { useNormalizedState } from "../stores/normalizedState";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import { useThemeStore } from "../stores/theme";
import { buildNaiveThemeOverrides } from "../themes/naive";

const router = useRouter();
const normalized = useNormalizedState();
const session = useSessionStore();
const connection = useRemoteConnection();
const context = useContextStore();
const presetStore = usePresetStore();
const editor = useEditorStore();
const theme = useThemeStore();
const canvas = useCanvasStore();

const topbarEl = ref<HTMLElement | null>(null);
const viewportEl = ref<HTMLElement | null>(null);
const topbarHeight = ref(56);
const settingsOpen = ref(false);

let topbarObserver: ResizeObserver | null = null;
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
      const h = Math.min(
        rows - startPlacement.y,
        Math.max(1, Math.round(startPlacement.h + dy)),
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

function measureTopbar(): void {
  const rect = topbarEl.value?.getBoundingClientRect();
  const height = rect && rect.height > 0 ? Math.round(rect.height) : 56;
  topbarHeight.value = height;
}

function measureViewport(): void {
  const el = viewportEl.value;
  let width = el?.clientWidth ?? 0;
  let height = el?.clientHeight ?? 0;
  if (width <= 0) width = typeof window !== "undefined" ? window.innerWidth : 0;
  if (height <= 0) {
    height =
      typeof window !== "undefined"
        ? Math.max(0, window.innerHeight - topbarHeight.value)
        : 0;
  }
  canvas.setViewport(width, height);
}

function measureAll(): void {
  measureTopbar();
  measureViewport();
}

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
  await nextTick();
  measureAll();
  if (typeof ResizeObserver !== "undefined") {
    if (topbarEl.value) {
      topbarObserver = new ResizeObserver(() => measureAll());
      topbarObserver.observe(topbarEl.value);
    }
    if (viewportEl.value) {
      viewportObserver = new ResizeObserver(() => measureViewport());
      viewportObserver.observe(viewportEl.value);
    }
  }
  window.addEventListener("resize", measureAll);
  window.addEventListener("keydown", onKeydown);
});

watch(
  () => connection.sessionInvalid,
  (invalid) => {
    if (invalid) void router.replace({ name: "pair" });
  },
);

onBeforeUnmount(() => {
  connection.disconnect();
  topbarObserver?.disconnect();
  viewportObserver?.disconnect();
  window.removeEventListener("resize", measureAll);
  window.removeEventListener("keydown", onKeydown);
  if (noticeTimer !== null) clearTimeout(noticeTimer);
});
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="panelThemeOverrides">
    <main
      class="app-shell panel-shell"
      :style="[theme.cssVariables, { '--panel-topbar-height': `${topbarHeight}px` }]"
      :data-theme="theme.activePalette.id"
    >
      <div ref="topbarEl" class="panel-shell__topbar">
        <PanelTopbar @open-settings="settingsOpen = true" />
      </div>

      <div class="panel-shell__body">
        <div ref="viewportEl" class="panel-shell__canvas" data-testid="canvas-viewport">
          <div class="panel-shell__stage" :style="stageStyle">
            <div
              class="panel-shell__content"
              :style="contentStyle"
              @pointerdown="onCanvasPointerDown"
            >
              <PresetRenderer
                :preset="displayedPreset"
                :state="normalized.state"
                :editing="editor.editing"
                :selected-id="editor.selectedId"
              />
            </div>
          </div>
        </div>
        <PanelEditorDrawer v-if="editor.editing" />
      </div>

      <div v-if="presetStore.notice" class="panel-shell__notice" role="status">
        {{ presetStore.notice.text }}
      </div>

      <PanelSettingsDrawer :open="settingsOpen" @close="settingsOpen = false" />
      <PanelNotices />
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

.panel-shell__topbar {
  flex: none;
  z-index: 20;
}

.panel-shell__body {
  flex: 1 1 auto;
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

.panel-shell__notice {
  position: fixed;
  top: calc(var(--panel-topbar-height, 56px) + 12px);
  left: 50%;
  z-index: 35;
  max-width: min(520px, calc(100vw - 24px));
  padding: 8px 12px;
  border: 1px solid var(--sc-border);
  background: var(--sc-surface);
  color: var(--sc-text);
  font-size: 0.82rem;
  pointer-events: none;
  transform: translateX(-50%);
}
</style>
