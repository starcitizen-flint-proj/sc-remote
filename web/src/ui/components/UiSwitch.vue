<script setup lang="ts">
import { computed } from "vue";

import type { UnavailableReason } from "../buttonFeedback";
import UiIcon from "../icons/UiIcon.vue";
import { UI_TONES, type UiTone } from "../tokens";
import { useButtonVisual } from "../useButtonVisual";
import "./button.css";

export type SwitchState = "off" | "on" | "opening" | "closing";

/**
 * 通用输入组件 switch（UI_STYLE 3.2.2 / UI_SCHEMA 第 13 / 16 节）：
 * 外观随遥测状态变化，不做乐观翻转；仅发送与当前状态对应的 on / off 动作。
 */
const props = withDefaults(
  defineProps<{
    label?: string;
    color?: UiTone | null;
    orientation?: "auto" | "horizontal" | "vertical";
    state?: SwitchState;
    enabled?: boolean;
    disabled?: boolean;
    disabledReason?: UnavailableReason;
    unavailableReason?: UnavailableReason;
    outerBorder?: boolean;
  }>(),
  {
    label: "",
    color: null,
    orientation: "auto",
    state: "off",
    enabled: true,
    disabled: false,
    disabledReason: undefined,
    unavailableReason: undefined,
    outerBorder: false,
  },
);

const emit = defineEmits<{
  trigger: [payload: { direction: "on" | "off" }];
  unavailable: [reason: UnavailableReason];
}>();

const stateInfo = computed(() => {
  switch (props.state) {
    case "on":
      return { color: "Positive" as UiTone, icon: "shield", sub: "ON", spin: "" };
    case "opening":
      return { color: "Moderate" as UiTone, icon: "refresh-cw", sub: "BUSY", spin: "cw" };
    case "closing":
      return { color: "Moderate" as UiTone, icon: "refresh-ccw", sub: "BUSY", spin: "ccw" };
    default:
      return { color: "Critical" as UiTone, icon: "shield", sub: "OFF", spin: "" };
  }
});

const processState = computed(() => props.state === "opening" || props.state === "closing");
const effectiveDisabled = computed(
  () => !processState.value && (props.disabled || !props.enabled),
);

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.label,
  sub: () => stateInfo.value.sub,
  orientation: () => props.orientation,
  color: () => (props.color && UI_TONES.includes(props.color) ? props.color : null),
  stateColor: () => stateInfo.value.color,
  outerBorder: () => props.outerBorder,
  kind: "switch",
  hasIcon: () => true,
});

function handleClick(): void {
  if (processState.value) return;
  if (effectiveDisabled.value) {
    emit("unavailable", props.unavailableReason ?? props.disabledReason ?? "state");
    return;
  }
  emit("trigger", { direction: props.state === "on" ? "off" : "on" });
}
</script>

<template>
  <button
    ref="root"
    type="button"
    class="ui-btn ui-btn--switch"
    :class="[
      `ui-btn--${layout.tier}`,
      `ui-btn--${layout.orientation}`,
      `ui-btn--state-${state}`,
      {
        'ui-btn--outer-border': outerBorder,
        'ui-btn--disabled': effectiveDisabled,
        'ui-btn--spin-cw': stateInfo.spin === 'cw',
        'ui-btn--spin-ccw': stateInfo.spin === 'ccw',
      },
    ]"
    :style="styleVars"
    :data-tier="layout.tier"
    :data-orientation="layout.orientation"
    :data-state="state"
    @click="handleClick"
  >
    <span class="ui-btn__content">
      <span class="ui-btn__icon-wrap">
        <UiIcon class="ui-btn__icon-normal" :name="stateInfo.icon" :size="layout.iconSize" />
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
      >{{ stateInfo.sub }}</span>
      <span
        v-if="layout.orientation === 'vertical'"
        class="ui-btn__sub"
        :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
      >{{ stateInfo.sub }}</span>
    </span>
  </button>
</template>
