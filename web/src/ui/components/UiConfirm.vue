<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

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
 * 通用输入组件 confirm（UI_STYLE 3.2 / UI_SCHEMA 第 13-15 节）：
 * 首次点按进入确认窗口并倒计时，窗口内再次点按才发送固定动作；超时或外部取消不发送。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    icon?: string;
    color?: UiTone;
    orientation?: "auto" | "horizontal" | "vertical";
    confirmWindowMs?: number;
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
    confirmWindowMs: 3000,
    disabled: false,
    disabledReason: undefined,
    unavailableReason: undefined,
    sending: false,
    result: null,
    outerBorder: false,
  },
);

const emit = defineEmits<{
  trigger: [];
  unavailable: [reason: UnavailableReason];
}>();

const windowMs = computed(() =>
  Math.min(
    10000,
    Math.max(1, Number.isFinite(props.confirmWindowMs) ? Math.round(props.confirmWindowMs) : 3000),
  ),
);

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.label,
  sub: () => "CONF",
  orientation: () => props.orientation,
  color: () => (UI_TONES.includes(props.color) ? props.color : "Base"),
  outerBorder: () => props.outerBorder,
  kind: "normal",
});

const feedback = useActionResultFeedback(() => props.result);
const armed = ref(false);
const locking = ref(false);
const fadeBack = ref(false);
const endFade = ref(false);
const stop = ref(0);
let rafId: number | null = null;
let fadeTimer: ReturnType<typeof setTimeout> | null = null;

const rootStyle = computed(() => ({
  ...styleVars.value,
  "--ui-btn-stop": `${stop.value}%`,
}));

function clearTimers(): void {
  if (rafId !== null) {
    cancelRafTick(rafId);
    rafId = null;
  }
  if (fadeTimer !== null) {
    clearTimeout(fadeTimer);
    fadeTimer = null;
  }
}

function beginLockFade(mode: "confirm" | "cancel"): void {
  locking.value = true;
  fadeBack.value = mode === "confirm";
  endFade.value = mode === "cancel";
  clearTimers();
  fadeTimer = setTimeout(() => {
    fadeTimer = null;
    fadeBack.value = false;
    endFade.value = false;
    stop.value = 0;
    locking.value = false;
  }, 160);
}

function arm(): void {
  armed.value = true;
  clearTimers();
  fadeBack.value = false;
  endFade.value = false;
  stop.value = 100;
  const startedAt = performance.now();
  const tick = (now: number): void => {
    if (!armed.value) return;
    const remain = Math.max(0, 1 - (now - startedAt) / windowMs.value);
    stop.value = remain * 100;
    if (remain <= 0) {
      armed.value = false;
      stop.value = 0;
      beginLockFade("cancel");
      return;
    }
    rafId = rafTick(tick);
  };
  rafId = rafTick(tick);
}

function confirmSend(): void {
  armed.value = false;
  stop.value = 100;
  beginLockFade("confirm");
  emit("trigger");
}

function cancelConfirm(): void {
  if (!armed.value) return;
  armed.value = false;
  stop.value = 0;
  beginLockFade("cancel");
}

function handleClick(): void {
  if (locking.value) return;
  if (props.disabled) {
    if (armed.value) cancelConfirm();
    else emit("unavailable", props.unavailableReason ?? props.disabledReason ?? "state");
    return;
  }
  if (armed.value) confirmSend();
  else arm();
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) cancelConfirm();
  },
);

onBeforeUnmount(() => {
  armed.value = false;
  if (rafId !== null) cancelRafTick(rafId);
  if (fadeTimer !== null) clearTimeout(fadeTimer);
});
</script>

<template>
  <button
    ref="root"
    type="button"
    class="ui-btn ui-btn--type-confirm"
    :class="[
      `ui-btn--${layout.tier}`,
      `ui-btn--${layout.orientation}`,
      {
        'ui-btn--outer-border': outerBorder,
        'ui-btn--disabled': disabled && !armed,
        'ui-btn--armed': armed,
        'ui-btn--fade-back': fadeBack,
        'ui-btn--end-fade': endFade,
        'ui-btn--sending': sending,
        'ui-btn--result': feedback !== null,
      },
    ]"
    :style="rootStyle"
    :data-tier="layout.tier"
    :data-orientation="layout.orientation"
    :data-state="armed ? 'armed' : locking ? 'locking' : 'idle'"
    :aria-pressed="armed ? 'true' : 'false'"
    @click="handleClick"
  >
    <span class="ui-btn__fill" aria-hidden="true" />
    <span class="ui-btn__content">
      <span v-if="layout.iconVisible" class="ui-btn__icon-wrap">
        <UiIcon class="ui-btn__icon-normal" :name="icon" :size="layout.iconSize" />
        <UiIcon class="ui-btn__icon-confirm" name="pointer" :size="layout.iconSize" />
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
      >CONF</span>
      <span
        v-if="layout.orientation === 'vertical'"
        class="ui-btn__sub"
        :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
      >CONF</span>
    </span>
  </button>
</template>
