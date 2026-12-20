// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import App from "../src/App.vue";
import type { JsonObject, SessionStateMessage } from "../src/contracts";
import { routes } from "../src/router";
import { useNormalizedState } from "../src/stores/normalizedState";
import { useSessionStore } from "../src/stores/session";

interface Phase0Expected {
  messages: JsonObject[];
  final_state: JsonObject;
}

function loadPhase0Expected(): Phase0Expected {
  const path = resolve(process.cwd(), "../contracts/v1/examples/phase0-expected.json");
  return JSON.parse(readFileSync(path, "utf8")) as Phase0Expected;
}

describe("Vue 应用骨架", () => {
  it("挂载根组件并渲染面板占位", async () => {
    const pinia = createPinia();
    const router = createRouter({ history: createMemoryHistory(), routes });
    await router.push("/");
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router],
      },
    });

    expect(wrapper.text()).toContain("sc-remote");
    expect(wrapper.text()).toContain("Phase 1A 骨架");
    expect(wrapper.text()).toContain("等待快照");
  });

  it("Pinia 状态适配层复用领域 Store 的校验与合并", () => {
    setActivePinia(createPinia());
    const normalized = useNormalizedState();
    const fixture = loadPhase0Expected();

    expect(normalized.needsSnapshot).toBe(true);
    for (const message of fixture.messages) {
      expect(normalized.apply(message).applied).toBe(true);
    }
    expect(normalized.connectionId).toBe("conn-phase0-2");
    expect(normalized.version).toBe(1);
    expect(normalized.needsSnapshot).toBe(false);
    expect(normalized.state).toEqual(fixture.final_state);

    const [snapshot, delta] = fixture.messages;
    if (!snapshot || !delta) throw new Error("样本缺少消息");
    normalized.reset();
    normalized.apply(snapshot);
    expect(normalized.version).toBe(1);
    const rejected = normalized.apply({ ...delta, base_version: 99, state_version: 100 });
    expect(rejected.applied).toBe(false);
    expect(rejected.needs_snapshot).toBe(true);
    expect(normalized.needsSnapshot).toBe(true);
    expect(normalized.version).toBe(1);
  });

  it("会话 Store 根据会话摘要计算权限", () => {
    setActivePinia(createPinia());
    const session = useSessionStore();

    expect(session.authenticated).toBe(false);
    expect(session.permission).toBeNull();
    expect(session.canControl).toBe(false);

    const message: SessionStateMessage = {
      schema_version: 1,
      type: "session.state",
      session: {
        permission: "controller",
        state: "active",
        issued_at: "2026-12-20T00:00:00.000Z",
        expires_at: "2026-12-20T01:00:00.000Z",
      },
    };
    session.applySessionState(message);
    expect(session.authenticated).toBe(true);
    expect(session.permission).toBe("controller");
    expect(session.canControl).toBe(true);

    session.applySessionState({
      ...message,
      session: { ...message.session, state: "revoked", reason: "host_revoked" },
    });
    expect(session.authenticated).toBe(false);
    expect(session.permission).toBeNull();
    expect(session.canControl).toBe(false);

    session.clear();
    expect(session.session).toBeNull();
  });
});
