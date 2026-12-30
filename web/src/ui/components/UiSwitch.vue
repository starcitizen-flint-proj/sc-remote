<script setup lang="ts">
import type { UiTone } from "../tokens";
import type { UnavailableReason } from "../buttonFeedback";
import SwitchView from "../../packs/default/views/SwitchView.vue";
import { useLegacyInput } from "../legacyInput";

export type SwitchState = "off" | "on" | "opening" | "closing";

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

const { model } = useLegacyInput({
  kind: "switch",
  props: () => props,
  onTrigger: (request) => emit("trigger", { direction: request.direction ?? "on" }),
  onUnavailable: (reason) => emit("unavailable", reason),
});
</script>

<template>
  <SwitchView :model="model" />
</template>
