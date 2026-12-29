<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { contextLabel } from "../contexts";
import { useCanvasStore } from "../stores/canvas";
import { usePresetStore } from "../stores/preset";
import { useThemeStore } from "../stores/theme";
import type { ThemePalette, ThemeSlotName } from "../themes/types";

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const canvas = useCanvasStore();
const presetStore = usePresetStore();
const theme = useThemeStore();
const fileInput = ref<HTMLInputElement | null>(null);

const PREVIEW_SLOTS: readonly ThemeSlotName[] = [
  "Base",
  "Accent1",
  "Accent2",
  "Positive",
  "Moderate",
  "Critical",
  "Bright",
  "Background",
];

watch(
  () => props.open,
  (open) => {
    if (open && theme.catalog === null && !theme.loading) void theme.loadCatalog();
  },
  { immediate: true },
);

const specifiedAvailable = computed(() =>
  theme.availableThemes.some((palette) => palette.id === theme.settings.specifiedThemeId),
);

const modeHint = computed(() => {
  if (theme.settings.mode === "specified") {
    return "指定主题：所有场景都使用下方选择的色卡。";
  }
  if (theme.manufacturer) {
    return `跟随厂商：载具内按厂商匹配色卡（当前厂商：${theme.manufacturer}），未知厂商或离开载具时使用指定主题。`;
  }
  return "跟随厂商：进入载具后自动匹配厂商色卡；当前不在载具内，使用指定主题。";
});

function paletteLabel(palette: ThemePalette): string {
  const parts = [palette.id];
  if (palette.manufacturer) parts.push(palette.manufacturer.name_zh);
  if (palette.source === "user") parts.push("用户");
  return parts.join(" · ");
}

function onSelectTheme(event: Event): void {
  theme.setSpecifiedTheme((event.target as HTMLSelectElement).value);
}

const currentPreset = computed(() => presetStore.preset);
const currentContextLabel = computed(() =>
  currentPreset.value.context_id ? contextLabel(currentPreset.value.context_id) : "手动页面",
);

async function onPresetFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  presetStore.importJson(await file.text());
  input.value = "";
}

function exportPreset(): void {
  const blob = new Blob([presetStore.exportJson], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sc-remote-preset.json";
  link.click();
  URL.revokeObjectURL(url);
}

function deleteCurrent(): void {
  presetStore.deletePreset(presetStore.activeId);
}
</script>

<template>
  <div v-if="open" class="panel-drawer__overlay" @click.self="emit('close')">
    <aside class="panel-drawer" role="dialog" aria-label="面板设置">
      <header class="panel-drawer__header">
        <h2>设置</h2>
        <button type="button" class="panel-drawer__button" @click="emit('close')">关闭</button>
      </header>

      <section class="panel-drawer__section">
        <h3>画布缩放</h3>
        <div class="panel-drawer__row">
          <button
            type="button"
            class="panel-drawer__button"
            aria-label="缩小"
            @click="canvas.stepZoom(-0.05)"
          >
            −
          </button>
          <span class="panel-drawer__value" data-testid="zoom-percent">{{ canvas.zoomPercent }}%</span>
          <button
            type="button"
            class="panel-drawer__button"
            aria-label="放大"
            @click="canvas.stepZoom(0.05)"
          >
            +
          </button>
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': canvas.zoomMode === 'fit' }"
            @click="canvas.fitToScreen()"
          >
            适应屏幕
          </button>
        </div>
        <p class="panel-drawer__hint">
          {{ canvas.zoomMode === "fit" ? "适应屏幕" : "手动缩放" }} · 50%–200%，步进 5%
        </p>
      </section>

      <section class="panel-drawer__section">
        <h3>主题</h3>
        <div class="panel-drawer__row" role="group" aria-label="主题模式">
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': theme.settings.mode === 'follow_manufacturer' }"
            :aria-pressed="theme.settings.mode === 'follow_manufacturer'"
            @click="theme.setMode('follow_manufacturer')"
          >
            跟随厂商
          </button>
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': theme.settings.mode === 'specified' }"
            :aria-pressed="theme.settings.mode === 'specified'"
            @click="theme.setMode('specified')"
          >
            指定主题
          </button>
        </div>
        <p class="panel-drawer__hint">{{ modeHint }}</p>
        <label class="panel-drawer__field">
          <span>指定主题色卡</span>
          <select
            class="panel-drawer__select"
            aria-label="指定主题"
            :value="theme.settings.specifiedThemeId"
            :disabled="theme.availableThemes.length === 0"
            @change="onSelectTheme"
          >
            <option v-for="palette in theme.availableThemes" :key="palette.id" :value="palette.id">
              {{ paletteLabel(palette) }}
            </option>
            <option
              v-if="!specifiedAvailable && !theme.loading"
              :value="theme.settings.specifiedThemeId"
            >
              {{ theme.settings.specifiedThemeId }}（不可用或未加载，回退 DEFAULT）
            </option>
          </select>
        </label>
        <div
          class="panel-drawer__swatches"
          data-testid="theme-preview"
          :aria-label="`指定主题色卡预览：${theme.specifiedPalette.id}`"
        >
          <span
            v-for="slot in PREVIEW_SLOTS"
            :key="slot"
            class="panel-drawer__swatch"
            :style="{ backgroundColor: theme.specifiedPalette.slots[slot] }"
            :title="`${slot}: ${theme.specifiedPalette.slots[slot]}`"
            :data-slot="slot"
          />
        </div>
        <p class="panel-drawer__hint">
          指定主题预览：{{ theme.specifiedPalette.id }} · 当前生效：{{ theme.activePalette.id }}
        </p>
        <p v-if="theme.loading" class="panel-drawer__hint">主题目录加载中…</p>
        <p v-if="theme.error" class="panel-drawer__error" role="alert">{{ theme.error }}</p>
      </section>

      <section class="panel-drawer__section">
        <h3>预设</h3>
        <p class="panel-drawer__hint">
          当前：{{ currentPreset.name }}（{{ currentContextLabel }}）
        </p>
        <div class="panel-drawer__row">
          <button type="button" class="panel-drawer__button" @click="fileInput?.click()">
            导入预设
          </button>
          <button type="button" class="panel-drawer__button" @click="exportPreset">
            导出当前预设
          </button>
          <button type="button" class="panel-drawer__button" @click="presetStore.resetDefault()">
            恢复默认
          </button>
          <button type="button" class="panel-drawer__button" @click="deleteCurrent">
            删除当前预设
          </button>
          <input
            ref="fileInput"
            class="visually-hidden"
            type="file"
            accept="application/json,.json"
            @change="onPresetFile"
          />
        </div>
        <p v-if="presetStore.importError" class="panel-drawer__error" role="alert">
          {{ presetStore.importError }}
        </p>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.panel-drawer__overlay {
  position: fixed;
  top: var(--panel-topbar-height, 56px);
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 40;
  background: rgb(0 0 0 / 45%);
}

.panel-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 100vw);
  padding: 16px;
  overflow-y: auto;
  border-left: 1px solid var(--sc-border);
  background: var(--sc-surface);
  color: var(--sc-text);
}

.panel-drawer__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.panel-drawer__header h2,
.panel-drawer__section h3 {
  margin: 0;
}

.panel-drawer__header h2 {
  font-size: 1rem;
}

.panel-drawer__section {
  margin-bottom: 18px;
}

.panel-drawer__section h3 {
  margin-bottom: 8px;
  color: var(--sc-muted);
  font-size: 0.82rem;
  font-weight: 600;
}

.panel-drawer__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.panel-drawer__value {
  min-width: 48px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.panel-drawer__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  color: var(--sc-muted);
  font-size: 0.76rem;
}

.panel-drawer__select {
  width: 100%;
  padding: 4px 6px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.82rem;
}

.panel-drawer__select:disabled {
  opacity: 0.6;
}

.panel-drawer__swatches {
  display: flex;
  gap: 4px;
  margin-top: 8px;
}

.panel-drawer__swatch {
  width: 24px;
  height: 20px;
  border: 1px solid var(--sc-border);
}

.panel-drawer__hint {
  margin: 6px 0 0;
  color: var(--sc-muted);
  font-size: 0.76rem;
}

.panel-drawer__error {
  margin: 8px 0 0;
  color: var(--sc-critical);
  font-size: 0.78rem;
}

.panel-drawer__button {
  padding: 4px 10px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  cursor: pointer;
}

.panel-drawer__button:hover {
  border-color: var(--sc-base);
}

.panel-drawer__button--active {
  border-color: var(--sc-base);
  color: var(--sc-base);
}
</style>
