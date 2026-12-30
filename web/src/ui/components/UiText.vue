<script setup lang="ts">
import { computed } from "vue";

import { makeTextModel } from "../../packs/core/models";
import TextView from "../../packs/default/views/TextView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    text?: string;
    color?: UiTone;
    scale?: "auto" | "lock";
    scroll?: "manual" | "auto";
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  { text: "", color: "Bright", scale: "auto", scroll: "auto", showBackground: true, outerBorder: false },
);

const model = computed(() =>
  makeTextModel({
    text: props.text,
    color: props.color,
    scale: props.scale,
    scroll: props.scroll,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <TextView :model="model" />
</template>
