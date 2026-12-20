<script setup lang="ts">
import type { JsonObject } from "../contracts";
import type { Preset } from "../presets/types";
import ComponentRenderer from "./ComponentRenderer.vue";

const props = defineProps<{
  preset: Preset;
  state: JsonObject | null;
}>();

const gridStyle = () => ({
  gridTemplateColumns: `repeat(${props.preset.layout.columns}, minmax(0, 1fr))`,
  gap: `${props.preset.layout.gap ?? 12}px`,
});
</script>

<template>
  <div class="preset-grid" :style="gridStyle()">
    <ComponentRenderer
      v-for="instance in preset.components"
      :key="instance.id"
      :instance="instance"
      :state="state"
    />
  </div>
</template>
