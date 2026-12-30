<script setup lang="ts">
import { computed } from "vue";

import { makeLampModel } from "../../packs/core/models";
import LampView from "../../packs/default/views/LampView.vue";
import type { UiTone } from "../tokens";

/** 兼容导出：旧平铺 props 转成公开视图模型后交给默认包视图。 */
const props = withDefaults(
  defineProps<{
    text?: string;
    hint?: string;
    color?: UiTone;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  { text: "", hint: "", color: "Base", showBackground: true, outerBorder: false },
);

const model = computed(() =>
  makeLampModel({
    text: props.text,
    hint: props.hint,
    color: props.color,
    showBackground: props.showBackground,
    outerBorder: props.outerBorder,
  }),
);
</script>

<template>
  <LampView :model="model" />
</template>
