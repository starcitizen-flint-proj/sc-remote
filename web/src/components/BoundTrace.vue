<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { JsonObject, JsonValue } from "../contracts";
import { resolveNumberBinding } from "../presets/binding";
import { UiTrace, type TraceSample, type UiColorRangeEntry } from "../ui";
import type { UiTone } from "../ui/tokens";

const props = defineProps<{
  config: JsonObject;
  binding?: JsonObject;
  state: JsonValue | null | undefined;
  showBackground: boolean;
  outerBorder: boolean;
}>();

const path = computed(() => (typeof props.binding?.path === "string" ? props.binding.path : ""));
const numeric = computed(() =>
  path.value.length > 0
    ? resolveNumberBinding(props.state, path.value)
    : { value: null, stale: false },
);
const windowS = computed(() =>
  typeof props.config.window_s === "number" && Number.isFinite(props.config.window_s)
    ? props.config.window_s
    : 30,
);
const samples = ref<TraceSample[]>([]);
const now = ref(Date.now());

function record(): void {
  const timestamp = Date.now();
  now.value = timestamp;
  const { value, stale } = numeric.value;
  if (value === null || stale) return;
  const cutoff = timestamp - windowS.value * 1000;
  const next = samples.value.filter((sample) => sample.timestamp >= cutoff);
  next.push({ value, timestamp });
  samples.value = next;
}

watch(
  () => props.state,
  () => record(),
  { immediate: true },
);

const color = computed<UiTone>(() =>
  typeof props.config.color === "string" ? (props.config.color as UiTone) : "Base",
);
const colorRange = computed<UiColorRangeEntry[] | undefined>(() =>
  Array.isArray(props.config.color_range)
    ? (props.config.color_range as unknown as UiColorRangeEntry[])
    : undefined,
);
</script>

<template>
  <UiTrace
    :label="typeof config.label === 'string' ? config.label : ''"
    :unit="typeof config.unit === 'string' ? config.unit : ''"
    :precision="typeof config.precision === 'number' ? config.precision : 0"
    :multiply="typeof config.multiply === 'number' ? config.multiply : 1"
    :min="typeof config.min === 'number' ? config.min : 0"
    :max="typeof config.max === 'number' ? config.max : 1"
    :window-s="windowS"
    :color="color"
    :color-range="colorRange"
    :value="numeric.value"
    :stale="numeric.stale"
    :samples="samples"
    :now="now"
    :show-background="showBackground"
    :outer-border="outerBorder"
  />
</template>
