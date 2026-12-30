<script setup lang="ts">
import { computed } from "vue";

import { makeProgressCircleSegmentedModel } from "../../packs/core/models";
import ProgressCircleSegmentedView from "../../packs/default/views/ProgressCircleSegmentedView.vue";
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
    segments?: number;
    colorRangeSegmented?: boolean;
    reverse?: boolean;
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
    segments: 10,
    colorRangeSegmented: true,
    reverse: false,
  },
);

const model = computed(() =>
  makeProgressCircleSegmentedModel({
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
    segments: props.segments,
    colorRangeSegmented: props.colorRangeSegmented,
    reverse: props.reverse,
  }),
);
</script>

<template>
  <ProgressCircleSegmentedView :model="model" />
</template>
