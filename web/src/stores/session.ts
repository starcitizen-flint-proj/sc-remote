import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { fetchSession } from "../api/pairing";
import type { Permission, SessionInfo, SessionStateMessage } from "../contracts";

/**
 * 浏览器会话摘要的 UI 状态。会话标识只存在于 HttpOnly Cookie，不进入这里。
 */
export const useSessionStore = defineStore("session", () => {
  const session = ref<SessionInfo | null>(null);
  const checked = ref(false);

  const authenticated = computed(() => session.value?.state === "active");
  const permission = computed<Permission | null>(() =>
    authenticated.value ? session.value?.permission ?? null : null,
  );
  const canControl = computed(() => permission.value === "controller");

  function setSession(next: SessionInfo | null): void {
    session.value = next === null ? null : structuredClone(next);
    checked.value = true;
  }

  function applySessionState(message: SessionStateMessage): void {
    setSession(message.session);
  }

  function clear(): void {
    session.value = null;
  }

  async function refreshSession(): Promise<boolean> {
    try {
      const message = await fetchSession();
      checked.value = true;
      if (message === null) {
        session.value = null;
        return false;
      }
      setSession(message.session);
      return session.value?.state === "active";
    } catch {
      checked.value = true;
      return false;
    }
  }

  return {
    session,
    checked,
    authenticated,
    permission,
    canControl,
    setSession,
    applySessionState,
    clear,
    refreshSession,
  };
});
