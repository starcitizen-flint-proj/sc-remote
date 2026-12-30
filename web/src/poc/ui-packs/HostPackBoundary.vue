<script setup lang="ts">
import { onErrorCaptured, ref, watch, type Component } from "vue";

const props = defineProps<{
  component: Component;
  componentKey: string;
  scopeId: string;
  model: unknown;
  settings: Readonly<Record<string, boolean | number | string>>;
  assets: Readonly<Record<string, string>>;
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
  <slot v-if="failed" name="fallback" />
  <div v-else class="poc-pack-scope" :data-sc-ui-pack="scopeId">
    <component :is="component" :model="model" :settings="settings" :assets="assets" />
  </div>
</template>
