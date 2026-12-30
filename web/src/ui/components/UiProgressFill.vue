<script setup lang="ts">
import { computed } from "vue";

import { makeProgressFillModel } from "../../packs/core/models";
import ProgressFillView from "../../packs/default/views/ProgressFillView.vue";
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
    showPercentage?: boolean;
    color?: UiTone;
    colorRange?: UiColorRangeEntry[];
    value?: number | null;
    stale?: boolean;
    showBackground?: boolean;
    outerBorder?: boolean;
    orientation?: "auto" | "horizontal" | "vertical";
  }>(),
  {
    label: "",
    unit: "",
    precision: 0,
    multiply: 1,
    min: 0,
    max: 1,
    showPercentage: false,
    color: "Base",
    colorRange: undefined,
    value: null,
    stale: false,
    showBackground: true,
    outerBorder: false,
    orientation: "auto",
  },
);

const model = computed(() =>
  makeProgressFillModel({
    label: props.label,
    unit: props.unit,
    precision: props.precision,
    multiply: props.multiply,
    min: props.min,
    max: props.max,
    showPercentage: props.showPercentage,
    color: props.color,
    colorRange: props.colorRange,
    value: props.value,
    stale: props.stale,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
    orientation: props.orientation,
  }),
);
</script>

<template>
  <ProgressFillView :model="model" />
</template>
