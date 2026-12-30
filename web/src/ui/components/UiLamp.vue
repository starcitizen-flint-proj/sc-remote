<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { LAMP_TIERS, resolveDisplayTier, type DisplayTier } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";

/**
 * 通用显示组件 lamp（UI_STYLE 3.8）：
 * 实心警示灯方块 + 主文本 + 右对齐提示文字；宽度不足时提示换行到主文本下方，再按档位降字号兜底。
 */
const props = withDefaults(
  defineProps<{
    text?: string;
    hint?: string;
    color?: UiTone;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    text: "",
    hint: "",
    color: "Base",
    showBackground: true,
    outerBorder: false,
  },
);

const TIERS: DisplayTier[] = ["small", "standard", "large", "xlarge"];

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const mainEl = ref<HTMLElement | null>(null);
const hintEl = ref<HTMLElement | null>(null);

const height = ref(0);
const baseTier = computed<DisplayTier>(() => resolveDisplayTier(height.value));
const tier = ref<DisplayTier>("small");
const layout = ref<"row" | "stack">("row");
const overflow = ref(false);
const tokens = computed(() => LAMP_TIERS[tier.value]);

const blockHeight = computed(() =>
  layout.value === "stack"
    ? tokens.value.fontSize * 1.05 + 2 + tokens.value.fontSize
    : tokens.value.fontSize * 1.05,
);
const blockWidth = computed(() => (tokens.value.fontSize * 1.05) * 0.618);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-lamp-color": uiToneCssValue(props.color),
  "--ui-lamp-hint-color": `color-mix(in srgb, ${uiToneCssValue(props.color)} 80%, var(--sc-background, #080808) 20%)`,
  "--ui-lamp-fs": `${tokens.value.fontSize}px`,
  "--ui-lamp-pad-right": `${tokens.value.padRight}px`,
  "--ui-lamp-block-w": `${blockWidth.value}px`,
  "--ui-lamp-block-h": `${blockHeight.value}px`,
  "--ui-lamp-surface": UI_SURFACE_BACKGROUND,
  "--ui-lamp-border": UI_OUTER_BORDER_COLOR,
}));

let observer: ResizeObserver | null = null;
let generation = 0;

function measureRoot(): void {
  const rect = root.value?.getBoundingClientRect();
  height.value = rect?.height ?? 0;
}

function fits(tierName: DisplayTier, mode: "row" | "stack"): boolean {
  const innerEl = inner.value;
  if (!innerEl) return true;
  const innerW = innerEl.clientWidth;
  const innerH = innerEl.clientHeight;
  if (innerW <= 0 || innerH <= 0) return true;
  const t = LAMP_TIERS[tierName];
  const mainW = mainEl.value?.scrollWidth ?? 0;
  const hintW = hintEl.value?.scrollWidth ?? 0;
  const blockW = (t.fontSize * 1.05) * 0.618;
  const rowH = t.fontSize * 1.05;
  const stackH = t.fontSize * 1.05 + 2 + t.fontSize;
  const leftPad = 12;
  const gap = 8;
  const rightPad = t.padRight;
  if (mode === "row") {
    return (
      rowH <= innerH + 0.5 &&
      leftPad + blockW + gap + mainW + gap + hintW + rightPad <= innerW + 0.5
    );
  }
  return (
    stackH <= innerH + 0.5 &&
    leftPad + blockW + gap + Math.max(mainW, hintW) + rightPad <= innerW + 0.5
  );
}

async function reflow(): Promise<void> {
  const current = ++generation;
  const startIndex = TIERS.indexOf(baseTier.value);
  let chosen: { tierName: DisplayTier; mode: "row" | "stack" } | null = null;

  for (let index = startIndex; index >= 0; index -= 1) {
    const tierName = TIERS[index];
    if (tierName === undefined) continue;
    for (const mode of ["row", "stack"] as const) {
      tier.value = tierName;
      layout.value = mode;
      await nextTick();
      if (current !== generation) return;
      if (fits(tierName, mode)) {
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
    layout.value = "stack";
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
  () => [props.text, props.hint, baseTier.value] as const,
  () => void reflow(),
);
</script>

<template>
  <div
    ref="root"
    class="ui-lamp"
    :class="[
      `ui-lamp--${tier}`,
      `ui-lamp--${layout}`,
      {
        'ui-lamp--no-bg': !showBackground,
        'ui-lamp--outer-border': outerBorder,
        'ui-lamp--overflow': overflow,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-layout="layout"
  >
    <div ref="inner" class="ui-lamp__inner">
      <span class="ui-lamp__block" aria-hidden="true" />
      <span ref="mainEl" class="ui-lamp__main">{{ text }}</span>
      <span ref="hintEl" class="ui-lamp__hint">{{ hint }}</span>
      <span v-if="overflow" class="ui-lamp__ellipsis" aria-hidden="true">…</span>
    </div>
  </div>
</template>

<style scoped>
.ui-lamp {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  color: var(--ui-lamp-color);
  user-select: none;
}

.ui-lamp--outer-border {
  border: 1px solid var(--ui-lamp-border);
}

.ui-lamp__inner {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
  padding-left: 12px;
  padding-right: var(--ui-lamp-pad-right);
  overflow: hidden;
  background: var(--ui-lamp-surface);
}

.ui-lamp--no-bg .ui-lamp__inner {
  background: transparent;
}

.ui-lamp__block {
  flex: none;
  width: var(--ui-lamp-block-w);
  height: var(--ui-lamp-block-h);
  background: var(--ui-lamp-color);
}

.ui-lamp__main {
  flex: none;
  margin-left: 8px;
  color: var(--sc-bright, #f4f6f8);
  font-size: var(--ui-lamp-fs);
  font-weight: 700;
  line-height: 1.05;
  white-space: nowrap;
}

.ui-lamp__hint {
  flex: none;
  margin-left: auto;
  padding-left: 8px;
  color: var(--ui-lamp-hint-color);
  font-size: var(--ui-lamp-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.ui-lamp--stack .ui-lamp__inner {
  flex-wrap: wrap;
  align-content: center;
}

.ui-lamp--stack .ui-lamp__hint {
  flex-basis: 100%;
  margin-left: 0;
  padding-left: 0;
  margin-top: 2px;
  text-align: left;
}

.ui-lamp__ellipsis {
  position: absolute;
  right: 2px;
  top: 50%;
  transform: translateY(-50%);
  padding-left: 0.15em;
  color: color-mix(in srgb, var(--sc-bright, #f4f6f8) 50%, var(--sc-background, #080808) 50%);
  font-size: var(--ui-lamp-fs);
  font-weight: 700;
  line-height: 1;
  background: var(--ui-lamp-surface);
  pointer-events: none;
}

.ui-lamp--no-bg .ui-lamp__ellipsis {
  background: transparent;
}
</style>
