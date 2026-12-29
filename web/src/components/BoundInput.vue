<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { makeRequestId } from "../api/pairing";
import type { JsonObject, JsonValue } from "../contracts";
import {
  isPresetColor,
  isPresetOrientation,
  resolveInputBinding,
  resolveSwitchBinding,
  type SwitchState,
} from "../presets/binding";
import {
  describeActionFeedback,
  useActionRuntime,
  type ActionFeedback,
} from "../stores/actionRuntime";
import { useActionSpecsStore } from "../stores/actionSpecs";
import { useRemoteConnection } from "../stores/connection";
import { useSessionStore } from "../stores/session";
import {
  UiConfirm,
  UiHold,
  UiNotice,
  UiSwitch,
  UiTap,
  UiTimedHold,
  type ActionFeedbackResult,
  type NoticeScene,
  type UnavailableReason,
} from "../ui";
import type { UiTone } from "../ui/tokens";

const props = defineProps<{
  componentId: "tap" | "hold" | "timed_hold" | "confirm" | "switch";
  config: JsonObject;
  binding?: JsonObject;
  action: JsonObject;
  state: JsonValue | null | undefined;
  outerBorder: boolean;
  instanceId: string;
}>();

const session = useSessionStore();
const connection = useRemoteConnection();
const runtime = useActionRuntime();
const actionSpecs = useActionSpecsStore();

const COMPONENTS = {
  tap: UiTap,
  hold: UiHold,
  timed_hold: UiTimedHold,
  confirm: UiConfirm,
  switch: UiSwitch,
} as const;

const resolvedInput = computed(() =>
  props.componentId === "switch"
    ? null
    : resolveInputBinding(props.state, props.config, props.binding),
);
const resolvedSwitch = computed(() =>
  props.componentId === "switch" ? resolveSwitchBinding(props.state, props.binding) : null,
);

const permissionReason = computed<UnavailableReason | null>(() => {
  if (!session.authenticated) return "permission";
  if (session.permission !== "controller") return "permission";
  return null;
});
const connectionReason = computed<UnavailableReason | null>(() =>
  connection.status === "connected" ? null : "connection",
);
function snapshotActionName(source: unknown): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>).action_name;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function switchActionNames(): string[] {
  const names: string[] = [];
  for (const direction of ["on", "off"] as const) {
    const name = snapshotActionName(props.action[direction]);
    if (name !== null) names.push(name);
  }
  return names;
}

const specBlocked = computed(() => {
  if (props.componentId === "hold" || props.componentId === "timed_hold") {
    const name = snapshotActionName(props.action);
    if (name === null) return false;
    const spec = actionSpecs.getSpec(name);
    return spec !== undefined && !spec.holdable;
  }
  if (props.componentId === "switch") {
    return switchActionNames().some((name) => {
      const spec = actionSpecs.getSpec(name);
      return spec !== undefined && spec.holdable;
    });
  }
  return false;
});

const stateReason = computed<UnavailableReason | null>(() => {
  if (props.componentId === "switch") {
    return resolvedSwitch.value?.enabled && !specBlocked.value ? null : "state";
  }
  return resolvedInput.value?.available && !specBlocked.value ? null : "state";
});
const availabilityReason = computed<UnavailableReason | null>(
  () => permissionReason.value ?? connectionReason.value ?? stateReason.value,
);
const isDisabled = computed(() => availabilityReason.value !== null);

const sending = ref(false);
const result = ref<ActionFeedbackResult>(null);
const activeRequestId = ref<string | null>(null);
let requestTimer: ReturnType<typeof setTimeout> | null = null;
let resultTimer: ReturnType<typeof setTimeout> | null = null;

interface NoticeState {
  scene: NoticeScene;
  text?: string;
  reason?: UnavailableReason;
  key: number;
}
const notice = ref<NoticeState | null>(null);
let noticeKey = 0;

function showNotice(scene: NoticeScene, options: { text?: string; reason?: UnavailableReason } = {}): void {
  noticeKey += 1;
  notice.value = { scene, ...options, key: noticeKey };
}

function clearRequestTimer(): void {
  if (requestTimer !== null) {
    clearTimeout(requestTimer);
    requestTimer = null;
  }
}

function clearResult(): void {
  if (resultTimer !== null) {
    clearTimeout(resultTimer);
    resultTimer = null;
  }
}

function applyFeedback(feedback: ActionFeedback): void {
  if (props.componentId !== "switch") {
    result.value =
      feedback.outcome === "ok"
        ? "success"
        : feedback.outcome === "result_unknown"
          ? "unknown"
          : "error";
    clearResult();
    resultTimer = setTimeout(() => {
      resultTimer = null;
      result.value = null;
    }, 250);
  }
  if (feedback.outcome === "rate_limited") showNotice("rate_limit");
  else if (feedback.outcome === "result_unknown") showNotice("result_unknown");
  else if (feedback.outcome !== "ok" && props.componentId === "switch") {
    showNotice("send_failed", { text: describeActionFeedback(feedback).text });
  }
}

function dispatch(actionName: string, holdMs?: number): void {
  if (sending.value) return;
  const requestId = makeRequestId("req-act");
  activeRequestId.value = requestId;
  runtime.begin(requestId, actionName);
  sending.value = true;
  clearRequestTimer();
  const sent = connection.sendActionCommand(actionName, requestId, holdMs);
  if (!sent) {
    runtime.cancelPending(requestId);
    sending.value = false;
    activeRequestId.value = null;
    if (props.componentId !== "switch") {
      result.value = "error";
      clearResult();
      resultTimer = setTimeout(() => {
        resultTimer = null;
        result.value = null;
      }, 250);
    }
    showNotice("send_failed");
    return;
  }
  requestTimer = setTimeout(() => {
    requestTimer = null;
    if (
      activeRequestId.value === requestId &&
      runtime.isPending(requestId)
    ) {
      runtime.markUnknown(requestId, actionName);
    }
  }, 5000);
}

function actionNameFrom(source: unknown, key = "action_name"): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function onTrigger(payload?: unknown): void {
  if (sending.value || availabilityReason.value !== null) return;
  if (props.componentId === "switch") {
    const direction =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>).direction
        : undefined;
    if (direction !== "on" && direction !== "off") return;
    const name = actionNameFrom(props.action[direction]);
    if (name !== null) dispatch(name);
    return;
  }
  const name = actionNameFrom(props.action);
  if (name === null) return;
  if (props.componentId === "hold" || props.componentId === "timed_hold") {
    const holdMs =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>).holdMs
        : undefined;
    dispatch(name, typeof holdMs === "number" && Number.isFinite(holdMs) ? holdMs : undefined);
    return;
  }
  const spec = actionSpecs.getSpec(name);
  const fixedHoldMs = spec?.holdable === true ? 50 : undefined;
  dispatch(name, fixedHoldMs);
}

function onUnavailable(reason: UnavailableReason): void {
  showNotice("unavailable", { reason });
}

watch(
  () => (activeRequestId.value === null ? undefined : runtime.feedbacks[activeRequestId.value]),
  (feedback) => {
    if (feedback === undefined) return;
    sending.value = false;
    clearRequestTimer();
    activeRequestId.value = null;
    applyFeedback(feedback);
  },
);

watch(
  () => connection.status,
  (status) => {
    if (
      status !== "connected" &&
      sending.value &&
      activeRequestId.value !== null &&
      runtime.isPending(activeRequestId.value)
    ) {
      const actionName =
        props.componentId === "switch"
          ? actionNameFrom(props.action.on) ?? ""
          : actionNameFrom(props.action) ?? "";
      runtime.markUnknown(activeRequestId.value, actionName);
    }
  },
);

onBeforeUnmount(() => {
  clearRequestTimer();
  clearResult();
  if (activeRequestId.value !== null && runtime.isPending(activeRequestId.value)) {
    runtime.cancelPending(activeRequestId.value);
  }
});

const tone = computed<UiTone>(() => {
  const raw = props.config.color;
  return isPresetColor(raw) ? raw : "Base";
});
const orientation = computed(() =>
  isPresetOrientation(props.config.orientation) ? props.config.orientation : "auto",
);
const label = computed(() => {
  if (props.componentId === "switch") return typeof props.config.label === "string" ? props.config.label : "";
  return resolvedInput.value?.label ?? "";
});
const icon = computed(() => resolvedInput.value?.icon ?? "circle");
const resolvedTone = computed<UiTone>(() =>
  props.componentId === "switch" ? tone.value : (resolvedInput.value?.color ?? "Base"),
);

const componentProps = computed<Record<string, unknown>>(() => {
  const common = {
    label: label.value,
    color: props.componentId === "switch" ? (props.config.color === undefined ? null : resolvedTone.value) : resolvedTone.value,
    orientation: orientation.value,
    outerBorder: props.outerBorder,
  };
  if (props.componentId === "switch") {
    const resolved = resolvedSwitch.value;
    return {
      ...common,
      state: (resolved?.state ?? "off") as SwitchState,
      enabled: (resolved?.enabled ?? false) && !specBlocked.value,
      disabled: permissionReason.value !== null || connectionReason.value !== null,
      disabledReason: availabilityReason.value ?? undefined,
      unavailableReason: availabilityReason.value ?? undefined,
    };
  }
  const commonInput = {
    ...common,
    icon: icon.value,
    disabled: isDisabled.value,
    disabledReason: availabilityReason.value ?? undefined,
    unavailableReason: availabilityReason.value ?? undefined,
    sending: sending.value,
    result: result.value,
  };
  if (props.componentId === "timed_hold") {
    return {
      ...commonInput,
      holdMs: typeof props.action.hold_ms === "number" ? props.action.hold_ms : 1000,
    };
  }
  if (props.componentId === "confirm") {
    return {
      ...commonInput,
      confirmWindowMs:
        typeof props.action.confirm_window_ms === "number" ? props.action.confirm_window_ms : 3000,
    };
  }
  return commonInput;
});
</script>

<template>
  <div class="bound-input" :data-testid="`action-${instanceId}`">
    <component
      :is="COMPONENTS[componentId]"
      v-bind="componentProps"
      @trigger="onTrigger"
      @unavailable="onUnavailable"
    />
    <div v-if="notice" class="bound-input__notice">
      <UiNotice
        :key="notice.key"
        :scene="notice.scene"
        :text="notice.text"
        :reason="notice.reason"
        @close="notice = null"
      />
    </div>
  </div>
</template>

<style scoped>
.bound-input {
  position: relative;
  width: 100%;
  height: 100%;
}

.bound-input__notice {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 100;
  transform: translateX(-50%);
}
</style>
