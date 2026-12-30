<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import { type JsonObject, isPlainObject } from "../contracts";
import type { ComponentKey, ReadOnlyComponentKey, TraceSample } from "../packs/api/types";
import { buildReadOnlyModel } from "../packs/core/models";
import { activeExternalResources, resolveActiveView, resolveBuiltinView } from "../packs/core/activeViews";
import { TraceSampler } from "../packs/core/trace";
import ViewBoundary from "../packs/core/ViewBoundary.vue";
import { resolveNumberBinding } from "../presets/binding";
import type { ComponentInstance, PresetLayout, PresetStyle } from "../presets/types";
import { UiPlaceholder } from "../ui";
import BoundInput from "./BoundInput.vue";
import { resolveComponent } from "./registry";

const props = defineProps<{
  instance: ComponentInstance;
  state: JsonObject | null;
  layout: PresetLayout;
  style: PresetStyle;
  editing?: boolean;
  selected?: boolean;
}>();

const config = computed<JsonObject>(() =>
  isPlainObject(props.instance.config) ? props.instance.config : {},
);
const binding = computed<JsonObject>(() => props.instance.binding ?? {});
const action = computed<JsonObject>(() => props.instance.action ?? {});

const resolution = computed(() =>
  resolveComponent(
    props.instance.component,
    props.instance.component_version,
    props.instance.config,
    props.instance.binding,
    props.instance.action,
  ),
);

const cellStyle = computed(() => {
  const cell = props.layout.cell_size;
  const placement = props.instance.placement;
  return {
    left: `${placement.x * cell}px`,
    top: `${placement.y * cell}px`,
    width: `${placement.w * cell}px`,
    height: `${placement.h * cell}px`,
  };
});

const outerBorder = computed(() => props.style.border);
const showBackground = computed(() => props.style.background);

const viewKey = computed<ComponentKey>(
  () => `${props.instance.component}@${props.instance.component_version}` as ComponentKey,
);
const activeView = computed(() => resolveActiveView(viewKey.value));
const builtinView = computed(() => resolveBuiltinView(viewKey.value));
const externalResources = computed(() => activeExternalResources());
const traceSampler = new TraceSampler();
const traceSnapshot = shallowRef<{ samples: readonly TraceSample[]; now: number }>({
  samples: [],
  now: Date.now(),
});

function traceWindowSeconds(): number {
  const raw = config.value.window_s;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : 30;
}

watch(
  () => props.state,
  (state) => {
    if (props.instance.component !== "trace") return;
    const now = Date.now();
    const path = typeof binding.value.path === "string" ? binding.value.path : "";
    const numeric =
      path.length > 0 ? resolveNumberBinding(state, path) : { value: null, stale: false };
    const windowS = traceWindowSeconds();
    traceSampler.record(numeric.value, numeric.stale, now, windowS);
    traceSnapshot.value = { samples: traceSampler.snapshot(now, windowS), now };
  },
  { immediate: true },
);

const readOnlyModel = computed(() => {
  if (
    activeView.value === null ||
    ["tap", "hold", "timed_hold", "confirm", "switch"].includes(props.instance.component)
  ) {
    return null;
  }
  const snapshot = traceSnapshot.value;
  return buildReadOnlyModel(
    viewKey.value as ReadOnlyComponentKey,
    {
      config: config.value,
      binding: binding.value,
      state: props.state,
      showBackground: showBackground.value,
      outerBorder: outerBorder.value,
    },
    { samples: snapshot.samples, now: snapshot.now },
  );
});

const extensionComponent = computed(() => {
  const resolutionValue = resolution.value;
  return resolutionValue.kind === "ok" ? (resolutionValue.manifest.component ?? null) : null;
});

const inputComponentId = computed(() =>
  ["tap", "hold", "timed_hold", "confirm", "switch"].includes(props.instance.component)
    ? (props.instance.component as "tap" | "hold" | "timed_hold" | "confirm" | "switch")
    : null,
);
</script>

<template>
  <div
    class="component-cell"
    :class="{
      'component-cell--editing': editing,
      'component-cell--selected': selected,
    }"
    :style="cellStyle"
    :data-component-id="instance.id"
  >
    <UiPlaceholder
      v-if="resolution.kind === 'missing'"
      kind="unknown"
      :identifier="`${instance.component}@${instance.component_version}`"
    />
    <UiPlaceholder
      v-else-if="resolution.kind === 'invalid_config'"
      kind="invalid"
      :identifier="resolution.errors[0] ?? instance.id"
    />
    <template v-else>
      <BoundInput
        v-if="inputComponentId"
        :component-id="inputComponentId"
        :config="config"
        :binding="binding"
        :action="action"
        :state="state"
        :outer-border="outerBorder"
        :instance-id="instance.id"
        :editing="editing ?? false"
      />
      <template v-else-if="activeView && readOnlyModel">
        <div
          v-if="activeView.scope"
          class="ui-pack-scope"
          :data-sc-ui-pack="activeView.scope"
        >
          <ViewBoundary
            :component="activeView.component"
            :model="readOnlyModel"
            :component-key="viewKey"
            :external="true"
            :settings="externalResources.settings"
            :assets="externalResources.assets"
            :fallback-component="builtinView?.component ?? null"
            :fallback-model="readOnlyModel"
          />
        </div>
        <ViewBoundary
          v-else
          :component="activeView.component"
          :model="readOnlyModel"
          :component-key="viewKey"
          :fallback-component="builtinView?.component ?? null"
          :fallback-model="readOnlyModel"
        />
      </template>
      <component
        v-else-if="extensionComponent"
        :is="extensionComponent"
        :config="config"
        :binding="binding"
        :action="action"
        :state="state"
        :instance-id="instance.id"
        :show-background="showBackground"
        :outer-border="outerBorder"
      />
      <UiPlaceholder v-else kind="error" :identifier="viewKey" />
    </template>
    <div
      v-if="editing"
      class="component-cell__edit"
      data-edit-handle="move"
      :data-component-id="instance.id"
    >
      <span v-if="selected" class="component-cell__edit-label">{{ instance.id }}</span>
      <div
        v-if="selected"
        class="component-cell__resize"
        data-edit-handle="resize"
        :data-component-id="instance.id"
        aria-label="调整组件大小"
      />
    </div>
  </div>
</template>

<style scoped>
.ui-pack-scope {
  width: 100%;
  height: 100%;
}

.component-cell {
  position: absolute;
  box-sizing: border-box;
  overflow: hidden;
}

.component-cell__edit {
  position: absolute;
  inset: 0;
  z-index: 5;
  cursor: move;
  touch-action: none;
}

.component-cell--selected .component-cell__edit {
  outline: 2px solid var(--sc-selected);
  outline-offset: -2px;
}

.component-cell__edit-label {
  position: absolute;
  top: 2px;
  left: 4px;
  padding: 1px 4px;
  background: var(--sc-selected);
  color: var(--sc-background);
  font-size: 10px;
  line-height: 1.4;
  pointer-events: none;
}

.component-cell__resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 14px;
  height: 14px;
  border: 1px solid var(--sc-background);
  background: var(--sc-selected);
  cursor: nwse-resize;
  touch-action: none;
}
</style>
