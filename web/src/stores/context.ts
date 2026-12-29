import { defineStore } from "pinia";
import { ref } from "vue";

import type { ContextChangedMessage } from "../contracts";

/** 消费服务端 Context Engine 广播的 context.changed；不重复解析遥测。 */
export const useContextStore = defineStore("context", () => {
  const currentId = ref<string | null>(null);
  const previousId = ref<string | null>(null);
  const priority = ref<number | null>(null);
  const reason = ref<ContextChangedMessage["reason"] | null>(null);
  const occurredAt = ref<string | null>(null);

  function apply(message: ContextChangedMessage): void {
    currentId.value = message.context_id;
    previousId.value = message.previous_context_id ?? null;
    priority.value = message.priority;
    reason.value = message.reason;
    occurredAt.value = message.occurred_at;
  }

  function reset(): void {
    currentId.value = null;
    previousId.value = null;
    priority.value = null;
    reason.value = null;
    occurredAt.value = null;
  }

  return { currentId, previousId, priority, reason, occurredAt, apply, reset };
});
