<script setup lang="ts">
import { computed } from "vue";

import { makeLineModel } from "../../packs/core/models";
import LineView from "../../packs/default/views/LineView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    color?: UiTone;
    strength?: 0.2 | 0.5 | 0.8 | 1;
    outerBorder?: boolean;
  }>(),
  { color: "Base", strength: 0.5, outerBorder: false },
);

const model = computed(() =>
  makeLineModel({
    color: props.color,
    strength: props.strength,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <LineView :model="model" />
</template>
