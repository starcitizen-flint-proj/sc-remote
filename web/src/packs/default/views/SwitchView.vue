<script setup lang="ts">
import { computed } from "vue";

import type { SwitchViewModel } from "../../api/types";
import UiIcon from "../../../ui/icons/UiIcon.vue";
import { useButtonVisual } from "../../../ui/useButtonVisual";
import "../../../ui/components/button.css";

const props = defineProps<{ model: SwitchViewModel }>();

const processState = computed(
  () => props.model.state === "opening" || props.model.state === "closing",
);
const effectiveDisabled = computed(() => !processState.value && props.model.disabled);

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.model.label,
  sub: () => props.model.stateInfo.sub,
  orientation: () => props.model.orientation,
  color: () => props.model.color,
  stateColor: () => props.model.stateInfo.tone,
  outerBorder: () => props.model.outerBorder,
  kind: "switch",
  hasIcon: () => true,
});
</script>

<template>
<button
  ref="root"
  type="button"
  class="ui-btn ui-btn--switch"
  :class="[
    `ui-btn--${layout.tier}`,
    `ui-btn--${layout.orientation}`,
    `ui-btn--state-${model.state}`,
    {
      'ui-btn--outer-border': model.outerBorder,
      'ui-btn--disabled': effectiveDisabled,
      'ui-btn--spin-cw': model.stateInfo.spin === 'cw',
      'ui-btn--spin-ccw': model.stateInfo.spin === 'ccw',
    },
  ]"
  :style="styleVars"
  :data-tier="layout.tier"
  :data-orientation="layout.orientation"
  :data-state="model.state"
  v-bind="model.events"
>
  <span class="ui-btn__content">
    <span class="ui-btn__icon-wrap">
      <UiIcon class="ui-btn__icon-normal" :name="model.stateInfo.icon" :size="layout.iconSize" />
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
    >{{ model.stateInfo.sub }}</span>
    <span
      v-if="layout.orientation === 'vertical'"
      class="ui-btn__sub"
      :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
    >{{ model.stateInfo.sub }}</span>
  </span>
</button>
</template>
