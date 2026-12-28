<script setup lang="ts">
import { computed, ref } from "vue";

import {
  clamp01,
  computeRatio,
  formatNumber,
  formatPercent,
  isValidNumber,
  mixToneCss,
  normalizeColorRange,
  normalizeMultiply,
  normalizePrecision,
  resolveProgressColor,
  type UiColorRangeEntry,
} from "../progress";
import { resolveDisplayTier, VALUE_TIERS } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  UI_TONES,
  type UiTone,
} from "../tokens";
import { useElementSize } from "../useElementSize";

/**
 * 通用显示组件 progress_fill（UI_STYLE 3.5.3）：
 * 不设独立轨道与条体行，数值比例直接作为组件背景填充层；支持横 / 纵方向。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    unit?: string;
    precision?: number;
    multiply?: number;
    min?: number;
    max?: number;
    showPercentage?: boolean;
    color?: UiTone;
    colorRange?: UiColorRangeEntry[];
    orientation?: "auto" | "horizontal" | "vertical";
    value?: number | null;
    stale?: boolean;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    unit: "",
    precision: 0,
    multiply: 1,
    min: 0,
    max: 1,
    showPercentage: false,
    color: "Base",
    colorRange: undefined,
    orientation: "auto",
    value: null,
    stale: false,
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const { width, height } = useElementSize(root);
const tier = computed(() => resolveDisplayTier(height.value));
const tokens = computed(() => VALUE_TIERS[tier.value]);

const resolvedOrientation = computed<"horizontal" | "vertical">(() => {
  if (props.orientation === "horizontal" || props.orientation === "vertical") {
    return props.orientation;
  }
  return height.value >= width.value * 1.2 ? "vertical" : "horizontal";
});

const precision = computed(() => normalizePrecision(props.precision));
const multiply = computed(() => normalizeMultiply(props.multiply));
const range = computed(() => normalizeColorRange(props.colorRange));
const valid = computed(() => !props.stale && isValidNumber(props.value));
const ratio = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return 0;
  return computeRatio(props.value, props.min, props.max);
});
const progress = computed(() => (valid.value ? clamp01(ratio.value) : 0));
const fallbackTone = computed<UiTone>(() =>
  UI_TONES.includes(props.color) ? props.color : "Base",
);
const tone = computed<UiTone>(() =>
  valid.value ? resolveProgressColor(props.color, range.value, ratio.value) : fallbackTone.value,
);
const numberText = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return "--";
  if (props.showPercentage) return `${formatNumber(ratio.value * 100, precision.value)}%`;
  return formatNumber(props.value * multiply.value, precision.value);
});
const showUnit = computed(
  () => valid.value && !props.showPercentage && props.unit.length > 0,
);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-progress-fs": `${tokens.value.mainFont}px`,
  "--ui-progress-num-fs": `${tokens.value.valueFont}px`,
  "--ui-progress-label-fs": `${tokens.value.labelFont}px`,
  "--ui-progress-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-progress-pad-y": `${tokens.value.padY}px`,
  "--ui-progress-pad-x": `${tokens.value.padX}px`,
  "--ui-progress-fill-size": formatPercent(progress.value),
  "--ui-progress-label": uiToneCssValue("Bright"),
  "--ui-progress-unit-color": mixToneCss("Bright", 80),
  "--ui-progress-tone": uiToneCssValue(tone.value),
  "--ui-progress-placeholder": mixToneCss(tone.value, 50),
  "--ui-progress-fill-bg": mixToneCss(tone.value, 20),
  "--ui-progress-fill-edge": mixToneCss(tone.value, 50),
  "--ui-progress-surface": UI_SURFACE_BACKGROUND,
  "--ui-progress-border": UI_OUTER_BORDER_COLOR,
}));
</script>

<template>
  <div
    ref="root"
    class="ui-progress-fill"
    :class="[
      `ui-progress-fill--${tier}`,
      `ui-progress-fill--${resolvedOrientation}`,
      {
        'ui-progress-fill--no-bg': !showBackground,
        'ui-progress-fill--outer-border': outerBorder,
        'ui-progress-fill--invalid': !valid,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-orientation="resolvedOrientation"
  >
    <div class="ui-progress-fill__inner">
      <span v-if="valid" class="ui-progress-fill__layer" aria-hidden="true" />
      <div class="ui-progress-fill__head">
        <span class="ui-progress-fill__label">{{ label }}</span>
        <span class="ui-progress-fill__reading">
          <span class="ui-progress-fill__num">{{ numberText }}</span>
          <span v-if="showUnit" class="ui-progress-fill__unit">{{ unit }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-progress-fill {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  user-select: none;
}

.ui-progress-fill--outer-border {
  border: 1px solid var(--ui-progress-border);
}

.ui-progress-fill__inner {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: var(--ui-progress-pad-y) var(--ui-progress-pad-x);
  overflow: hidden;
  background: var(--ui-progress-surface);
}

.ui-progress-fill--no-bg .ui-progress-fill__inner {
  background: transparent;
}

.ui-progress-fill__layer {
  position: absolute;
  left: 0;
  top: 0;
  background: var(--ui-progress-fill-bg);
  pointer-events: none;
}

.ui-progress-fill--horizontal .ui-progress-fill__layer {
  bottom: 0;
  width: var(--ui-progress-fill-size);
  border-right: 2px solid var(--ui-progress-fill-edge);
}

.ui-progress-fill--vertical .ui-progress-fill__layer {
  right: 0;
  height: var(--ui-progress-fill-size);
  top: auto;
  bottom: 0;
  border-top: 2px solid var(--ui-progress-fill-edge);
}

.ui-progress-fill__head {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 4px;
  min-width: 0;
}

.ui-progress-fill__label {
  min-width: 0;
  max-width: 100%;
  color: var(--ui-progress-label);
  font-size: var(--ui-progress-label-fs);
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-block: 0.16em;
  margin-block: -0.16em;
}

.ui-progress-fill__reading {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  white-space: nowrap;
}

.ui-progress-fill__num {
  color: var(--ui-progress-tone);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-progress-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}

.ui-progress-fill--invalid .ui-progress-fill__num {
  color: var(--ui-progress-placeholder);
}

.ui-progress-fill__unit {
  color: var(--ui-progress-unit-color);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: var(--ui-progress-unit-fs);
  line-height: 1;
}
</style>
