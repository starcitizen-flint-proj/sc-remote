<script setup lang="ts">
import { computed, ref } from "vue";

import {
  clamp01,
  computeRatio,
  formatNumber,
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
import { useElementHeight } from "../useElementHeight";

export interface TraceSample {
  value: number | null;
  timestamp: number;
}

/**
 * 通用显示组件 trace（UI_STYLE 3.7）：
 * 面积折线图铺满内框，标题文字叠在曲线上方；无效区间断开，无有效数据时不绘制曲线。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    unit?: string;
    precision?: number;
    multiply?: number;
    min?: number;
    max?: number;
    windowS?: number;
    color?: UiTone;
    colorRange?: UiColorRangeEntry[];
    value?: number | null;
    stale?: boolean;
    samples?: TraceSample[];
    now?: number;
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
    windowS: 30,
    color: "Base",
    colorRange: undefined,
    value: null,
    stale: false,
    samples: () => [],
    now: undefined,
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const height = useElementHeight(root);
const tier = computed(() => resolveDisplayTier(height.value));
const tokens = computed(() => VALUE_TIERS[tier.value]);

const precision = computed(() => normalizePrecision(props.precision));
const multiply = computed(() => normalizeMultiply(props.multiply));
const range = computed(() => normalizeColorRange(props.colorRange));
const valid = computed(() => !props.stale && isValidNumber(props.value));
const ratio = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return 0;
  return computeRatio(props.value, props.min, props.max);
});
const fallbackTone = computed<UiTone>(() => (UI_TONES.includes(props.color) ? props.color : "Base"));
const tone = computed<UiTone>(() =>
  valid.value ? resolveProgressColor(props.color, range.value, ratio.value) : fallbackTone.value,
);
const numberText = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return "--";
  return formatNumber(props.value * multiply.value, precision.value);
});
const showUnit = computed(() => valid.value && props.unit.length > 0);

interface CurveSegment {
  line: string;
  area: string;
}

const curves = computed<CurveSegment[]>(() => {
  if (!valid.value) return [];
  const now = props.now ?? Date.now();
  const windowMs = props.windowS * 1000;
  const inWindow = props.samples.filter(
    (sample) =>
      typeof sample.timestamp === "number" &&
      Number.isFinite(sample.timestamp) &&
      sample.timestamp >= now - windowMs &&
      sample.timestamp <= now,
  );
  if (inWindow.length < 2) return [];
  const xAt = (index: number): number =>
    inWindow.length === 1 ? 0 : (index / (inWindow.length - 1)) * 100;
  const yAt = (value: number): number => {
    const normalized = clamp01(computeRatio(value, props.min, props.max));
    return 100 - normalized * 100;
  };

  const segments: CurveSegment[] = [];
  let current: Array<{ x: number; y: number }> = [];
  const flush = (): void => {
    if (current.length >= 2) {
      const line = current
        .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`)
        .join(" ");
      const first = current[0]!;
      const last = current[current.length - 1]!;
      const area = `${line} L ${last.x.toFixed(3)} 100 L ${first.x.toFixed(3)} 100 Z`;
      segments.push({ line, area });
    }
    current = [];
  };

  inWindow.forEach((sample, index) => {
    if (isValidNumber(sample.value)) {
      current.push({ x: xAt(index), y: yAt(sample.value) });
    } else {
      flush();
    }
  });
  flush();
  return segments;
});

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-trace-label-fs": `${tokens.value.labelFont}px`,
  "--ui-trace-num-fs": `${tokens.value.valueFont}px`,
  "--ui-trace-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-trace-pad-y": `${tokens.value.padY}px`,
  "--ui-trace-pad-x": `${tokens.value.padX}px`,
  "--ui-trace-label": uiToneCssValue("Bright"),
  "--ui-trace-unit-color": mixToneCss("Bright", 80),
  "--ui-trace-tone": uiToneCssValue(tone.value),
  "--ui-trace-placeholder": mixToneCss(tone.value, 50),
  "--ui-trace-line": uiToneCssValue(tone.value),
  "--ui-trace-area": mixToneCss(tone.value, 20),
  "--ui-trace-surface": UI_SURFACE_BACKGROUND,
  "--ui-trace-border": UI_OUTER_BORDER_COLOR,
  "--ui-trace-num-stroke": props.showBackground
    ? UI_SURFACE_BACKGROUND
    : "var(--sc-background, #080808)",
}));
</script>

<template>
  <div
    ref="root"
    class="ui-trace"
    :class="[
      `ui-trace--${tier}`,
      {
        'ui-trace--no-bg': !showBackground,
        'ui-trace--outer-border': outerBorder,
        'ui-trace--invalid': !valid,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
  >
    <div class="ui-trace__inner">
      <svg
        v-if="curves.length > 0"
        class="ui-trace__svg"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <template v-for="(curve, index) in curves" :key="index">
          <path :d="curve.area" fill="var(--ui-trace-area)" />
          <path
            :d="curve.line"
            fill="none"
            stroke="var(--ui-trace-line)"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
        </template>
      </svg>
      <div class="ui-trace__head">
        <span class="ui-trace__label">{{ label }}</span>
        <span class="ui-trace__reading">
          <span class="ui-trace__num">{{ numberText }}</span>
          <span v-if="showUnit" class="ui-trace__unit">{{ unit }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-trace {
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

.ui-trace--outer-border {
  border: 1px solid var(--ui-trace-border);
}

.ui-trace__inner {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ui-trace-surface);
}

.ui-trace--no-bg .ui-trace__inner {
  background: transparent;
}

.ui-trace__svg {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.ui-trace__head {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 4px;
  padding: var(--ui-trace-pad-y) var(--ui-trace-pad-x) 0;
}

.ui-trace__label {
  min-width: 0;
  max-width: 100%;
  color: var(--ui-trace-label);
  font-size: var(--ui-trace-label-fs);
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-block: 0.16em;
  margin-block: -0.16em;
}

.ui-trace__reading {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  white-space: nowrap;
}

.ui-trace__num {
  color: var(--ui-trace-tone);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-trace-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  -webkit-text-stroke: 0.3px var(--ui-trace-num-stroke);
}

.ui-trace--invalid .ui-trace__num {
  color: var(--ui-trace-placeholder);
}

.ui-trace__unit {
  color: var(--ui-trace-unit-color);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: var(--ui-trace-unit-fs);
  line-height: 1;
}
</style>
