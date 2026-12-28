<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import {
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
 * 通用输入组件 hold（UI_STYLE 3.2 / UI_SCHEMA 第 13-15 节）：
 * 按住计时，松开发送实际按住时长（上限 10000ms）；指针移出或取消仅恢复不发送。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    icon?: string;
    color?: UiTone;
    orientation?: "auto" | "horizontal" | "vertical";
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

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.label,
  sub: () => "HOLD",
  orientation: () => props.orientation,
  color: () => (UI_TONES.includes(props.color) ? props.color : "Base"),
  outerBorder: () => props.outerBorder,
  kind: "normal",
});

const feedback = useActionResultFeedback(() => props.result);
const holding = ref(false);
let startedAt = 0;

function startHold(event: PointerEvent): void {
  if (props.disabled) return;
  if (event.button !== undefined && event.button !== 0) return;
  holding.value = true;
  startedAt = performance.now();
}

function cancelHold(): void {
  holding.value = false;
}

function releaseHold(): void {
  if (!holding.value) return;
  holding.value = false;
  const elapsed = Math.round(performance.now() - startedAt);
  const holdMs = Math.max(1, Math.min(10000, elapsed));
  emit("trigger", { holdMs });
}

function handleClick(): void {
  if (props.disabled) {
    emit("unavailable", props.unavailableReason ?? props.disabledReason ?? "state");
  }
}

onMounted(() => {
  window.addEventListener("pointerup", releaseHold);
  window.addEventListener("pointercancel", cancelHold);
});

onBeforeUnmount(() => {
  window.removeEventListener("pointerup", releaseHold);
  window.removeEventListener("pointercancel", cancelHold);
});

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) cancelHold();
  },
);
</script>

<template>
  <button
    ref="root"
    type="button"
    class="ui-btn ui-btn--type-hold"
    :class="[
      `ui-btn--${layout.tier}`,
      `ui-btn--${layout.orientation}`,
      {
        'ui-btn--outer-border': outerBorder,
        'ui-btn--disabled': disabled,
        'ui-btn--holding': holding,
        'ui-btn--sending': sending,
        'ui-btn--result': feedback !== null,
      },
    ]"
    :style="styleVars"
    :data-tier="layout.tier"
    :data-orientation="layout.orientation"
    @pointerdown="startHold"
    @pointerleave="cancelHold"
    @pointercancel="cancelHold"
    @blur="cancelHold"
    @click="handleClick"
  >
    <span class="ui-btn__content">
      <span v-if="layout.iconVisible" class="ui-btn__icon-wrap">
        <UiIcon class="ui-btn__icon-normal" :name="icon" :size="layout.iconSize" />
        <UiIcon class="ui-btn__icon-loader" name="refresh-cw" :size="layout.iconSize" />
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
      >HOLD</span>
      <span
        v-if="layout.orientation === 'vertical'"
        class="ui-btn__sub"
        :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
      >HOLD</span>
    </span>
  </button>
</template>
