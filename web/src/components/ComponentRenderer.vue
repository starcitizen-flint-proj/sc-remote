<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import { type JsonObject, isPlainObject } from "../contracts";
import {
  isPresetColor,
  isPresetOrientation,
  resolveLampBinding,
  resolveNumberBinding,
  resolveStringBinding,
} from "../presets/binding";
import type { ComponentInstance, PresetLayout, PresetStyle } from "../presets/types";
import {
  UiIconBlock,
  UiLamp,
  UiLine,
  UiPlaceholder,
  UiProgressBar,
  UiProgressCircle,
  UiProgressCircleSegmented,
  UiProgressFill,
  UiProgressSegmented,
  UiText,
  UiTitle,
  UiValue,
  normalizeColorRange,
  pickRangeColor,
  type UiColorRangeEntry,
} from "../ui";
import type { UiTone } from "../ui/tokens";
import type { ComponentKey, ReadOnlyComponentKey, TraceSample } from "../packs/api/types";
import { buildReadOnlyModel } from "../packs/core/models";
import ViewBoundary from "../packs/core/ViewBoundary.vue";
import { defaultViewResolver } from "../packs/core/resolver-default";
import { TraceSampler } from "../packs/core/trace";
import BoundInput from "./BoundInput.vue";
import BoundTrace from "./BoundTrace.vue";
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
const defaultView = computed(() => defaultViewResolver.resolve(viewKey.value));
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
      path.length > 0
        ? resolveNumberBinding(state, path)
        : { value: null, stale: false };
    const windowS = traceWindowSeconds();
    traceSampler.record(numeric.value, numeric.stale, now, windowS);
    traceSnapshot.value = { samples: traceSampler.snapshot(now, windowS), now };
  },
  { immediate: true },
);

const readOnlyModel = computed(() => {
  if (defaultView.value === null) return null;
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

function stringConfig(key: string, fallback = ""): string {
  const value = config.value[key];
  return typeof value === "string" ? value : fallback;
}

function numberConfig(key: string, fallback: number): number {
  const value = config.value[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

const tone = computed<UiTone>(() => {
  const raw = config.value.color;
  return isPresetColor(raw) ? raw : "Base";
});

const path = computed(() =>
  typeof binding.value.path === "string" ? binding.value.path : "",
);
const numeric = computed(() =>
  path.value.length > 0 ? resolveNumberBinding(props.state, path.value) : { value: null, stale: false },
);

const titleProps = computed(() => {
  const align: "left" | "center" | "right" =
    config.value.align === "center" || config.value.align === "right" ? config.value.align : "left";
  return {
    text: resolveStringBinding(props.state, binding.value, stringConfig("content")),
    align,
    color: isPresetColor(config.value.color) ? config.value.color : "Bright",
    showBackground: showBackground.value,
    outerBorder: outerBorder.value,
  };
});

const textProps = computed(() => {
  const scale: "auto" | "lock" = config.value.scale === "lock" ? "lock" : "auto";
  const scroll: "manual" | "auto" = config.value.scroll === "manual" ? "manual" : "auto";
  return {
    text: resolveStringBinding(props.state, binding.value, stringConfig("content")),
    color: isPresetColor(config.value.color) ? config.value.color : "Bright",
    scale,
    scroll,
    showBackground: showBackground.value,
    outerBorder: outerBorder.value,
  };
});

const iconProps = computed(() => ({
  icon: stringConfig("icon", "circle") || "circle",
  color: isPresetColor(config.value.color) ? config.value.color : "Bright",
  showBackground: showBackground.value,
  outerBorder: outerBorder.value,
}));

const lineProps = computed(() => {
  const raw = config.value.strength;
  const strength: 0.2 | 0.5 | 0.8 | 1 =
    raw === 0.2 || raw === 0.8 || raw === 1 ? raw : 0.5;
  return {
    color: isPresetColor(config.value.color) ? config.value.color : "Base",
    strength,
    outerBorder: outerBorder.value,
  };
});

const lampColor = computed<UiTone | null>(() => {
  const value = numeric.value.value;
  if (value === null || numeric.value.stale) return null;
  const warningLamp = isPlainObject(config.value.warning_lamp) ? config.value.warning_lamp : null;
  if (warningLamp === null || warningLamp.enabled !== true) return null;
  if (!Array.isArray(warningLamp.ranges) || warningLamp.ranges.length === 0) return null;
  const range = normalizeColorRange(warningLamp.ranges, "warning_lamp.ranges");
  return pickRangeColor(range, value);
});

const valueProps = computed(() => ({
  label: stringConfig("label"),
  unit: stringConfig("unit"),
  precision: numberConfig("precision", 0),
  multiply: numberConfig("multiply", 1),
  value: numeric.value.value,
  stale: numeric.value.stale,
  lampColor: lampColor.value,
  showBackground: showBackground.value,
  outerBorder: outerBorder.value,
}));

const progressProps = computed<Record<string, unknown>>(() => {
  const colorRange = Array.isArray(config.value.color_range)
    ? (config.value.color_range as unknown as UiColorRangeEntry[])
    : undefined;
  const base = {
    label: stringConfig("label"),
    unit: stringConfig("unit"),
    precision: numberConfig("precision", 0),
    multiply: numberConfig("multiply", 1),
    min: numberConfig("min", 0),
    max: numberConfig("max", 1),
    showPercentage: config.value.show_percentage === true,
    color: isPresetColor(config.value.color) ? config.value.color : "Base",
    colorRange,
    value: numeric.value.value,
    stale: numeric.value.stale,
    showBackground: showBackground.value,
    outerBorder: outerBorder.value,
  };
  if (props.instance.component === "progress_segmented") {
    return {
      ...base,
      segments: numberConfig("segments", 10),
      colorRangeSegmented: config.value.color_range_segmented !== false,
    };
  }
  if (props.instance.component === "progress_circle") {
    return {
      ...base,
      reverse: config.value.reverse === true,
    };
  }
  if (props.instance.component === "progress_circle_segmented") {
    return {
      ...base,
      reverse: config.value.reverse === true,
      segments: numberConfig("segments", 10),
      colorRangeSegmented: config.value.color_range_segmented !== false,
    };
  }
  if (props.instance.component === "progress_fill") {
    return {
      ...base,
      orientation: isPresetOrientation(config.value.orientation)
        ? config.value.orientation
        : "auto",
    };
  }
  return base;
});

const lamp = computed(() => resolveLampBinding(props.state, config.value, props.instance.binding));
const lampProps = computed(() => ({
  text: stringConfig("content"),
  hint: lamp.value.hint,
  color: lamp.value.color,
  showBackground: showBackground.value,
  outerBorder: outerBorder.value,
}));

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
      <ViewBoundary
        v-if="defaultView && readOnlyModel"
        :component="defaultView.component"
        :model="readOnlyModel"
        :component-key="viewKey"
      />
      <UiTitle v-else-if="instance.component === 'title'" v-bind="titleProps" />
      <UiText v-else-if="instance.component === 'text'" v-bind="textProps" />
      <UiIconBlock v-else-if="instance.component === 'icon'" v-bind="iconProps" />
      <UiLine v-else-if="instance.component === 'line'" v-bind="lineProps" />
      <UiValue v-else-if="instance.component === 'value'" v-bind="valueProps" />
      <UiProgressBar
        v-else-if="instance.component === 'progress_bar'"
        v-bind="progressProps"
      />
      <UiProgressSegmented
        v-else-if="instance.component === 'progress_segmented'"
        v-bind="progressProps"
      />
      <UiProgressFill
        v-else-if="instance.component === 'progress_fill'"
        v-bind="progressProps"
      />
      <UiProgressCircle
        v-else-if="instance.component === 'progress_circle'"
        v-bind="progressProps"
      />
      <UiProgressCircleSegmented
        v-else-if="instance.component === 'progress_circle_segmented'"
        v-bind="progressProps"
      />
      <UiLamp v-else-if="instance.component === 'lamp'" v-bind="lampProps" />
      <BoundTrace
        v-else-if="instance.component === 'trace'"
        :config="config"
        :binding="binding"
        :state="state"
        :show-background="showBackground"
        :outer-border="outerBorder"
      />
      <BoundInput
        v-else-if="inputComponentId"
        :component-id="inputComponentId"
        :config="config"
        :binding="binding"
        :action="action"
        :state="state"
        :outer-border="outerBorder"
        :instance-id="instance.id"
      />
      <component
        v-else
        :is="extensionComponent"
        :config="config"
        :binding="binding"
        :action="action"
        :state="state"
        :instance-id="instance.id"
        :show-background="showBackground"
        :outer-border="outerBorder"
      />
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
