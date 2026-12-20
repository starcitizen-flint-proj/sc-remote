<script setup lang="ts">
import { computed } from "vue";

import type { JsonObject } from "../contracts";
import { resolvePath } from "../presets/path";
import type { ComponentInstance } from "../presets/types";
import ComponentPlaceholder from "./ComponentPlaceholder.vue";
import { resolveComponent } from "./registry";

const props = defineProps<{
  instance: ComponentInstance;
  state: JsonObject | null;
}>();

const resolution = computed(() =>
  resolveComponent(
    props.instance.component,
    props.instance.component_version,
    props.instance.config,
    props.instance.action,
  ),
);
const actionProps = computed(() =>
  resolution.value.kind === "ok" && resolution.value.manifest.supports_action
    ? { action: props.instance.action, instanceId: props.instance.id }
    : {},
);
const value = computed(() => resolvePath(props.state, props.instance.binding.path));
const stale = computed(() => {
  const frame = props.state?.frame;
  return typeof frame === "object" && frame !== null && !Array.isArray(frame)
    ? frame.stale === true
    : false;
});
</script>

<template>
  <template v-if="resolution.kind === 'ok'">
    <component
      :is="resolution.manifest.component"
      :config="instance.config"
      :value="value"
      :stale="stale"
      v-bind="actionProps"
    />
  </template>
  <ComponentPlaceholder
    v-else-if="resolution.kind === 'missing'"
    :title="`${instance.component}@${instance.component_version}`"
    :message="resolution.message"
  />
  <ComponentPlaceholder
    v-else
    :title="`${instance.component}@${instance.component_version}`"
    :message="`组件配置非法：${resolution.errors.join('; ')}`"
  />
</template>
