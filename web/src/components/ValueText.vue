<script setup lang="ts">
import { computed } from "vue";

import type { JsonValue } from "../contracts";

const props = defineProps<{
  config: Record<string, JsonValue>;
  value: JsonValue | undefined;
  stale: boolean;
}>();

const label = computed(() => (typeof props.config.label === "string" ? props.config.label : ""));
const unit = computed(() => (typeof props.config.unit === "string" ? props.config.unit : ""));
const precision = computed(() =>
  typeof props.config.precision === "number" ? props.config.precision : 2,
);
const display = computed(() => {
  const value = props.value;
  if (value === undefined || value === null) return "—";
  if (typeof value === "number") return value.toFixed(precision.value);
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  return "—";
});
</script>

<template>
  <div class="metric-card" :data-stale="stale ? 'true' : undefined">
    <div class="metric-label">{{ label }}</div>
    <div class="metric-value">
      {{ display }}<span v-if="unit && display !== '—'" class="metric-unit">{{ unit }}</span>
    </div>
    <div v-if="stale" class="metric-stale">STALE</div>
  </div>
</template>
