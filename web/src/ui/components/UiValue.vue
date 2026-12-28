<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { resolveDisplayTier, VALUE_TIERS, type DisplayTier } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";

/**
 * 通用显示组件 value（UI_STYLE 3.4）：
 * 数值读数 = 说明文本 + 数值 + 单位；提供排版自动选择 / 逐档回退与可选右侧警示灯。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    unit?: string;
    precision?: number;
    multiply?: number;
    value?: number | null;
    stale?: boolean;
    lampColor?: UiTone | null;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    unit: "",
    precision: 0,
    multiply: 1,
    value: null,
    stale: false,
    lampColor: null,
    showBackground: true,
    outerBorder: false,
  },
);

const TIERS: DisplayTier[] = ["small", "standard", "large", "xlarge"];
const LAYOUTS = ["row", "stack", "three"] as const;
type ValueLayout = (typeof LAYOUTS)[number];

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);

const height = ref(0);
const baseTier = computed<DisplayTier>(() => resolveDisplayTier(height.value));
const tier = ref<DisplayTier>("small");
const layout = ref<ValueLayout>("row");
const overflow = ref(false);

const valid = computed(
  () => !props.stale && typeof props.value === "number" && Number.isFinite(props.value),
);
const precision = computed(() => {
  const p = Number.isInteger(props.precision) ? props.precision : 0;
  return Math.min(6, Math.max(0, p));
});
const multiply = computed(() =>
  typeof props.multiply === "number" && Number.isFinite(props.multiply) && props.multiply > 0
    ? props.multiply
    : 1,
);
const displayValue = computed(() => {
  if (!valid.value) return "--";
  return (props.value! * multiply.value).toFixed(precision.value);
});
const showLamp = computed(() => valid.value && props.lampColor !== null);

const tokens = computed(() => VALUE_TIERS[tier.value]);
const padRight = computed(() => {
  if (!showLamp.value) return tokens.value.padX;
  return 6 + tokens.value.lampWidth + 3;
});

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-value-fs": `${tokens.value.mainFont}px`,
  "--ui-value-num-fs": `${tokens.value.valueFont}px`,
  "--ui-value-label-fs": `${tokens.value.labelFont}px`,
  "--ui-value-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-value-pad-y": `${tokens.value.padY}px`,
  "--ui-value-pad-left": `${tokens.value.padX}px`,
  "--ui-value-pad-right": `${padRight.value}px`,
  "--ui-value-lamp-w": `${tokens.value.lampWidth}px`,
  "--ui-value-bright": uiToneCssValue("Bright"),
  "--ui-value-base-80": "color-mix(in srgb, var(--sc-base, #b3e5fc) 80%, var(--sc-background, #080808) 20%)",
  "--ui-value-placeholder": "color-mix(in srgb, var(--sc-bright, #f4f6f8) 50%, var(--sc-background, #080808) 50%)",
  "--ui-value-lamp": props.lampColor === null ? "transparent" : uiToneCssValue(props.lampColor),
  "--ui-value-surface": UI_SURFACE_BACKGROUND,
  "--ui-value-border": UI_OUTER_BORDER_COLOR,
}));

let observer: ResizeObserver | null = null;
let generation = 0;

function measureRoot(): void {
  height.value = root.value?.getBoundingClientRect().height ?? 0;
}

function fits(mode: ValueLayout): boolean {
  const innerEl = inner.value;
  const contentEl = content.value;
  if (!innerEl || !contentEl) return true;
  if (innerEl.clientWidth <= 0 || innerEl.clientHeight <= 0) return true;
  return (
    contentEl.scrollWidth <= contentEl.clientWidth + 0.5 &&
    contentEl.scrollHeight <= contentEl.clientHeight + 0.5 &&
    contentEl.scrollWidth <= innerEl.clientWidth + 0.5 &&
    contentEl.scrollHeight <= innerEl.clientHeight + 0.5 &&
    (mode !== "row" || tier.value !== "small" || true)
  );
}

async function reflow(): Promise<void> {
  const current = ++generation;
  const startIndex = TIERS.indexOf(baseTier.value);
  let chosen: { tierName: DisplayTier; mode: ValueLayout } | null = null;

  for (let ti = startIndex; ti >= 0; ti -= 1) {
    const tierName = TIERS[ti];
    if (tierName === undefined) continue;
    const modes: ValueLayout[] = tierName === "small" ? ["row"] : [...LAYOUTS];
    for (const mode of modes) {
      tier.value = tierName;
      layout.value = mode;
      await nextTick();
      if (current !== generation) return;
      if (fits(mode)) {
        chosen = { tierName, mode };
        break;
      }
    }
    if (chosen) break;
  }

  if (chosen) {
    tier.value = chosen.tierName;
    layout.value = chosen.mode;
    overflow.value = false;
  } else {
    tier.value = "small";
    layout.value = "three";
    overflow.value = true;
  }
}

onMounted(() => {
  measureRoot();
  const el = root.value;
  if (el !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => {
      measureRoot();
      void reflow();
    });
    observer.observe(el);
  }
  void reflow();
  if (typeof document !== "undefined" && "fonts" in document) {
    void document.fonts.ready.then(() => void reflow());
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

watch(
  () => [props.label, props.unit, displayValue.value, props.lampColor, baseTier.value] as const,
  () => void reflow(),
);
</script>

<template>
  <div
    ref="root"
    class="ui-value"
    :class="[
      `ui-value--${tier}`,
      {
        'ui-value--no-bg': !showBackground,
        'ui-value--outer-border': outerBorder,
        'ui-value--overflow': overflow,
        'ui-value--invalid': !valid,
        'ui-value--has-lamp': showLamp,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-layout="layout"
  >
    <div ref="inner" class="ui-value__inner">
      <div ref="content" class="ui-value__content" :class="`ui-value__content--${layout}`">
        <span v-if="label" class="ui-value__label">{{ label }}</span>
        <span class="ui-value__reading">
          <span class="ui-value__num">{{ displayValue }}</span>
          <span v-if="valid && unit" class="ui-value__unit">{{ unit }}</span>
        </span>
      </div>
      <span v-if="showLamp" class="ui-value__lamp" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.ui-value {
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

.ui-value--outer-border {
  border: 1px solid var(--ui-value-border);
}

.ui-value__inner {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: var(--ui-value-pad-y) var(--ui-value-pad-right) var(--ui-value-pad-y)
    var(--ui-value-pad-left);
  overflow: hidden;
  background: var(--ui-value-surface);
}

.ui-value--no-bg .ui-value__inner {
  background: transparent;
}

.ui-value__content {
  display: flex;
  min-width: 0;
  color: var(--ui-value-bright);
}

.ui-value__content--row {
  flex-direction: row;
  align-items: baseline;
  gap: 0.45em;
  font-size: var(--ui-value-fs);
  white-space: nowrap;
}

.ui-value__content--stack {
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.ui-value__content--three {
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.ui-value__label {
  color: var(--ui-value-base-80);
  font-size: var(--ui-value-label-fs);
  line-height: 1;
  white-space: nowrap;
}

.ui-value__reading {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  min-width: 0;
}

.ui-value__content--three .ui-value__reading {
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.ui-value__num {
  color: var(--ui-value-bright);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-value-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.ui-value--invalid .ui-value__num {
  color: var(--ui-value-placeholder);
}

.ui-value__unit {
  color: var(--ui-value-base-80);
  font-size: var(--ui-value-unit-fs);
  line-height: 1;
  white-space: nowrap;
}

.ui-value__lamp {
  position: absolute;
  top: 6px;
  right: 6px;
  bottom: 6px;
  width: var(--ui-value-lamp-w);
  background: var(--ui-value-lamp);
}
</style>
