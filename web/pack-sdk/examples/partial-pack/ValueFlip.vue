<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";

import type { PocPackSettings, ValueFlipModel } from "./pack-types";

const props = defineProps<{
  model: ValueFlipModel;
  settings: PocPackSettings;
  assets: Readonly<Record<string, string>>;
}>();

const injected = inject<{ readonly value: string } | null>("poc-host-context", null);
const mounted = ref(false);
const flipKey = ref(0);
const previous = ref(props.model.valueText);

watch(
  () => props.model.valueText,
  (next) => {
    if (next !== previous.value) {
      previous.value = next;
      flipKey.value += 1;
    }
  },
);

const chars = computed(() => Array.from(props.model.valueText));
const lampCss = computed(() => {
  if (props.model.lampColor === null) return null;
  const slot = props.model.lampColor
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Za-z])(\d)/g, "$1-$2")
    .toLowerCase();
  return `var(--sc-${slot}, var(--sc-base, #b3e5fc))`;
});
const rootStyle = computed(() => ({
  "--poc-glow": String(props.settings.glow),
  "--poc-accent": props.settings.accent,
  "--poc-flip-duration": `${0.4 / Math.max(props.settings.flipSpeed, 0.05)}s`,
}));

const lifecycle = (): Record<string, number> | null => {
  const target = globalThis as unknown as { __POC_LIFECYCLE__?: Record<string, number> };
  return target.__POC_LIFECYCLE__ ?? null;
};

onMounted(() => {
  mounted.value = true;
  const counters = lifecycle();
  if (counters !== undefined) counters.mounted = (counters.mounted ?? 0) + 1;
});

onBeforeUnmount(() => {
  const counters = lifecycle();
  if (counters !== undefined) counters.unmounted = (counters.unmounted ?? 0) + 1;
});
</script>

<template>
  <div
    class="poc-value"
    :class="{
      'poc-value--no-bg': !model.showBackground,
      'poc-value--border': model.outerBorder,
      'poc-value--invalid': !model.valid,
      'poc-value--scanlines': settings.scanlines,
    }"
    :data-valid="String(model.valid)"
    :data-stale="String(model.stale)"
    :data-font="settings.font"
    :data-glow="settings.glow"
    :data-accent="settings.accent"
    :data-injected="injected?.value ?? 'missing'"
    :data-mounted="String(mounted)"
    :style="rootStyle"
  >
    <div class="poc-value__frame">
      <span v-if="model.label" class="poc-value__label">{{ model.label }}</span>
      <span class="poc-value__digits" :key="flipKey" aria-live="polite">
        <span
          v-for="(char, index) in chars"
          :key="`${index}-${char}`"
          class="poc-value__cell"
          :class="{ 'poc-value__cell--symbol': !/[0-9]/.test(char) }"
          >{{ char }}</span
        >
      </span>
      <span v-if="model.valid && model.unit" class="poc-value__unit">{{ model.unit }}</span>
      <span v-if="lampCss" class="poc-value__lamp" :style="{ background: lampCss }" />
      <span v-if="!model.valid" class="poc-value__missing">无有效数据</span>
      <img
        v-if="assets['assets/emblem.svg']"
        class="poc-value__emblem"
        :src="assets['assets/emblem.svg']"
        alt=""
        aria-hidden="true"
      />
    </div>
  </div>
</template>

<style scoped>
.poc-value {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 3px;
  color: var(--sc-bright, #f4f6f8);
  font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
}

.poc-value--border {
  border: 1px solid var(--sc-base, #b3e5fc);
}

.poc-value__frame {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 0.6em;
  width: 100%;
  height: 100%;
  padding: 6px 12px;
  box-sizing: border-box;
  overflow: hidden;
  background:
    linear-gradient(rgba(8, 8, 8, 0.72), rgba(8, 8, 8, 0.72)),
    url("./assets/texture.png?no-inline");
  box-shadow: inset 0 0 calc(var(--poc-glow) * 24px) var(--poc-accent);
}

.poc-value--no-bg .poc-value__frame {
  background: transparent;
}

.poc-value--scanlines .poc-value__frame::after {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent 0 3px,
    rgba(255, 255, 255, 0.06) 3px 4px
  );
  content: "";
  pointer-events: none;
}

.poc-value__label {
  overflow: hidden;
  color: var(--sc-base, #b3e5fc);
  font-size: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.poc-value__digits {
  display: inline-flex;
  gap: 2px;
  color: var(--sc-bright, #f4f6f8);
  font-family: "partial-pack-flip", "DejaVu Sans Mono", monospace;
  font-size: 30px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.poc-value[data-font="system"] .poc-value__digits {
  font-family: "DejaVu Sans Mono", Consolas, monospace;
}

.poc-value__cell {
  display: inline-flex;
  min-width: 0.72em;
  justify-content: center;
  padding: 2px 3px;
  border: 1px solid color-mix(in srgb, var(--poc-accent) 55%, transparent);
  border-radius: 3px;
  background: color-mix(in srgb, var(--poc-accent) 18%, #080808);
  box-shadow: 0 0 8px color-mix(in srgb, var(--poc-accent) calc(var(--poc-glow) * 100%), transparent);
  animation: flip-in var(--poc-flip-duration, 0.4s) ease-out both;
}

.poc-value__cell--symbol {
  min-width: 0.35em;
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.poc-value--invalid .poc-value__digits {
  color: color-mix(in srgb, var(--sc-bright, #f4f6f8) 50%, transparent);
}

.poc-value__unit {
  color: var(--sc-base, #b3e5fc);
  font-size: 18px;
}

.poc-value__lamp {
  width: 8px;
  height: calc(100% - 12px);
  border-radius: 1px;
}

.poc-value__missing {
  position: absolute;
  right: 8px;
  bottom: 2px;
  color: color-mix(in srgb, var(--sc-base, #b3e5fc) 70%, transparent);
  font-size: 10px;
}

.poc-value--invalid .poc-value__missing {
  color: color-mix(in srgb, var(--sc-bright, #f4f6f8) 70%, transparent);
}

.poc-value__emblem {
  width: 20px;
  height: 20px;
  filter: invert(82%) sepia(13%) saturate(460%) hue-rotate(173deg);
  opacity: 0.85;
}
</style>
