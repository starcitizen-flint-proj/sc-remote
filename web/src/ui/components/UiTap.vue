<script setup lang="ts">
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
 * 通用输入组件 tap（UI_STYLE 3.2 / UI_SCHEMA 第 13-15 节）：
 * 点按发送单个固定动作；支持状态覆盖后的 label / icon / color / 可用性。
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
  trigger: [];
  unavailable: [reason: UnavailableReason];
}>();

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.label,
  sub: () => "",
  orientation: () => props.orientation,
  color: () => (UI_TONES.includes(props.color) ? props.color : "Base"),
  outerBorder: () => props.outerBorder,
  kind: "normal",
});

const feedback = useActionResultFeedback(() => props.result);

function handleClick(): void {
  if (props.disabled) {
    emit("unavailable", props.unavailableReason ?? props.disabledReason ?? "state");
    return;
  }
  emit("trigger");
}
</script>

<template>
  <button
    ref="root"
    type="button"
    class="ui-btn"
    :class="[
      `ui-btn--${layout.tier}`,
      `ui-btn--${layout.orientation}`,
      {
        'ui-btn--outer-border': outerBorder,
        'ui-btn--disabled': disabled,
        'ui-btn--sending': sending,
        'ui-btn--result': feedback !== null,
      },
    ]"
    :style="styleVars"
    :data-tier="layout.tier"
    :data-orientation="layout.orientation"
    @click="handleClick"
  >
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
        v-if="layout.orientation === 'horizontal' && layout.subVisible"
        class="ui-btn__sub"
      />
      <span
        v-if="layout.orientation === 'vertical'"
        class="ui-btn__sub ui-btn__sub--hidden"
      />
    </span>
  </button>
</template>
