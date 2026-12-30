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
import { PROGRESS_BAR_HEIGHT, resolveDisplayTier, VALUE_TIERS } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";
import { useElementHeight } from "../useElementHeight";
import { useProgressHeightFit } from "../useProgressHeightFit";

/**
 * 通用显示组件 progress_bar（UI_STYLE 3.5）：
 * 连续进度条，独立轨道与前景填充条按比例从左到右填充。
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
    value: null,
    stale: false,
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const head = ref<HTMLElement | null>(null);
const track = ref<HTMLElement | null>(null);
const height = useElementHeight(root);
const tier = computed(() => resolveDisplayTier(height.value));
const tokens = computed(() => VALUE_TIERS[tier.value]);
const trackHeight = computed(() => PROGRESS_BAR_HEIGHT[tier.value]);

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
  (["Bright", "Base", "Accent1", "Accent2", "Positive", "Moderate", "Critical", "Disabled"] as const).includes(
    props.color,
  )
    ? props.color
    : "Base",
);
const tone = computed<UiTone>(() =>
  valid.value ? resolveProgressColor(props.color, range.value, ratio.value) : fallbackTone.value,
);
const numberText = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return "--";
  if (props.showPercentage) return `${formatNumber(ratio.value * 100, precision.value)}%`;
  return formatNumber(props.value * multiply.value, precision.value);
});
const { heightMode } = useProgressHeightFit({
  root,
  inner,
  head,
  track,
  deps: () => [props.label, props.unit, numberText.value, props.showPercentage, tier.value] as const,
});
const showUnit = computed(
  () =>
    valid.value &&
    !props.showPercentage &&
    props.unit.length > 0 &&
    heightMode.value !== "hide-unit" &&
    heightMode.value !== "hide-label",
);
const showLabel = computed(() => heightMode.value !== "hide-label");
const fitClass = computed(() =>
  heightMode.value === "normal" ? null : `ui-progress--fit-${heightMode.value}`,
);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-progress-fs": `${tokens.value.mainFont}px`,
  "--ui-progress-num-fs": `${tokens.value.valueFont}px`,
  "--ui-progress-label-fs": `${tokens.value.labelFont}px`,
  "--ui-progress-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-progress-pad-y": `${heightMode.value === "normal" ? tokens.value.padY : 0}px`,
  "--ui-progress-pad-x": `${tokens.value.padX}px`,
  "--ui-progress-gap": `${heightMode.value === "normal" && tier.value !== "small" ? 6 : 0}px`,
  "--ui-progress-track-h": `${trackHeight.value}px`,
  "--ui-progress-fill-w": formatPercent(progress.value),
  "--ui-progress-label": uiToneCssValue("Bright"),
  "--ui-progress-unit-color": mixToneCss("Bright", 80),
  "--ui-progress-tone": uiToneCssValue(tone.value),
  "--ui-progress-placeholder": mixToneCss(tone.value, 50),
  "--ui-progress-track": mixToneCss(tone.value, 20),
  "--ui-progress-surface": UI_SURFACE_BACKGROUND,
  "--ui-progress-border": UI_OUTER_BORDER_COLOR,
}));
</script>

<template>
  <div
    ref="root"
    class="ui-progress"
    :class="[
      `ui-progress--${tier}`,
      {
        'ui-progress--no-bg': !showBackground,
        'ui-progress--outer-border': outerBorder,
        'ui-progress--invalid': !valid,
      },
      fitClass,
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-component="'progress_bar'"
    :data-height-mode="heightMode"
  >
    <div ref="inner" class="ui-progress__inner">
      <div ref="head" class="ui-progress__head">
        <span v-if="showLabel" class="ui-progress__label">{{ label }}</span>
        <span class="ui-progress__reading">
          <span class="ui-progress__num">{{ numberText }}</span>
          <span v-if="showUnit" class="ui-progress__unit">{{ unit }}</span>
        </span>
      </div>
      <div ref="track" class="ui-progress__track" aria-hidden="true">
        <span v-if="valid" class="ui-progress__fill" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-progress {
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

.ui-progress--outer-border {
  border: 1px solid var(--ui-progress-border);
}

.ui-progress__inner {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--ui-progress-gap);
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: var(--ui-progress-pad-y) var(--ui-progress-pad-x);
  overflow: hidden;
  background: var(--ui-progress-surface);
}

.ui-progress--no-bg .ui-progress__inner {
  background: transparent;
}

.ui-progress--fit-compact,
.ui-progress--fit-hide-unit,
.ui-progress--fit-hide-label {
  --ui-progress-pad-y: 0px;
  --ui-progress-gap: 0px;
}

.ui-progress--fit-compact .ui-progress__head,
.ui-progress--fit-hide-unit .ui-progress__head,
.ui-progress--fit-hide-label .ui-progress__head {
  row-gap: 2px;
}

.ui-progress__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 4px;
  min-width: 0;
}

.ui-progress__label {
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

.ui-progress__reading {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  white-space: nowrap;
}

.ui-progress__num {
  color: var(--ui-progress-tone);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-progress-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}

.ui-progress--invalid .ui-progress__num {
  color: var(--ui-progress-placeholder);
}

.ui-progress__unit {
  color: var(--ui-progress-unit-color);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: var(--ui-progress-unit-fs);
  line-height: 1;
}

.ui-progress__track {
  position: relative;
  width: 100%;
  height: var(--ui-progress-track-h);
  flex: none;
  overflow: hidden;
  background: var(--ui-progress-track);
}

.ui-progress__fill {
  display: block;
  width: var(--ui-progress-fill-w);
  height: 100%;
  background: var(--ui-progress-tone);
}
</style>
