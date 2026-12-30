<script setup lang="ts">
import { onErrorCaptured, ref, watch, type Component } from "vue";

import type { PackSettingValue } from "../api/pack";
import UiPlaceholder from "../../ui/components/UiPlaceholder.vue";

/**
 * 视图实例级错误边界：外部视图失败时先回退一次内置视图；内置也失败时显示宿主故障占位，禁止递归。
 */
const props = defineProps<{
  component: Component;
  model: unknown;
  componentKey: string;
  external?: boolean;
  settings?: Readonly<Record<string, PackSettingValue>>;
  assets?: Readonly<Record<string, string>>;
  fallbackComponent?: Component | null;
  fallbackModel?: unknown;
}>();

const emit = defineEmits<{
  failed: [componentKey: string];
}>();

const failed = ref(false);
const fallbackFailed = ref(false);

watch(
  () => [props.component, props.fallbackComponent] as const,
  () => {
    failed.value = false;
    fallbackFailed.value = false;
  },
);

onErrorCaptured(() => {
  if (!failed.value) {
    failed.value = true;
    emit("failed", props.componentKey);
    return false;
  }
  if (props.fallbackComponent && !fallbackFailed.value) {
    fallbackFailed.value = true;
    return false;
  }
  fallbackFailed.value = true;
  return false;
});
</script>

<template>
  <component
    :is="component"
    v-if="!failed && external"
    :model="model"
    :settings="settings ?? {}"
    :assets="assets ?? {}"
  />
  <component :is="component" v-else-if="!failed" :model="model" />
  <component
    :is="fallbackComponent"
    v-else-if="failed && fallbackComponent && !fallbackFailed"
    :model="fallbackModel ?? model"
  />
  <UiPlaceholder v-else-if="failed" kind="error" :identifier="componentKey" />
</template>
