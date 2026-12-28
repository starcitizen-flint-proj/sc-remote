<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { resolveDisplayTier, TEXT_TIERS } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";

/**
 * 通用显示组件 text（UI_STYLE 3.10）：
 * 只读文本，顶部左对齐、自动换行；支持自动降尺寸 / 锁定尺寸与手动滚动条 / 自动滚动。
 */
const props = withDefaults(
  defineProps<{
    text?: string;
    color?: UiTone;
    scale?: "auto" | "lock";
    scroll?: "manual" | "auto";
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    text: "",
    color: "Bright",
    scale: "auto",
    scroll: "auto",
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);
const height = ref(0);
const tier = computed(() => resolveDisplayTier(height.value));
const tokens = computed(() => TEXT_TIERS[tier.value]);

const fontSize = ref(TEXT_TIERS.small.fontSize);
const isOverflowing = ref(false);
const overflowHeight = ref(0);
const offsetY = ref(0);
const paused = ref(false);

const isEmpty = computed(() => props.text.length === 0);
const manualScroll = computed(
  () => props.scroll === "manual" && isOverflowing.value && !isEmpty.value,
);
const autoScroll = computed(
  () => props.scroll === "auto" && isOverflowing.value && !isEmpty.value,
);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-text-color": uiToneCssValue(props.color),
  "--ui-text-empty-color": `color-mix(in srgb, ${uiToneCssValue(props.color)} 50%, var(--sc-background, #080808) 50%)`,
  "--ui-text-fs": `${fontSize.value}px`,
  "--ui-text-pad-y": `${tokens.value.padY}px`,
  "--ui-text-pad-x": `${tokens.value.padX}px`,
  "--ui-text-surface": UI_SURFACE_BACKGROUND,
  "--ui-text-border": UI_OUTER_BORDER_COLOR,
  "--ui-text-thumb": `color-mix(in srgb, ${uiToneCssValue(props.color)} 50%, var(--sc-background, #080808) 50%)`,
}));

const contentStyle = computed<Record<string, string>>(() => {
  if (!autoScroll.value) return {} as Record<string, string>;
  const moveMs = (overflowHeight.value / 24) * 1000;
  const totalMs = moveMs + 1800;
  return {
    "--ui-text-scroll-distance": `${overflowHeight.value}px`,
    "--ui-text-scroll-total": `${totalMs}ms`,
    transform: `translateY(${-offsetY.value}px)`,
  };
});

let resizeObserver: ResizeObserver | null = null;
let rafId = 0;
let lastFrame = 0;
let phase: "top" | "moving" | "bottom" = "top";
let phaseElapsed = 0;
let resumeTimer = 0;
let generation = 0;

function measureRoot(): void {
  const rect = root.value?.getBoundingClientRect();
  height.value = rect?.height ?? 0;
}

function measureOverflow(): void {
  const innerEl = inner.value;
  const contentEl = content.value;
  if (!innerEl || !contentEl || isEmpty.value) {
    isOverflowing.value = false;
    overflowHeight.value = 0;
    return;
  }
  const overflow = Math.max(0, contentEl.scrollHeight - innerEl.clientHeight);
  isOverflowing.value = overflow > 0.5;
  overflowHeight.value = overflow;
}

function stopAnimation(): void {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  lastFrame = 0;
}

function resetAnimation(): void {
  stopAnimation();
  phase = "top";
  phaseElapsed = 0;
  offsetY.value = 0;
}

function tick(now: number): void {
  if (!autoScroll.value) {
    stopAnimation();
    return;
  }
  if (paused.value) {
    lastFrame = now;
    rafId = requestAnimationFrame(tick);
    return;
  }
  if (lastFrame === 0) lastFrame = now;
  const delta = Math.min(250, now - lastFrame);
  lastFrame = now;

  if (phase === "top") {
    phaseElapsed += delta;
    if (phaseElapsed >= 900) {
      phase = "moving";
      phaseElapsed = 0;
    }
  } else if (phase === "moving") {
    phaseElapsed += delta;
    const next = Math.min(overflowHeight.value, (phaseElapsed / 1000) * 24);
    offsetY.value = next;
    if (next >= overflowHeight.value) {
      phase = "bottom";
      phaseElapsed = 0;
    }
  } else {
    phaseElapsed += delta;
    if (phaseElapsed >= 900) {
      phase = "top";
      phaseElapsed = 0;
      offsetY.value = 0;
    }
  }
  rafId = requestAnimationFrame(tick);
}

function startAnimation(): void {
  if (rafId !== 0) return;
  if (typeof requestAnimationFrame === "undefined") return;
  phaseElapsed = 0;
  lastFrame = 0;
  rafId = requestAnimationFrame(tick);
}

async function reflow(): Promise<void> {
  const current = ++generation;
  fontSize.value = tokens.value.fontSize;
  await nextTick();
  if (current !== generation) return;

  const innerEl = inner.value;
  const contentEl = content.value;
  if (innerEl && contentEl && !isEmpty.value && props.scale === "auto") {
    let size = tokens.value.fontSize;
    while (size > 12 && contentEl.scrollHeight > innerEl.clientHeight + 0.5) {
      size -= 1;
      fontSize.value = size;
      await nextTick();
      if (current !== generation) return;
    }
  }
  measureOverflow();
  resetAnimation();
  if (autoScroll.value) startAnimation();
}

function beginPause(): void {
  if (!autoScroll.value) return;
  paused.value = true;
  if (resumeTimer !== 0) {
    window.clearTimeout(resumeTimer);
    resumeTimer = 0;
  }
}

function endPauseSoon(): void {
  if (!autoScroll.value) return;
  if (resumeTimer !== 0) window.clearTimeout(resumeTimer);
  resumeTimer = window.setTimeout(() => {
    resumeTimer = 0;
    paused.value = false;
  }, 900);
}

onMounted(() => {
  measureRoot();
  const el = root.value;
  if (el !== null && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      measureRoot();
      void reflow();
    });
    resizeObserver.observe(el);
  }
  void reflow();
  if (typeof document !== "undefined" && "fonts" in document) {
    void document.fonts.ready.then(() => {
      void reflow();
    });
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  stopAnimation();
  if (resumeTimer !== 0) window.clearTimeout(resumeTimer);
});

watch(
  () => [props.text, props.scale, props.scroll, tier.value] as const,
  () => {
    void reflow();
  },
);

watch(autoScroll, (enabled) => {
  if (enabled) startAnimation();
  else stopAnimation();
});
</script>

<template>
  <div
    ref="root"
    class="ui-text"
    :class="[
      `ui-text--${tier}`,
      {
        'ui-text--no-bg': !showBackground,
        'ui-text--outer-border': outerBorder,
        'ui-text--manual-scroll': manualScroll,
        'ui-text--auto-scroll': autoScroll,
        'ui-text--paused': paused,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
  >
    <div
      ref="inner"
      class="ui-text__inner"
      @pointerdown="beginPause"
      @pointerup="endPauseSoon"
      @pointercancel="endPauseSoon"
      @pointerleave="endPauseSoon"
      @touchstart="beginPause"
      @touchend="endPauseSoon"
      @touchcancel="endPauseSoon"
      @wheel="beginPause(); endPauseSoon()"
    >
      <div v-if="isEmpty" class="ui-text__empty" aria-hidden="true">&lt;EMPTY&gt;</div>
      <p
        v-else
        ref="content"
        class="ui-text__content"
        :style="contentStyle"
      >
        {{ text }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.ui-text {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  color: var(--ui-text-color);
  user-select: none;
}

.ui-text--outer-border {
  border: 1px solid var(--ui-text-border);
}

.ui-text__inner {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: var(--ui-text-pad-y) var(--ui-text-pad-x);
  overflow: hidden;
  background: var(--ui-text-surface);
}

.ui-text--no-bg .ui-text__inner {
  background: transparent;
}

.ui-text--manual-scroll .ui-text__inner {
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--ui-text-thumb) transparent;
}

.ui-text--manual-scroll .ui-text__inner::-webkit-scrollbar {
  width: 6px;
}

.ui-text--manual-scroll .ui-text__inner::-webkit-scrollbar-track {
  background: transparent;
}

.ui-text--manual-scroll .ui-text__inner::-webkit-scrollbar-thumb {
  background: var(--ui-text-thumb);
}

.ui-text__content {
  margin: 0;
  color: inherit;
  font-size: var(--ui-text-fs);
  font-weight: 400;
  line-height: 1.4;
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  word-break: normal;
  will-change: transform;
}

.ui-text__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--ui-text-empty-color);
  font-size: var(--ui-text-fs);
  font-weight: 400;
  line-height: 1.4;
  white-space: nowrap;
}
</style>
