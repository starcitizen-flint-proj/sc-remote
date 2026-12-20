<script setup lang="ts">
import { computed } from "vue";

import type { JsonValue } from "../contracts";

const props = defineProps<{
  config: Record<string, JsonValue>;
  value: JsonValue | undefined;
  stale: boolean;
}>();

const label = computed(() => (typeof props.config.label === "string" ? props.config.label : ""));
const min = computed(() => (typeof props.config.min === "number" ? props.config.min : 0));
const max = computed(() => (typeof props.config.max === "number" ? props.config.max : 1));
const ratio = computed(() => {
  if (typeof props.value !== "number" || !Number.isFinite(props.value)) return null;
  const span = max.value - min.value;
  if (span <= 0) return null;
  return Math.min(1, Math.max(0, (props.value - min.value) / span));
});
const display = computed(() => (ratio.value === null ? "—" : `${Math.round(ratio.value * 100)}%`));
</script>

<template>
  <div class="metric-card" :data-stale="stale ? 'true' : undefined">
    <div class="metric-label-row">
      <span class="metric-label">{{ label }}</span>
      <span class="metric-value-small">{{ display }}</span>
    </div>
    <div class="progress-track" role="progressbar" :aria-valuenow="ratio ?? undefined">
      <div class="progress-fill" :style="{ width: ratio === null ? '0%' : `${ratio * 100}%` }" />
    </div>
    <div v-if="stale" class="metric-stale">STALE</div>
  </div>
</template>
