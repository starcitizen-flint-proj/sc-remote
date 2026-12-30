<script setup lang="ts">
import { computed } from "vue";

import { makeTitleModel } from "../../packs/core/models";
import TitleView from "../../packs/default/views/TitleView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    text: string;
    align?: "left" | "center" | "right";
    color?: UiTone;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  { align: "left", color: "Bright", showBackground: true, outerBorder: false },
);

const model = computed(() =>
  makeTitleModel({
    text: props.text,
    align: props.align,
    color: props.color,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <TitleView :model="model" />
</template>
