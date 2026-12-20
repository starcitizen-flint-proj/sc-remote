<script setup lang="ts">
import { computed } from "vue";

import { type JsonValue, isPlainObject } from "../contracts";

const props = defineProps<{
  config: Record<string, JsonValue>;
  value: JsonValue | undefined;
  stale: boolean;
}>();

const label = computed(() => (typeof props.config.label === "string" ? props.config.label : ""));
const resolved = computed<{ label: string; tone: string }>(() => {
  const value = props.value;
  if (value === undefined || value === null) return { label: "—", tone: "neutral" };
  const mapping = props.config.mapping;
  if (isPlainObject(mapping)) {
    const entry = mapping[String(value)];
    if (isPlainObject(entry) && typeof entry.label === "string") {
      return {
        label: entry.label,
        tone: typeof entry.tone === "string" ? entry.tone : "neutral",
      };
    }
  }
  return { label: String(value), tone: "neutral" };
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
