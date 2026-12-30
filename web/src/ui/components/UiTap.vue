<script setup lang="ts">
import type { UiTone } from "../tokens";
import type { ActionFeedbackResult, UnavailableReason } from "../buttonFeedback";
import TapView from "../../packs/default/views/TapView.vue";
import { useLegacyInput } from "../legacyInput";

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

const { model } = useLegacyInput({
  kind: "tap",
  props: () => props,
  onTrigger: () => emit("trigger"),
  onUnavailable: (reason) => emit("unavailable", reason),
});
</script>

<template>
  <TapView :model="model" />
</template>
