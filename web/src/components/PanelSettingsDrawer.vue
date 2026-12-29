<script setup lang="ts">
import { computed, ref } from "vue";

import { contextLabel } from "../contexts";
import { useCanvasStore } from "../stores/canvas";
import { usePresetStore } from "../stores/preset";

defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const canvas = useCanvasStore();
const presetStore = usePresetStore();
const fileInput = ref<HTMLInputElement | null>(null);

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
