<script setup lang="ts">
import { computed } from "vue";

import type { HoldViewModel } from "../../api/types";
import { resultIconName } from "../../../ui/buttonFeedback";
import UiIcon from "../../../ui/icons/UiIcon.vue";
import { useButtonVisual } from "../../../ui/useButtonVisual";
import "../../../ui/components/button.css";

const props = defineProps<{ model: HoldViewModel }>();

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.model.label,
  sub: () => "HOLD",
  orientation: () => props.model.orientation,
  color: () => props.model.color,
  outerBorder: () => props.model.outerBorder,
  kind: "normal",
});

const resultIcon = computed(() =>
  props.model.result === null ? null : resultIconName(props.model.result),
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
      'ui-btn--outer-border': model.outerBorder,
      'ui-btn--disabled': model.disabled,
      'ui-btn--holding': model.holding,
      'ui-btn--sending': model.sending,
      'ui-btn--result': model.result !== null,
    },
  ]"
  :style="styleVars"
  :data-tier="layout.tier"
  :data-orientation="layout.orientation"
  v-bind="model.events"
>
  <span class="ui-btn__content">
    <span v-if="layout.iconVisible" class="ui-btn__icon-wrap">
      <UiIcon class="ui-btn__icon-normal" :name="model.icon" :size="layout.iconSize" />
      <UiIcon class="ui-btn__icon-loader" name="refresh-cw" :size="layout.iconSize" />
      <UiIcon
        v-if="resultIcon"
        class="ui-btn__icon-result"
        :name="resultIcon"
        :size="layout.iconSize"
      />
    </span>
    <span class="ui-btn__main">
      <span
        class="ui-btn__label"
        :class="{ 'ui-btn__label--clamp': layout.truncated }"
      >{{ model.label }}</span>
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
