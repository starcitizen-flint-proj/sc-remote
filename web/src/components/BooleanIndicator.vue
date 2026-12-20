<script setup lang="ts">
import { computed } from "vue";

import type { JsonValue } from "../contracts";

const props = defineProps<{
  config: Record<string, JsonValue>;
  value: JsonValue | undefined;
  stale: boolean;
}>();

const label = computed(() => (typeof props.config.label === "string" ? props.config.label : ""));
const trueLabel = computed(() =>
  typeof props.config.true_label === "string" ? props.config.true_label : "是",
);
const falseLabel = computed(() =>
  typeof props.config.false_label === "string" ? props.config.false_label : "否",
);
const resolved = computed(() => {
  if (typeof props.value !== "boolean") return { label: "—", tone: "neutral" };
  return props.value
    ? { label: trueLabel.value, tone: "ok" }
    : { label: falseLabel.value, tone: "neutral" };
});
</script>

<template>
  <div class="metric-card" :data-stale="stale ? 'true' : undefined">
    <div class="metric-label">{{ label }}</div>
    <div class="indicator-row" :data-tone="resolved.tone">
      <span class="indicator-dot" />
      <span class="indicator-label">{{ resolved.label }}</span>
    </div>
    <div v-if="stale" class="metric-stale">STALE</div>
  </div>
</template>
