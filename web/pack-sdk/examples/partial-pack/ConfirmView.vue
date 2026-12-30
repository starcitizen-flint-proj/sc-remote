<script setup lang="ts">
import { computed, shallowRef, watch, type Component } from "vue";

import {
  hostRuntime,
  type ConfirmViewModel,
  type InputFeedbackResult,
  type PartialPackSettings,
} from "./pack-types";

const props = defineProps<{
  model: ConfirmViewModel;
  settings: PartialPackSettings;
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

const rootStyle = computed(() => ({
  "--poc-glow": String(props.settings.glow),
  "--poc-accent": props.settings.accent,
  "--poc-speed": `${props.settings.flipSpeed}s`,
}));

const REASON_TEXT: Record<string, string> = {
  permission: "需要控制权限",
  connection: "遥测连接未建立",
  state: "当前状态不可操作",
};

const resultText = (result: InputFeedbackResult): string | null => {
  if (result === "success") return "已发送";
  if (result === "error") return "发送失败";
  if (result === "unknown") return "结果未知";
  return null;
};

const statusText = computed(() => {
  if (props.model.disabled) {
    return REASON_TEXT[props.model.disabledReason ?? "state"] ?? "当前状态不可操作";
  }
  if (props.model.result !== null) return resultText(props.model.result) ?? "待命";
  if (props.model.armed) return "再次按下确认";
  if (props.model.locking) return "请稍候";
  if (props.model.sending) return "发送中";
  return "待命";
});

const phaseText = computed(() => {
  if (props.model.armed) return `CONFIRM ${Math.round(props.model.progress)}%`;
  if (props.model.locking) return props.model.fadeBack ? "LOCKED" : "CANCELLED";
  if (props.model.sending) return "SENDING";
  return "ARMED";
});

const stateLabel = computed(() => {
  if (props.model.armed) return "armed";
  if (props.model.locking) return "locking";
  return "idle";
});
</script>

<template>
  <button
    v-bind="model.events"
    type="button"
    class="poc-confirm"
    :class="{
      'poc-confirm--disabled': model.disabled && !model.armed,
      'poc-confirm--armed': model.armed,
      'poc-confirm--fade-back': model.fadeBack,
      'poc-confirm--end-fade': model.endFade,
      'poc-confirm--sending': model.sending,
      'poc-confirm--scanlines': settings.scanlines,
      'poc-confirm--border': model.outerBorder,
    }"
    :style="rootStyle"
    :data-state="stateLabel"
    :data-armed="String(model.armed)"
    :data-locking="String(model.locking)"
    :data-progress="String(Math.round(model.progress))"
    :data-glow="String(settings.glow)"
    :data-accent="settings.accent"
    :data-disabled="String(model.disabled)"
  >
    <span class="poc-confirm__beam" :style="{ width: `${Math.max(0, Math.min(100, model.progress))}%` }" />
    <span class="poc-confirm__icon" aria-hidden="true">
      <component :is="iconComponent" v-if="iconComponent" :size="22" :stroke-width="2" />
    </span>
    <span class="poc-confirm__text">
      <span class="poc-confirm__label">{{ model.label }}</span>
      <span class="poc-confirm__phase">{{ phaseText }}</span>
    </span>
    <span class="poc-confirm__status">{{ statusText }}</span>
    <img
      v-if="assets['assets/emblem.svg']"
      class="poc-confirm__emblem"
      :src="assets['assets/emblem.svg']"
      alt=""
      aria-hidden="true"
    />
  </button>
</template>

<style scoped>
.poc-confirm {
  position: relative;
  display: flex;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 20px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  overflow: hidden;
  border: none;
  border-radius: 0;
  background: color-mix(in srgb, var(--sc-base, #b3e5fc) 18%, var(--sc-background, #080808));
  color: var(--sc-bright, #e8edf2);
  font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  text-align: left;
  cursor: pointer;
}

.poc-confirm--border {
  outline: 1px solid color-mix(in srgb, var(--sc-base, #b3e5fc) 45%, var(--sc-background, #080808));
  outline-offset: -1px;
}

.poc-confirm--scanlines::before {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(0deg, transparent 0 3px, rgb(255 255 255 / 5%) 3px 4px);
  content: "";
  pointer-events: none;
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
.poc-confirm__emblem {
  position: relative;
  z-index: 1;
}

.poc-confirm__icon {
  display: inline-flex;
  color: var(--poc-accent);
  filter: drop-shadow(0 0 calc(var(--poc-glow) * 10px) var(--poc-accent));
}

.poc-confirm__text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
}

.poc-confirm__label {
  overflow: hidden;
  font-size: 16px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.poc-confirm__phase {
  color: color-mix(in srgb, var(--sc-base, #b3e5fc) 80%, var(--sc-background, #080808));
  font-family: "DejaVu Sans Mono", monospace;
  font-size: 10px;
  letter-spacing: 0.06em;
}

.poc-confirm__status {
  max-width: 42%;
  overflow: hidden;
  color: color-mix(in srgb, var(--sc-base, #b3e5fc) 86%, var(--sc-background, #080808));
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.poc-confirm__emblem {
  width: 18px;
  height: 18px;
  flex: none;
  opacity: 0.78;
}

.poc-confirm--armed {
  background: color-mix(in srgb, var(--poc-accent) 30%, var(--sc-background, #080808));
}

.poc-confirm--fade-back {
  transition: background-color 160ms ease-out;
}

.poc-confirm--disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.poc-confirm--sending .poc-confirm__icon {
  color: color-mix(in srgb, var(--poc-accent) 50%, var(--sc-background, #080808));
}
</style>
