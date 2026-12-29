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
}>();

const canvasStyle = computed(() => ({
  width: `${props.preset.layout.columns * props.preset.layout.cell_size}px`,
  height: `${props.preset.layout.rows * props.preset.layout.cell_size}px`,
}));
</script>

<template>
  <div class="preset-canvas" :style="canvasStyle">
    <ComponentRenderer
      v-for="instance in preset.components"
      :key="instance.id"
      :instance="instance"
      :state="state"
      :layout="preset.layout"
      :style="preset.style"
      :editing="editing"
      :selected="selectedId === instance.id"
    />
  </div>
</template>

<style scoped>
.preset-canvas {
  position: relative;
  margin: 0;
  overflow: visible;
}
</style>
