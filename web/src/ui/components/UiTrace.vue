<script setup lang="ts">
import { computed } from "vue";

import type { TraceSample } from "../../packs/api/types";
import { makeTraceModel } from "../../packs/core/models";
import TraceView from "../../packs/default/views/TraceView.vue";
import type { UiColorRangeEntry } from "../progress";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    label?: string;
    unit?: string;
    precision?: number;
    multiply?: number;
    min?: number;
    max?: number;
    windowS?: number;
    color?: UiTone;
    colorRange?: UiColorRangeEntry[];
    value?: number | null;
    stale?: boolean;
    samples?: TraceSample[];
    now?: number;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    unit: "",
    precision: 0,
    multiply: 1,
    min: 0,
    max: 1,
    windowS: 30,
    color: "Base",
    colorRange: undefined,
    value: null,
    stale: false,
    samples: () => [],
    now: undefined,
    showBackground: true,
    outerBorder: false,
  },
);

const model = computed(() =>
  makeTraceModel({
    label: props.label,
    unit: props.unit,
    precision: props.precision,
    multiply: props.multiply,
    min: props.min,
    max: props.max,
    windowS: props.windowS,
    color: props.color,
    colorRange: props.colorRange,
    value: props.value,
    stale: props.stale,
    samples: props.samples,
    now: props.now,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <TraceView :model="model" />
</template>
