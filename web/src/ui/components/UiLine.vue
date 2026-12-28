<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { UI_OUTER_BORDER_COLOR, uiToneCssValue, type UiTone } from "../tokens";

/**
 * 通用静态组件 line（UI_STYLE 3.12）：
 * 固定 1px 线宽、无背景、无尺寸档位；高 ≥ 宽 × 1.2 时为竖线，否则横线。
 */
const props = withDefaults(
  defineProps<{
    color?: UiTone;
    strength?: 0.2 | 0.5 | 0.8 | 1;
    outerBorder?: boolean;
  }>(),
  {
    color: "Base",
    strength: 0.5,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const width = ref(0);
const height = ref(0);
let observer: ResizeObserver | null = null;

const orientation = computed<"horizontal" | "vertical">(() =>
  height.value >= width.value * 1.2 ? "vertical" : "horizontal",
);

const level = computed(() => {
  const pct = Math.round(props.strength * 100);
  return `${pct}%`;
});

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-line-color": uiToneCssValue(props.color),
  "--ui-line-level": level.value,
  "--ui-line-border": UI_OUTER_BORDER_COLOR,
}));

function measure(): void {
  const rect = root.value?.getBoundingClientRect();
  width.value = rect?.width ?? 0;
  height.value = rect?.height ?? 0;
}

onMounted(() => {
  measure();
  const el = root.value;
  if (el !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(el);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});
</script>

<template>
  <div
    ref="root"
    class="ui-line"
    :class="[
      `ui-line--${orientation}`,
      { 'ui-line--outer-border': outerBorder },
    ]"
    :style="rootStyle"
    :data-orientation="orientation"
  >
    <span class="ui-line__segment" aria-hidden="true" />
  </div>
</template>

<style scoped>
.ui-line {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 3px;
  flex: none;
  color: var(--ui-line-color);
  user-select: none;
}

.ui-line--outer-border {
  border: 1px solid var(--ui-line-border);
}

.ui-line__segment {
  display: block;
  flex: none;
  background: color-mix(
    in srgb,
    var(--ui-line-color) var(--ui-line-level),
    var(--sc-background, #080808)
  );
}

.ui-line--horizontal .ui-line__segment {
  width: 100%;
  height: 1px;
}

.ui-line--vertical .ui-line__segment {
  width: 1px;
  height: 100%;
}
</style>
