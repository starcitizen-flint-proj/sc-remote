import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Permission, SessionInfo, SessionStateMessage } from "../contracts";

/**
 * 浏览器会话摘要的 UI 状态。会话标识只存在于 HttpOnly Cookie，不进入这里。
 */
export const useSessionStore = defineStore("session", () => {
  const session = ref<SessionInfo | null>(null);

  const authenticated = computed(() => session.value?.state === "active");
  const permission = computed<Permission | null>(() =>
    authenticated.value ? session.value?.permission ?? null : null,
  );
  const canControl = computed(() => permission.value === "controller");

  function setSession(next: SessionInfo | null): void {
    session.value = next === null ? null : structuredClone(next);
  }

  function applySessionState(message: SessionStateMessage): void {
    setSession(message.session);
  }

  function clear(): void {
    session.value = null;
  }

  return { session, authenticated, permission, canControl, setSession, applySessionState, clear };
});
