<script setup lang="ts">
import { computed, onMounted, shallowRef, watch, type Component } from "vue";

import { hostRuntime, type ConfirmViewModel, type PocPackSettings } from "./pack-types";

const props = defineProps<{
  model: ConfirmViewModel;
  settings: PocPackSettings;
  assets: Readonly<Record<string, string>>;
}>();

const iconComponent = shallowRef<Component | null>(null);
let iconToken = 0;

async function loadIcon(): Promise<void> {
  const token = ++iconToken;
  try {
    const loaded = await hostRuntime().icons.load(props.model.icon);
    if (token === iconToken) iconComponent.value = loaded;
  } catch {
    if (token === iconToken) iconComponent.value = null;
  }
}

watch(() => props.model.icon, () => void loadIcon(), { immediate: true });
onMounted(() => void loadIcon());

const rootStyle = computed(() => ({
  "--poc-glow": String(props.settings.glow),
  "--poc-accent": props.settings.accent,
  "--poc-flip-duration": `${0.4 / Math.max(props.settings.flipSpeed, 0.05)}s`,
}));

const statusText = computed(() => {
  if (props.model.disabled) return props.model.disabledReason ?? "当前状态不可操作";
  if (props.model.result === "success") return "已发送";
  if (props.model.result === "error") return "发送失败";
  if (props.model.result === "unknown") return "结果未知";
  if (props.model.phase === "confirming") return "再次按下以确认";
  if (props.model.phase === "sending") return "发送中";
  if (props.model.phase === "cooldown") return "冷却中";
  return "待命";
});

const phaseLabel = computed(() => {
  switch (props.model.phase) {
    case "confirming":
      return `CONFIRM ${Math.round(props.model.progress * 100)}%`;
    case "sending":
      return "SENDING";
    case "cooldown":
      return `COOLDOWN ${Math.round(props.model.progress * 100)}%`;
    default:
      return "ARMED";
  }
});
</script>

<template>
  <button
    v-bind="model.events"
    type="button"
    class="poc-confirm"
    :class="{
      'poc-confirm--disabled': model.disabled,
      'poc-confirm--confirming': model.phase === 'confirming',
      'poc-confirm--flash': model.result === 'success',
      'poc-confirm--no-bg': !model.showBackground,
      'poc-confirm--border': model.outerBorder,
      'poc-confirm--scanlines': settings.scanlines,
    }"
    :aria-disabled="String(model.disabled)"
    :data-phase="model.phase"
    :data-disabled="String(model.disabled)"
    :data-result="model.result ?? ''"
    :data-progress="model.progress.toFixed(2)"
    :data-glow="settings.glow"
    :style="rootStyle"
  >
    <span class="poc-confirm__beam" :style="{ width: `${Math.round(model.progress * 100)}%` }" />
    <span class="poc-confirm__icon" aria-hidden="true">
      <component :is="iconComponent" v-if="iconComponent" :size="24" :stroke-width="2" />
    </span>
    <span class="poc-confirm__text">
      <span class="poc-confirm__label">{{ model.label }}</span>
      <span class="poc-confirm__phase">{{ phaseLabel }}</span>
    </span>
    <span class="poc-confirm__status" :title="statusText">{{ statusText }}</span>
    <img
      v-if="assets['assets/emblem.svg']"
      class="poc-confirm__badge"
      :src="assets['assets/emblem.svg']"
      alt=""
      aria-hidden="true"
    />
    <svg
      v-if="model.phase === 'confirming'"
      class="poc-confirm__ring"
      viewBox="0 0 36 36"
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="15" />
    </svg>
  </button>
</template>

<style scoped>
.poc-confirm {
  position: relative;
  display: flex;
  box-sizing: border-box;
  width: 100%;
  min-height: 56px;
  align-items: center;
  gap: 12px;
  padding: 6px 14px;
  overflow: hidden;
  border: none;
  border-radius: 2px;
  background: color-mix(in srgb, var(--sc-base, #b3e5fc) 18%, #080808);
  color: var(--sc-bright, #f4f6f8);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.poc-confirm--border {
  outline: 1px solid color-mix(in srgb, var(--sc-base, #b3e5fc) 45%, #080808);
  outline-offset: -1px;
}

.poc-confirm--no-bg {
  background: transparent;
}

.poc-confirm--scanlines::before {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent 0 3px,
    rgba(255, 255, 255, 0.05) 3px 4px
  );
  content: "";
  pointer-events: none;
}

.poc-confirm:focus-visible {
  outline: 2px solid var(--poc-accent);
  outline-offset: 2px;
}

.poc-confirm__beam {
  position: absolute;
  inset: 0 auto 0 0;
  background: color-mix(in srgb, var(--poc-accent) 42%, transparent);
  transition: width 80ms linear;
}

.poc-confirm__icon,
.poc-confirm__text,
.poc-confirm__status,
.poc-confirm__badge,
.poc-confirm__ring {
  position: relative;
  z-index: 1;
}

.poc-confirm__icon {
  display: inline-flex;
  color: var(--poc-accent);
  filter: drop-shadow(0 0 calc(var(--poc-glow) * 12px) var(--poc-accent));
}

.poc-confirm__text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.poc-confirm__label {
  overflow: hidden;
  font-size: 18px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.poc-confirm__phase {
  color: color-mix(in srgb, var(--sc-base, #b3e5fc) 80%, #080808);
  font-family: "DejaVu Sans Mono", monospace;
  font-size: 11px;
  letter-spacing: 0.08em;
}

.poc-confirm__status {
  max-width: 40%;
  overflow: hidden;
  color: color-mix(in srgb, var(--sc-base, #b3e5fc) 85%, #080808);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.poc-confirm__badge {
  width: 18px;
  height: 18px;
  flex: none;
  filter: invert(84%) sepia(15%) saturate(550%) hue-rotate(170deg);
  opacity: 0.75;
}

.poc-confirm__ring {
  position: absolute;
  right: 8px;
  width: 32px;
  height: 32px;
  animation: spin 1.1s linear infinite;
}

.poc-confirm__ring circle {
  fill: none;
  stroke: var(--poc-accent);
  stroke-width: 3;
  stroke-dasharray: 48 48;
  stroke-linecap: round;
}

.poc-confirm--confirming {
  background: color-mix(in srgb, var(--poc-accent) 30%, #080808);
}

.poc-confirm--flash {
  animation: flash var(--poc-flip-duration, 0.4s) ease-out both;
}

.poc-confirm--disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
</style>
