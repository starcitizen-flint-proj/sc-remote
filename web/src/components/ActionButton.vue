<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { makeRequestId } from "../api/pairing";
import type { JsonObject, JsonValue } from "../contracts";
import type { ActionBinding } from "../presets/types";
import {
  describeActionFeedback,
  useActionRuntime,
  type ActionFeedback,
} from "../stores/actionRuntime";
import { useRemoteConnection } from "../stores/connection";
import { useSessionStore } from "../stores/session";

const props = defineProps<{
  config: JsonObject;
  value: JsonValue | undefined;
  stale: boolean;
  action: ActionBinding | undefined;
  instanceId?: string;
}>();

const session = useSessionStore();
const connection = useRemoteConnection();
const runtime = useActionRuntime();

type Phase = "idle" | "armed" | "sending" | "result";
const phase = ref<Phase>("idle");
const activeRequestId = ref<string | null>(null);
const feedback = ref<ActionFeedback | null>(null);

let armTimer: ReturnType<typeof setTimeout> | null = null;
let requestTimer: ReturnType<typeof setTimeout> | null = null;
let resultTimer: ReturnType<typeof setTimeout> | null = null;

const label = computed(() => {
  if (typeof props.config.label === "string" && props.config.label) return props.config.label;
  return props.action?.action_name ?? "动作";
});
const description = computed(() =>
  typeof props.config.description === "string" ? props.config.description : "",
);
const confirmWindowMs = computed(() => {
  const action = props.action;
  if (!action) return 0;
  if (action.confirm_window_ms !== undefined) return action.confirm_window_ms;
  return action.mode === "hold" ? 3000 : 0;
});
const confirmSeconds = computed(() => Math.max(1, Math.ceil(confirmWindowMs.value / 1000)));
const disabledReason = computed<string | null>(() => {
  if (!props.action) return "缺少动作绑定";
  if (!session.authenticated) return "会话未配对或已失效";
  if (session.permission !== "controller") return "需要控制权限";
  if (connection.status !== "connected") return "遥测连接未建立";
  return null;
});
const disabled = computed(() => disabledReason.value !== null || phase.value === "sending");
const feedbackView = computed(() =>
  feedback.value === null ? null : describeActionFeedback(feedback.value),
);

function clearTimer(timer: ReturnType<typeof setTimeout> | null): null {
  if (timer !== null) clearTimeout(timer);
  return null;
}

function cancelArmed(): void {
  armTimer = clearTimer(armTimer);
  if (phase.value === "armed") phase.value = "idle";
}

function resetFeedbackTimer(): void {
  resultTimer = clearTimer(resultTimer);
  resultTimer = setTimeout(() => {
    resultTimer = null;
    if (phase.value === "result") {
      phase.value = "idle";
      feedback.value = null;
      activeRequestId.value = null;
    }
  }, 4000);
}

function dispatch(): void {
  const action = props.action;
  if (!action || disabledReason.value !== null) {
    phase.value = "idle";
    return;
  }
  const requestId = makeRequestId("req-act");
  activeRequestId.value = requestId;
  feedback.value = null;
  requestTimer = clearTimer(requestTimer);
  resultTimer = clearTimer(resultTimer);
  runtime.begin(requestId, action.action_name);
  phase.value = "sending";
  const holdMs = action.mode === "hold" ? action.hold_ms : undefined;
  const sent = connection.sendActionCommand(action.action_name, requestId, holdMs);
  if (!sent) {
    runtime.cancelPending(requestId);
    feedback.value = {
      requestId,
      actionName: action.action_name,
      outcome: "rejected",
      message: "WebSocket 未连接，动作未发送",
      errorCode: "source_unavailable",
    };
    phase.value = "result";
    resetFeedbackTimer();
    return;
  }
  requestTimer = setTimeout(() => {
    requestTimer = null;
    if (
      activeRequestId.value === requestId &&
      runtime.isPending(requestId) &&
      phase.value === "sending"
    ) {
      runtime.markUnknown(requestId, action.action_name);
    }
  }, 5000);
}

function onActivate(): void {
  if (disabled.value || !props.action) return;
  if (phase.value === "sending") return;
  if (confirmWindowMs.value > 0) {
    if (phase.value !== "armed") {
      feedback.value = null;
      resultTimer = clearTimer(resultTimer);
      armTimer = clearTimer(armTimer);
      phase.value = "armed";
      armTimer = setTimeout(() => {
        armTimer = null;
        // 保护盖超时只取消，绝不自动触发动作。
        if (phase.value === "armed") phase.value = "idle";
      }, confirmWindowMs.value);
      return;
    }
    armTimer = clearTimer(armTimer);
  }
  dispatch();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.repeat && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
  }
}

watch(
  () => (activeRequestId.value === null ? undefined : runtime.feedbacks[activeRequestId.value]),
  (next) => {
    if (next === undefined) return;
    feedback.value = next;
    phase.value = "result";
    requestTimer = clearTimer(requestTimer);
    resetFeedbackTimer();
  },
);

watch(disabledReason, (reason) => {
  if (reason !== null) cancelArmed();
});

watch(
  () => connection.status,
  (status) => {
    if (
      status !== "connected" &&
      phase.value === "sending" &&
      activeRequestId.value !== null &&
      runtime.isPending(activeRequestId.value) &&
      props.action !== undefined
    ) {
      runtime.markUnknown(activeRequestId.value, props.action.action_name);
    }
  },
);

onBeforeUnmount(() => {
  armTimer = clearTimer(armTimer);
  requestTimer = clearTimer(requestTimer);
  resultTimer = clearTimer(resultTimer);
  if (activeRequestId.value !== null && runtime.isPending(activeRequestId.value)) {
    runtime.cancelPending(activeRequestId.value);
  }
});
</script>

<template>
  <div
    class="action-card"
    :data-state="phase"
    :data-stale="stale ? 'true' : undefined"
  >
    <div class="metric-label">{{ label }}</div>
    <button
      type="button"
      class="action-button"
      :disabled="disabled"
      :data-testid="instanceId ? `action-${instanceId}` : undefined"
      :data-state="phase"
      :aria-label="label"
      @click="onActivate"
      @keydown="onKeydown"
    >
      <span v-if="phase === 'armed'">再次点击确认（{{ confirmSeconds }} 秒内）</span>
      <span v-else-if="phase === 'sending'">发送中…</span>
      <span v-else>{{ label }}</span>
    </button>
    <div v-if="phase === 'armed'" class="action-hint" role="status">
      保护盖已打开：在 {{ confirmSeconds }} 秒内再次点击才会发送动作
    </div>
    <div v-if="disabledReason" class="action-hint">{{ disabledReason }}</div>
    <div
      v-if="feedbackView"
      class="action-result"
      :data-tone="feedbackView.tone"
      role="status"
      aria-live="polite"
    >
      {{ feedbackView.text }}
    </div>
    <div v-if="description" class="action-hint">{{ description }}</div>
    <div v-if="stale" class="metric-stale">STALE</div>
  </div>
</template>
