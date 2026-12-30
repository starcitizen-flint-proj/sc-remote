<script setup lang="ts">
import type { UiTone } from "../tokens";
import type { ActionFeedbackResult, UnavailableReason } from "../buttonFeedback";
import ConfirmView from "../../packs/default/views/ConfirmView.vue";
import { useLegacyInput } from "../legacyInput";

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

const { model } = useLegacyInput({
  kind: "confirm",
  props: () => props,
  onTrigger: () => emit("trigger"),
  onUnavailable: (reason) => emit("unavailable", reason),
});
</script>

<template>
  <ConfirmView :model="model" />
</template>
