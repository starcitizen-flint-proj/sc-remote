<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { makeRequestId } from "../api/pairing";
import type { JsonObject, JsonValue } from "../contracts";
import type {
  ComponentKey,
  InputEventHandlers,
  SwitchState,
  UnavailableReason,
} from "../packs/api/types";
import { buildInputEvents } from "../packs/core/inputEvents";
import {
  InputController,
  normalizeConfirmWindowMs,
  normalizeHoldMs,
  type InputContext,
  type InputControllerSnapshot,
  type SendDecision,
  type SendRequest,
} from "../packs/core/inputController";
import {
  buildConfirmModel,
  buildHoldModel,
  buildSwitchModel,
  buildTapModel,
  buildTimedHoldModel,
  type InputBaseParams,
  type InputViewModel,
} from "../packs/core/inputModels";
import { activeExternalResources, resolveActiveView, resolveBuiltinView } from "../packs/core/activeViews";
import ViewBoundary from "../packs/core/ViewBoundary.vue";
import {
  isPresetColor,
  isPresetOrientation,
  resolveInputBinding,
  resolveSwitchBinding,
} from "../presets/binding";
import {
  useActionRuntime,
  type ActionFeedback,
} from "../stores/actionRuntime";
import { useActionSpecsStore } from "../stores/actionSpecs";
import { useRemoteConnection } from "../stores/connection";
import { useNoticeStore } from "../stores/notices";
import { useSessionStore } from "../stores/session";
import { UiPlaceholder } from "../ui";
import type { UiTone } from "../ui/tokens";

const props = withDefaults(
  defineProps<{
    componentId: "tap" | "hold" | "timed_hold" | "confirm" | "switch";
    config: JsonObject;
    binding?: JsonObject;
    action: JsonObject;
    state: JsonValue | null | undefined;
    outerBorder: boolean;
    instanceId: string;
    editing?: boolean;
  }>(),
  { editing: false },
);

const session = useSessionStore();
const connection = useRemoteConnection();
const runtime = useActionRuntime();
const actionSpecs = useActionSpecsStore();
const notices = useNoticeStore();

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

const activeRequestId = ref<string | null>(null);
const activeActionName = ref<string | null>(null);
let requestTimer: ReturnType<typeof setTimeout> | null = null;

function clearRequestTimer(): void {
  if (requestTimer !== null) {
    clearTimeout(requestTimer);
    requestTimer = null;
  }
}

function actionNameFrom(source: unknown, key = "action_name"): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

const fixedHoldMs = computed<number | undefined>(() => {
  if (props.componentId !== "tap" && props.componentId !== "confirm") return undefined;
  const name = snapshotActionName(props.action);
  if (name === null) return undefined;
  return actionSpecs.getSpec(name)?.holdable === true ? 50 : undefined;
});

const controlContext = computed<InputContext>(() => {
  const common = {
    kind: props.componentId,
    editing: props.editing,
    disabledReason: availabilityReason.value,
    holdMs: normalizeHoldMs(props.action.hold_ms),
    confirmWindowMs: normalizeConfirmWindowMs(props.action.confirm_window_ms),
    fixedHoldMs: fixedHoldMs.value,
  };
  if (props.componentId === "switch") {
    return {
      ...common,
      actionName: null,
      switchOnAction: snapshotActionName(props.action.on),
      switchOffAction: snapshotActionName(props.action.off),
      switchState: (resolvedSwitch.value?.state ?? "off") as SwitchState,
    };
  }
  return {
    ...common,
    actionName: snapshotActionName(props.action),
    switchOnAction: null,
    switchOffAction: null,
    switchState: "off",
  };
});

function applyFeedback(feedback: ActionFeedback): void {
  if (feedback.outcome === "rate_limited") notices.push({ scene: "rate_limit" });
  else if (feedback.outcome === "result_unknown") notices.push({ scene: "result_unknown" });
  else if (feedback.outcome !== "ok" && props.componentId === "switch") {
    notices.push({ scene: "send_failed" });
  }
}

function dispatchRequest(request: SendRequest): SendDecision {
  if (props.editing) return { ok: false };
  if (availabilityReason.value !== null) return { ok: false };
  if (activeRequestId.value !== null) return { ok: false };

  if (request.kind === "switch") {
    if (props.componentId !== "switch") return { ok: false };
    const direction = request.direction;
    if (direction !== "on" && direction !== "off") return { ok: false };
    const expected = actionNameFrom(props.action[direction]);
    if (expected === null || expected !== request.actionName) return { ok: false };
  } else {
    if (props.componentId === "switch") return { ok: false };
    const expected = snapshotActionName(props.action);
    if (expected === null || expected !== request.actionName) return { ok: false };
  }

  const requestId = makeRequestId("req-act");
  activeRequestId.value = requestId;
  activeActionName.value = request.actionName;
  runtime.begin(requestId, request.actionName);
  const sent = connection.sendActionCommand(
    request.actionName,
    requestId,
    request.holdMs,
  );
  if (!sent) {
    runtime.cancelPending(requestId);
    activeRequestId.value = null;
    activeActionName.value = null;
    notices.push({ scene: "send_failed" });
    return { ok: false, failed: true };
  }
  clearRequestTimer();
  requestTimer = setTimeout(() => {
    requestTimer = null;
    const id = activeRequestId.value;
    if (id !== null && runtime.isPending(id)) {
      runtime.markUnknown(id, activeActionName.value ?? request.actionName);
    }
  }, 5000);
  return { ok: true };
}

function unavailableReasonFrom(reason: UnavailableReason): void {
  notices.push({ scene: "unavailable", reason });
}

const revision = ref(0);
const controllerOptions = {
  onSend: dispatchRequest,
  onUnavailable: unavailableReasonFrom,
  onChange: () => {
    revision.value += 1;
  },
};

function createController(): InputController {
  return new InputController(controllerOptions, controlContext.value);
}

let controller = createController();

watch(
  controlContext,
  (next) => {
    controller.updateContext(next);
  },
  { flush: "sync" },
);

watch(
  () => props.componentId,
  () => {
    controller.dispose();
    controller = createController();
    controller.updateContext(controlContext.value);
    revision.value += 1;
  },
  { flush: "sync" },
);

watch(
  () => (activeRequestId.value === null ? undefined : runtime.feedbacks[activeRequestId.value]),
  (feedback) => {
    if (feedback === undefined) return;
    activeRequestId.value = null;
    activeActionName.value = null;
    clearRequestTimer();
    applyFeedback(feedback);
    const outcome =
      feedback.outcome === "ok"
        ? "ok"
        : feedback.outcome === "result_unknown"
          ? "result_unknown"
          : feedback.outcome === "rate_limited"
            ? "rate_limited"
            : "failed";
    controller.finishRequest(outcome);
  },
);

watch(
  () => connection.status,
  (status) => {
    if (
      status !== "connected" &&
      activeRequestId.value !== null &&
      runtime.isPending(activeRequestId.value)
    ) {
      runtime.markUnknown(activeRequestId.value, activeActionName.value ?? "");
    }
  },
);

onBeforeUnmount(() => {
  clearRequestTimer();
  if (activeRequestId.value !== null && runtime.isPending(activeRequestId.value)) {
    runtime.cancelPending(activeRequestId.value);
  }
  controller.dispose();
});

const tone = computed<UiTone>(() => {
  const raw = props.config.color;
  return isPresetColor(raw) ? raw : "Base";
});
const orientation = computed(() =>
  isPresetOrientation(props.config.orientation) ? props.config.orientation : "auto",
);
const label = computed(() => {
  if (props.componentId === "switch") {
    return typeof props.config.label === "string" ? props.config.label : "";
  }
  return resolvedInput.value?.label ?? "";
});
const icon = computed(() => resolvedInput.value?.icon ?? "circle");
const resolvedTone = computed<UiTone>(() =>
  props.componentId === "switch" ? tone.value : (resolvedInput.value?.color ?? "Base"),
);

const modelEvents = computed<InputEventHandlers>(() => {
  void revision.value;
  return buildInputEvents(controller, props.componentId);
});

const snapshot = computed<InputControllerSnapshot>(() => {
  void revision.value;
  return controller.snapshot();
});

const baseParams = computed<InputBaseParams>(() => ({
  label: label.value,
  icon: icon.value,
  color:
    props.componentId === "switch"
      ? props.config.color === undefined
        ? null
        : resolvedTone.value
      : resolvedTone.value,
  orientation: orientation.value,
  outerBorder: props.outerBorder,
  disabled: isDisabled.value,
  disabledReason: availabilityReason.value,
  events: modelEvents.value,
}));

const viewKey = computed<ComponentKey>(() => `${props.componentId}@1` as ComponentKey);
const resolvedView = computed(() => resolveActiveView(viewKey.value));
const builtinView = computed(() => resolveBuiltinView(viewKey.value));
const externalResources = computed(() => activeExternalResources());
const inputModel = computed<InputViewModel | null>(() => {
  const base = baseParams.value;
  const snap = snapshot.value;
  switch (props.componentId) {
    case "tap":
      return buildTapModel(base, snap);
    case "hold":
      return buildHoldModel(base, snap);
    case "timed_hold":
      return buildTimedHoldModel(base, snap);
    case "confirm":
      return buildConfirmModel(base, snap);
    case "switch":
      return buildSwitchModel({
        label: base.label,
        color: base.color,
        orientation: base.orientation,
        outerBorder: base.outerBorder,
        disabled: base.disabled,
        disabledReason: base.disabledReason,
        state: (resolvedSwitch.value?.state ?? "off") as SwitchState,
        events: base.events,
      });
  }
});

function handleViewFailed(): void {
  controller.viewLost();
}
</script>

<template>
  <div class="bound-input" :data-testid="`action-${instanceId}`">
    <div
      v-if="resolvedView && inputModel && resolvedView.scope"
      class="ui-pack-scope"
      :data-sc-ui-pack="resolvedView.scope"
    >
      <ViewBoundary
        :component="resolvedView.component"
        :model="inputModel"
        :component-key="viewKey"
        :external="true"
        :settings="externalResources.settings"
        :assets="externalResources.assets"
        :fallback-component="builtinView?.component ?? null"
        :fallback-model="inputModel"
        @failed="handleViewFailed"
      />
    </div>
    <ViewBoundary
      v-else-if="resolvedView && inputModel"
      :component="resolvedView.component"
      :model="inputModel"
      :component-key="viewKey"
      :fallback-component="builtinView?.component ?? null"
      :fallback-model="inputModel"
      @failed="handleViewFailed"
    />
    <UiPlaceholder v-else kind="error" :identifier="viewKey" />
  </div>
</template>

<style scoped>
.ui-pack-scope {
  width: 100%;
  height: 100%;
}

.bound-input {
  position: relative;
  width: 100%;
  height: 100%;
}
</style>
