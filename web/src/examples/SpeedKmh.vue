<script setup lang="ts">
import { computed } from "vue";

import type { ExtensionComponentProps } from "../components/registry";
import { resolveNumberBinding } from "../presets/binding";
import { UiValue } from "../ui";

/**
 * 开发者扩展组件示例：读取 m/s 数值并换算为 km/h 显示。
 * 组件只负责只读展示，配备与内置组件相同的标准属性与只读绑定规则。
 */
const props = defineProps<ExtensionComponentProps>();

const numeric = computed(() => {
  const path = typeof props.binding.path === "string" ? props.binding.path : "";
  if (path.length === 0) return { value: null, stale: false };
  return resolveNumberBinding(props.state, path);
});

const label = computed(() =>
  typeof props.config.label === "string" && props.config.label.length > 0
    ? props.config.label
    : "速度",
);

const precision = computed(() => {
  const raw = props.config.precision;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 2 ? raw : 1;
});

const kmh = computed(() =>
  numeric.value.value === null ? null : numeric.value.value * 3.6,
);
</script>

<template>
  <UiValue
    :label="label"
    unit="km/h"
    :precision="precision"
    :value="kmh"
    :stale="numeric.stale"
    :show-background="showBackground"
    :outer-border="outerBorder"
  />
</template>
