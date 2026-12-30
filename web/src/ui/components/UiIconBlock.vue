<script setup lang="ts">
import { computed } from "vue";

import { makeIconModel } from "../../packs/core/models";
import IconView from "../../packs/default/views/IconView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    icon?: string;
    color?: UiTone;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  { icon: "circle", color: "Bright", showBackground: true, outerBorder: false },
);

const model = computed(() =>
  makeIconModel({
    icon: props.icon,
    color: props.color,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <IconView :model="model" />
</template>
