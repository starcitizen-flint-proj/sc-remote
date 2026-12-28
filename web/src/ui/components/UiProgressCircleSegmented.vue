<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";

import {
  clamp01,
  computeRatio,
  formatNumber,
  isValidNumber,
  mixToneCss,
  normalizeColorRange,
  normalizeMultiply,
  normalizePrecision,
  normalizeSegments,
  pickRangeColor,
  resolveProgressColor,
  segmentInfo,
  segmentWeight,
  type UiColorRangeEntry,
} from "../progress";
import { CIRCLE_STROKE, resolveDisplayTier, VALUE_TIERS, type DisplayTier } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  UI_TONES,
  type UiTone,
} from "../tokens";
import { useElementSize } from "../useElementSize";

const VB = 200;
const R = 78;
const GAP_PX = 2.5;

function polar(radius: number, deg: number): { x: number; y: number } {
  const angle = ((deg - 90) * Math.PI) / 180;
  return { x: 100 + radius * Math.cos(angle), y: 100 + radius * Math.sin(angle) };
}

function arcPath(startDeg: number, endDeg: number): string {
  const start = polar(R, startDeg);
  const end = polar(R, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(3)} ${start.y.toFixed(3)} A ${R} ${R} 0 ${large} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)}`;
}

/**
 * 通用显示组件 progress_circle_segmented（UI_STYLE 3.6.2）：
 * 分段环形进度条，段间隙 2.5px，环边框不加厚，余数段按 20% + 80% × 余数混色。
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
    segments?: number;
    colorRangeSegmented?: boolean;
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
    segments: 10,
    colorRangeSegmented: true,
    value: null,
    stale: false,
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const textBlock = ref<HTMLElement | null>(null);
const { width, height } = useElementSize(root);

const shortSide = computed(() => Math.min(width.value, height.value));
const tier = computed<DisplayTier>(() => resolveDisplayTier(shortSide.value));
const strokePx = computed(() => CIRCLE_STROKE[tier.value]);
const innerSide = computed(() => Math.max(1, shortSide.value - 6));
const svgStroke = computed(() => (strokePx.value * VB) / innerSide.value);
const segmentCount = computed(() => normalizeSegments(props.segments));

const precision = computed(() => normalizePrecision(props.precision));
const multiply = computed(() => normalizeMultiply(props.multiply));
const range = computed(() => normalizeColorRange(props.colorRange));
const valid = computed(() => !props.stale && isValidNumber(props.value));
const ratio = computed(() => {
  if (!valid.value || !isValidNumber(props.value)) return 0;
  return computeRatio(props.value, props.min, props.max);
});
const progress = computed(() => (valid.value ? clamp01(ratio.value) : 0));
const fallbackTone = computed<UiTone>(() => (UI_TONES.includes(props.color) ? props.color : "Base"));
const unifiedTone = computed<UiTone>(() =>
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

interface SegmentArc {
  d: string;
  stroke: string;
}

const arcs = computed<SegmentArc[]>(() => {
  const count = segmentCount.value;
  const step = 360 / count;
  const gapUnits = GAP_PX * (VB / innerSide.value);
  const rawGapDeg = (gapUnits / (2 * Math.PI * R)) * 360;
  const gapDeg = Math.min(rawGapDeg, step * 0.7);
  const info = segmentInfo(progress.value, count);
  const out: SegmentArc[] = [];
  for (let index = 0; index < count; index += 1) {
    const a0 = index * step + gapDeg / 2;
    const a1 = (index + 1) * step - gapDeg / 2;
    if (a1 <= a0) continue;
    const cellTone = props.colorRangeSegmented
      ? (valid.value
          ? (pickRangeColor(range.value, (index + 0.5) / count) ?? fallbackTone.value)
          : fallbackTone.value)
      : unifiedTone.value;
    const weight = valid.value ? segmentWeight(index, info) : 20;
    out.push({ d: arcPath(a0, a1), stroke: mixToneCss(cellTone, weight) });
  }
  return out;
});

const TIERS: DisplayTier[] = ["small", "standard", "large", "xlarge"];
const textTier = ref<DisplayTier>("small");
const textHidden = ref(false);
const tokens = computed(() => VALUE_TIERS[textTier.value]);
let fitGeneration = 0;

async function fitText(): Promise<void> {
  const current = ++fitGeneration;
  const baseIndex = TIERS.indexOf(tier.value);
  const innerR = (R * innerSide.value) / VB - strokePx.value / 2;
  textHidden.value = false;
  if (innerSide.value <= 1) {
    textTier.value = tier.value;
    return;
  }
  for (let index = baseIndex; index >= 0; index -= 1) {
    const candidate = TIERS[index];
    if (!candidate) continue;
    textTier.value = candidate;
    await nextTick();
    if (current !== fitGeneration) return;
    const rect = textBlock.value?.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const halfDiag = Math.hypot(rect.width / 2, rect.height / 2);
    if (halfDiag <= innerR - 4) {
      textHidden.value = false;
      return;
    }
  }
  textHidden.value = true;
}

onMounted(() => {
  textTier.value = tier.value;
  void fitText();
});

watch(
  () => [tier.value, innerSide.value, props.label, numberText.value, showUnit.value, props.unit] as const,
  () => void fitText(),
);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-circle-side": `${innerSide.value}px`,
  "--ui-circle-label-fs": `${tokens.value.labelFont}px`,
  "--ui-circle-num-fs": `${tokens.value.valueFont}px`,
  "--ui-circle-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-circle-track": mixToneCss(unifiedTone.value, 20),
  "--ui-circle-tone": uiToneCssValue(unifiedTone.value),
  "--ui-circle-placeholder": mixToneCss(unifiedTone.value, 50),
  "--ui-circle-label": uiToneCssValue("Bright"),
  "--ui-circle-unit-color": mixToneCss("Bright", 80),
  "--ui-circle-surface": UI_SURFACE_BACKGROUND,
  "--ui-circle-border": UI_OUTER_BORDER_COLOR,
}));
</script>

<template>
  <div
    ref="root"
    class="ui-progress-circle"
    :class="[
      `ui-progress-circle--${tier}`,
      {
        'ui-progress-circle--no-bg': !showBackground,
        'ui-progress-circle--outer-border': outerBorder,
        'ui-progress-circle--invalid': !valid,
        'ui-progress-circle--text-hidden': textHidden,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-component="'progress_circle_segmented'"
  >
    <div class="ui-progress-circle__inner">
      <div class="ui-progress-circle__stage" aria-hidden="true">
        <svg class="ui-progress-circle__svg" :viewBox="`0 0 ${VB} ${VB}`">
          <path
            v-for="(segment, index) in arcs"
            :key="index"
            :d="segment.d"
            fill="none"
            :stroke="segment.stroke"
            :stroke-width="svgStroke"
            stroke-linecap="butt"
          />
        </svg>
        <div v-if="!textHidden" ref="textBlock" class="ui-progress-circle__center">
          <div class="ui-progress-circle__text">
            <span v-if="label" class="ui-progress-circle__label">{{ label }}</span>
            <span class="ui-progress-circle__reading">
              <span class="ui-progress-circle__num">{{ numberText }}</span>
              <span v-if="showUnit" class="ui-progress-circle__unit">{{ unit }}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-progress-circle {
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

.ui-progress-circle--outer-border {
  border: 1px solid var(--ui-circle-border);
}

.ui-progress-circle__inner {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ui-circle-surface);
}

.ui-progress-circle--no-bg .ui-progress-circle__inner {
  background: transparent;
}

.ui-progress-circle__stage {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--ui-circle-side);
  height: var(--ui-circle-side);
  transform: translate(-50%, -50%);
}

.ui-progress-circle__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.ui-progress-circle__center {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  pointer-events: none;
}

.ui-progress-circle--text-hidden .ui-progress-circle__center {
  display: none;
}

.ui-progress-circle__text {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 0;
}

.ui-progress-circle__label {
  color: var(--ui-circle-label);
  font-size: var(--ui-circle-label-fs);
  line-height: 1;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.ui-progress-circle__reading {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3em;
  white-space: nowrap;
}

.ui-progress-circle__num {
  color: var(--ui-circle-tone);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-circle-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}

.ui-progress-circle--invalid .ui-progress-circle__num {
  color: var(--ui-circle-placeholder);
}

.ui-progress-circle__unit {
  color: var(--ui-circle-unit-color);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: var(--ui-circle-unit-fs);
  line-height: 1;
}
</style>
