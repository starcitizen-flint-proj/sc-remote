import { defineStore } from "pinia";
import { ref } from "vue";

import type { ActionOutcome, ActionResultMessage } from "../contracts";

export interface ActionFeedback {
  requestId: string;
  actionName: string;
  outcome: ActionOutcome;
  message: string;
  errorCode?: string;
}

const MAX_FEEDBACKS = 100;

export const useActionRuntime = defineStore("action-runtime", () => {
  const pending = ref<Record<string, string>>({});
  const feedbacks = ref<Record<string, ActionFeedback>>({});

  function begin(requestId: string, actionName: string): void {
    pending.value[requestId] = actionName;
  }

  function handleResult(message: ActionResultMessage): void {
    delete pending.value[message.request_id];
    const feedback: ActionFeedback = {
      requestId: message.request_id,
      actionName: message.action_name,
      outcome: message.outcome,
      message: message.message ?? "",
    };
    if (message.error?.code !== undefined) feedback.errorCode = message.error.code;
    feedbacks.value[message.request_id] = feedback;
    const keys = Object.keys(feedbacks.value);
    while (keys.length > MAX_FEEDBACKS) {
      const oldest = keys.shift();
      if (oldest !== undefined) delete feedbacks.value[oldest];
    }
  }

  function markUnknown(requestId: string, actionName: string): void {
    delete pending.value[requestId];
    feedbacks.value[requestId] = {
      requestId,
      actionName,
      outcome: "result_unknown",
      message: "动作已发出但无法确认结果，请勿自动重试",
      errorCode: "action_result_unknown",
    };
  }

  function cancelPending(requestId: string): void {
    delete pending.value[requestId];
  }

  function isPending(requestId: string): boolean {
    return requestId in pending.value;
  }

  return { pending, feedbacks, begin, handleResult, markUnknown, cancelPending, isPending };
});

export function describeActionFeedback(feedback: ActionFeedback): {
  tone: "ok" | "warn" | "danger" | "neutral";
  text: string;
} {
  if (feedback.outcome === "ok") {
    return { tone: "ok", text: feedback.message || "动作已触发" };
  }
  if (feedback.outcome === "unknown_action") {
    return { tone: "warn", text: "动作不在当前游戏实时白名单中" };
  }
  if (feedback.outcome === "hold_not_allowed") {
    return { tone: "warn", text: "该动作不支持按住时长" };
  }
  if (feedback.outcome === "rate_limited") {
    return { tone: "warn", text: "触发过于频繁，请稍后手动重试" };
  }
  if (feedback.outcome === "map_inactive") {
    return { tone: "warn", text: "当前上下文不可用" };
  }
  if (feedback.outcome === "filtered") {
    return { tone: "warn", text: "游戏当前屏蔽了该动作" };
  }
  if (feedback.outcome === "result_unknown") {
    return { tone: "danger", text: "结果未知，请勿自动重试；需要重新明确操作" };
  }
  if (feedback.outcome === "failed") {
    return { tone: "danger", text: feedback.message || "动作触发失败" };
  }
  const code = feedback.errorCode;
  const rejectedText: Record<string, string> = {
    action_not_allowed: "当前会话没有控制权限",
    session_expired: "会话已过期，请重新配对",
    session_revoked: "会话已撤销，请重新配对",
    source_unavailable: "实时游戏不可用，或当前为只读/回放/Mock 模式",
    invalid_request: "动作请求无效",
    unauthenticated: "会话无效，请重新配对",
    internal_error: "服务端内部错误",
  };
  return {
    tone: "danger",
    text: (code !== undefined ? rejectedText[code] : undefined) ?? (feedback.message || "动作被拒绝"),
  };
}
