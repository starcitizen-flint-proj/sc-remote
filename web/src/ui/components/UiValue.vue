<script setup lang="ts">
import { computed } from "vue";

import { makeValueModel } from "../../packs/core/models";
import ValueView from "../../packs/default/views/ValueView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    label?: string;
    unit?: string;
    precision?: number;
    multiply?: number;
    value?: number | null;
    stale?: boolean;
    lampColor?: UiTone | null;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    unit: "",
    precision: 0,
    multiply: 1,
    value: null,
    stale: false,
    lampColor: null,
    showBackground: true,
    outerBorder: false,
  },
);

const model = computed(() =>
  makeValueModel({
    label: props.label,
    unit: props.unit,
    precision: props.precision,
    multiply: props.multiply,
    value: props.value,
    stale: props.stale,
    lampColor: props.lampColor,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <ValueView :model="model" />
</template>
