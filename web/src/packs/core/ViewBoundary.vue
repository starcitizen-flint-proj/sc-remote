<script setup lang="ts">
import { onErrorCaptured, ref, watch, type Component } from "vue";

import UiPlaceholder from "../../ui/components/UiPlaceholder.vue";

/**
 * 外观视图实例级错误边界：当前视图抛错时隔离到宿主故障占位，不递归重试。
 */
const props = defineProps<{
  component: Component;
  model: unknown;
  componentKey: string;
}>();

const emit = defineEmits<{
  failed: [componentKey: string];
}>();

const failed = ref(false);

watch(
  () => props.component,
  () => {
    failed.value = false;
  },
);

onErrorCaptured(() => {
  failed.value = true;
  emit("failed", props.componentKey);
  return false;
});
</script>

<template>
  <UiPlaceholder v-if="failed" kind="error" :identifier="componentKey" />
  <component :is="component" v-else :model="model" />
</template>
