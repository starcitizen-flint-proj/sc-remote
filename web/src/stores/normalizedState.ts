import { defineStore } from "pinia";
import { shallowRef } from "vue";

import type {
  JsonObject,
  SnapshotRequestMessage,
  SnapshotRequestReason,
} from "../contracts";
import { NormalizedStateStore } from "../state-store";
import type { ApplyResult } from "../state-store";

/**
 * 框架无关 NormalizedStateStore 的 Vue/Pinia 薄适配。
 * 契约校验与合并规则仍只由 state-store / validation 负责。
 */
export const useNormalizedState = defineStore("normalized-state", () => {
  const domain = new NormalizedStateStore();
  const state = shallowRef<JsonObject | null>(null);
  const connectionId = shallowRef<string | null>(null);
  const version = shallowRef<number | null>(null);
  const needsSnapshot = shallowRef(true);

  function sync(): void {
    state.value = domain.state;
    connectionId.value = domain.connectionId;
    version.value = domain.version;
    needsSnapshot.value = domain.needsSnapshot;
  }

  function apply(message: unknown): ApplyResult {
    const result = domain.apply(message);
    sync();
    return result;
  }

  function buildSnapshotRequest(
    requestId: string,
    reason: SnapshotRequestReason,
  ): SnapshotRequestMessage {
    const request = domain.buildSnapshotRequest(requestId, reason);
    needsSnapshot.value = domain.needsSnapshot;
    return request;
  }

  function reset(): void {
    domain.clear();
    sync();
  }

  return {
    state,
    connectionId,
    version,
    needsSnapshot,
    apply,
    buildSnapshotRequest,
    reset,
  };
});
