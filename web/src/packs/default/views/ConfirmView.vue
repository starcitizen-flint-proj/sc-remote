<script setup lang="ts">
import { computed } from "vue";

import type { ConfirmViewModel } from "../../api/types";
import { resultIconName } from "../../../ui/buttonFeedback";
import UiIcon from "../../../ui/icons/UiIcon.vue";
import { useButtonVisual } from "../../../ui/useButtonVisual";
import "../../../ui/components/button.css";

const props = defineProps<{ model: ConfirmViewModel }>();

const { root, layout, styleVars } = useButtonVisual({
  label: () => props.model.label,
  sub: () => "CONF",
  orientation: () => props.model.orientation,
  color: () => props.model.color,
  outerBorder: () => props.model.outerBorder,
  kind: "normal",
});

const resultIcon = computed(() =>
  props.model.result === null ? null : resultIconName(props.model.result),
);
const rootStyle = computed(() => ({
  ...styleVars.value,
  "--ui-btn-stop": `${props.model.progress}%`,
}));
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
      'ui-btn--outer-border': model.outerBorder,
      'ui-btn--disabled': model.disabled && !model.armed,
      'ui-btn--armed': model.armed,
      'ui-btn--fade-back': model.fadeBack,
      'ui-btn--end-fade': model.endFade,
      'ui-btn--sending': model.sending,
      'ui-btn--result': model.result !== null,
    },
  ]"
  :style="rootStyle"
  :data-tier="layout.tier"
  :data-orientation="layout.orientation"
  :data-state="model.armed ? 'armed' : model.locking ? 'locking' : 'idle'"
  :aria-pressed="model.armed ? 'true' : 'false'"
  v-bind="model.events"
>
  <span class="ui-btn__fill" aria-hidden="true" />
  <span class="ui-btn__content">
    <span v-if="layout.iconVisible" class="ui-btn__icon-wrap">
      <UiIcon class="ui-btn__icon-normal" :name="model.icon" :size="layout.iconSize" />
      <UiIcon class="ui-btn__icon-confirm" name="pointer" :size="layout.iconSize" />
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
    >CONF</span>
    <span
      v-if="layout.orientation === 'vertical'"
      class="ui-btn__sub"
      :class="{ 'ui-btn__sub--hidden': !layout.subVisible }"
    >CONF</span>
  </span>
</button>
</template>
