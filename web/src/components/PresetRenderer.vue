<script setup lang="ts">
import { computed } from "vue";

import type { JsonObject } from "../contracts";
import type { Preset } from "../presets/types";
import ComponentRenderer from "./ComponentRenderer.vue";

const props = defineProps<{
  preset: Preset;
  state: JsonObject | null;
  editing?: boolean;
  selectedId?: string | null;
  /** 本地预设身份：切换预设时即使实例 ID 相同也重建实例状态（如 trace 采样历史）。 */
  presetKey?: string;
}>();

const canvasStyle = computed(() => ({
  width: `${props.preset.layout.columns * props.preset.layout.cell_size}px`,
  height: `${props.preset.layout.rows * props.preset.layout.cell_size}px`,
}));
const gridLineStyle = computed(() => {
  const cell = props.preset.layout.cell_size;
  return {
    "--preset-grid-step": `${cell}px`,
  };
});
</script>

<template>
  <div class="preset-canvas" :class="{ 'preset-canvas--editing': editing }" :style="canvasStyle">
    <ComponentRenderer
      v-for="instance in preset.components"
      :key="`${props.presetKey ?? 'preset'}:${instance.id}:${instance.component}@${instance.component_version}`"
      :instance="instance"
      :state="state"
      :layout="preset.layout"
      :style="preset.style"
      :editing="editing"
      :selected="selectedId === instance.id"
    />
    <div
      v-if="editing"
      class="preset-canvas__grid"
      :style="gridLineStyle"
      data-testid="edit-grid"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.preset-canvas {
  position: relative;
  margin: 0;
  overflow: visible;
}

.preset-canvas__grid {
  --preset-grid-line: color-mix(in srgb, var(--sc-accent1, #4aa8ff) 15%, transparent);
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  background-image:
    linear-gradient(to right, var(--preset-grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--preset-grid-line) 1px, transparent 1px);
  background-size: var(--preset-grid-step) var(--preset-grid-step);
  background-position: -1px -1px;
  box-shadow: inset 0 0 0 1px var(--preset-grid-line);
}
</style>
