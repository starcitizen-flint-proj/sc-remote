<script setup lang="ts">
import { computed, ref, shallowRef, watch, type Component } from "vue";

import { loadLucideIcon, resolveLucideIconName } from "./lucideLoader";

const props = withDefaults(
  defineProps<{
    /** Lucide 英文名（kebab-case）；未配置、非法或不存在时回退 circle。 */
    name?: string;
    /** 图标边长；数值按 px 处理。 */
    size?: number | string;
    strokeWidth?: number;
    /** 可访问名称；提供时作为 img 暴露，否则对辅助技术隐藏。 */
    label?: string;
  }>(),
  {
    name: undefined,
    size: 20,
    strokeWidth: 2,
    label: undefined,
  },
);

const icon = shallowRef<Component | null>(null);
let requestToken = 0;

watch(
  () => props.name,
  async (name) => {
    const token = ++requestToken;
    const loaded = await loadLucideIcon(name);
    if (token === requestToken) icon.value = loaded;
  },
  { immediate: true },
);

const resolvedName = computed(() => resolveLucideIconName(props.name));
const dimension = computed(() =>
  typeof props.size === "number" ? `${props.size}px` : props.size,
);
</script>

<template>
  <span
    class="ui-icon"
    :style="{ width: dimension, height: dimension }"
    :data-icon="resolvedName"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
  >
    <component v-if="icon" :is="icon" :size="size" :stroke-width="strokeWidth" />
  </span>
</template>

<style scoped>
.ui-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  line-height: 0;
  vertical-align: middle;
}

.ui-icon > :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
