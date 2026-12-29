import { defineStore } from "pinia";
import { ref } from "vue";

import type { ActionSpec, ActionSpecsMessage } from "../contracts";

/** 实时动作规格 Store：由服务端 action.specs 消息整体替换；断开/换连接时清空。 */
export const useActionSpecsStore = defineStore("action-specs", () => {
  const specs = ref<Record<string, ActionSpec>>({});
  const connectionId = ref<string | null>(null);
  const loaded = ref(false);

  function apply(message: ActionSpecsMessage): void {
    const next: Record<string, ActionSpec> = {};
    for (const spec of message.actions) {
      next[spec.action_name] = { ...spec };
    }
    specs.value = next;
    connectionId.value = message.game_connection_id ?? null;
    loaded.value = true;
  }

  function reset(): void {
    specs.value = {};
    connectionId.value = null;
    loaded.value = false;
  }

  function getSpec(actionName: string): ActionSpec | undefined {
    return specs.value[actionName];
  }

  return { specs, connectionId, loaded, apply, reset, getSpec };
});
