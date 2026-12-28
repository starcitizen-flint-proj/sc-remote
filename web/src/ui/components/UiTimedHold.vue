<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";

import {
  cancelRafTick,
  rafTick,
  resultIconName,
  type ActionFeedbackResult,
  type UnavailableReason,
  useActionResultFeedback,
} from "../buttonFeedback";
import UiIcon from "../icons/UiIcon.vue";
import { UI_TONES, type UiTone } from "../tokens";
import { useButtonVisual } from "../useButtonVisual";
import "./button.css";

/**
 * 通用输入组件 timed_hold（UI_STYLE 3.2 / UI_SCHEMA 第 13-14 节）：
 * 按下立即发送固定 hold_ms，随后进入等长冷却；覆盖层从左到右填满即冷却结束，再 160ms 恢复。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    icon?: string;
    color?: UiTone;
    orientation?: "auto" | "horizontal" | "vertical";
    holdMs?: number;
    disabled?: boolean;
    disabledReason?: UnavailableReason;
    unavailableReason?: UnavailableReason;
    sending?: boolean;
    result?: ActionFeedbackResult;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    icon: "circle",
    color: "Base",
    orientation: "auto",
    holdMs: 1000,
    disabled: false,
    disabledReason: undefined,
    unavailableReason: undefined,
    sending: false,
    result: null,
    outerBorder: false,
  },
);

const emit = defineEmits<{
  trigger: [payload: { holdMs: number }];
  unavailable: [reason: UnavailableReason];
}>();

const durationMs = computed(() =>
  Math.min(10000, Math.max(1, Number.isFinite(props.holdMs) ? Math.round(props.holdMs) : 1000)),
);

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.label,
  sub: () => "DELY",
  orientation: () => props.orientation,
  color: () => (UI_TONES.includes(props.color) ? props.color : "Base"),
  outerBorder: () => props.outerBorder,
  kind: "normal",
});

const feedback = useActionResultFeedback(() => props.result);
const running = ref(false);
const fadeBack = ref(false);
const stop = ref(0);
let rafId: number | null = null;
let fadeTimer: ReturnType<typeof setTimeout> | null = null;

const visualDisabled = computed(() => props.disabled && !running.value && !fadeBack.value);
const rootStyle = computed(() => ({
  ...styleVars.value,
  "--ui-btn-stop": `${stop.value}%`,
}));

function clearFadeTimer(): void {
  if (fadeTimer !== null) {
    clearTimeout(fadeTimer);
    fadeTimer = null;
  }
}

function finishCooldown(): void {
  running.value = false;
  fadeBack.value = true;
  stop.value = 100;
  clearFadeTimer();
  fadeTimer = setTimeout(() => {
    fadeTimer = null;
    fadeBack.value = false;
    stop.value = 0;
  }, 160);
}

function trigger(event?: Event): void {
  if (event && event.type === "click") return;
  if (running.value || props.disabled) return;
  if (fadeBack.value) {
    clearFadeTimer();
    fadeBack.value = false;
  }
  running.value = true;
  stop.value = 0;
  emit("trigger", { holdMs: durationMs.value });
  const startedAt = performance.now();
  const tick = (now: number): void => {
    if (!running.value) return;
    const p = Math.min(1, (now - startedAt) / durationMs.value);
    stop.value = p * 100;
    if (p >= 1) {
      finishCooldown();
      return;
    }
    rafId = rafTick(tick);
  };
  rafId = rafTick(tick);
}

function handleClick(event: MouseEvent): void {
  event.preventDefault();
  if (props.disabled && !running.value && !fadeBack.value) {
    emit("unavailable", props.unavailableReason ?? props.disabledReason ?? "state");
  }
}

onBeforeUnmount(() => {
  if (rafId !== null) cancelRafTick(rafId);
  clearFadeTimer();
  running.value = false;
});
</script>

<template>
  <button
    ref="root"
    type="button"
    class="ui-btn ui-btn--type-timed_hold"
    :class="[
      `ui-btn--${layout.tier}`,
      `ui-btn--${layout.orientation}`,
      {
        'ui-btn--outer-border': outerBorder,
        'ui-btn--disabled': visualDisabled,
        'ui-btn--running': running,
        'ui-btn--fade-back': fadeBack,
        'ui-btn--sending': sending,
        'ui-btn--result': feedback !== null,
      },
    ]"
    :style="rootStyle"
    :data-tier="layout.tier"
    :data-orientation="layout.orientation"
    :data-state="running ? 'running' : fadeBack ? 'fading' : 'idle'"
    @pointerdown="trigger"
    @click="handleClick"
  >
    <span class="ui-btn__fill" aria-hidden="true" />
    <span class="ui-btn__content">
      <span v-if="layout.iconVisible" class="ui-btn__icon-wrap">
        <UiIcon class="ui-btn__icon-normal" :name="icon" :size="layout.iconSize" />
        <UiIcon
          v-if="feedback"
          class="ui-btn__icon-result"
          :name="resultIconName(feedback)"
          :size="layout.iconSize"
        />
      </span>
      <span class="ui-btn__main">
        <span
          class="ui-btn__label"
          :class="{ 'ui-btn__label--clamp': layout.truncated }"
        >{{ label }}</span>
      </span>
      <span
        v-if="layout.orientation === 'horizontal'"
        class="ui-btn__sub"
        :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
      >DELY</span>
      <span
        v-if="layout.orientation === 'vertical'"
        class="ui-btn__sub"
        :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
      >DELY</span>
    </span>
  </button>
</template>
