// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import App from "../src/App.vue";
import type { JsonObject, SessionStateMessage } from "../src/contracts";
import { routes } from "../src/router";
import { useNormalizedState } from "../src/stores/normalizedState";
import { useSessionStore } from "../src/stores/session";
import { DEFAULT_THEME_SLOTS } from "../src/themes/baseline";

interface Phase0Expected {
  messages: JsonObject[];
  final_state: JsonObject;
}

function loadPhase0Expected(): Phase0Expected {
  const path = resolve(process.cwd(), "../contracts/v2/examples/phase0-expected.json");
  return JSON.parse(readFileSync(path, "utf8")) as Phase0Expected;
}

function sessionMessage(): SessionStateMessage {
  return {
    schema_version: 2,
    type: "session.state",
    session: {
      permission: "viewer",
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    },
  };
}

class FakeWebSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  send(): void {}
  close(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Vue 应用骨架", () => {
  it("未配对时重定向到配对页面", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 401,
        ok: false,
        json: async () => ({}),
      })),
    );
    const pinia = createPinia();
    const router = createRouter({ history: createMemoryHistory(), routes });
    await router.push("/");
    await router.isReady();

    const wrapper = mount(App, { global: { plugins: [pinia, router] } });
    await vi.waitFor(() => {
      expect(router.currentRoute.value.name).toBe("pair");
    });
    await flushPromises();
    expect(wrapper.text()).toContain("与游戏机确认访问权限");
    expect(wrapper.text()).toContain("开始配对");
  });

  it("已配对时挂载面板并渲染默认预设", async () => {
    vi.stubGlobal("WebSocket", FakeWebSocket);
    const themeFetch = vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            default: "DEFAULT",
            themes: [{ id: "DEFAULT", slots: DEFAULT_THEME_SLOTS, source: "builtin" }],
            manufacturer_themes: {},
          }),
        }) as Response,
    );
    vi.stubGlobal("fetch", themeFetch);
    const pinia = createPinia();
    setActivePinia(pinia);
    const session = useSessionStore();
    session.setSession(sessionMessage().session);
    const router = createRouter({ history: createMemoryHistory(), routes });
    await router.push("/");
    await router.isReady();

    const wrapper = mount(App, { global: { plugins: [pinia, router] } });
    await flushPromises();

    expect(wrapper.text()).toContain("默认只读面板");
    expect(wrapper.text()).toContain("速度");
    expect(wrapper.text()).toContain("只读权限");
    expect(wrapper.text()).toContain("上下文：— · 自动");
    expect(wrapper.find("[data-testid='canvas-viewport']").exists()).toBe(true);
    expect(themeFetch).toHaveBeenCalledWith("/api/themes", {
      method: "GET",
      credentials: "same-origin",
    });
    expect(wrapper.find("main").attributes("data-theme")).toBe("DEFAULT");

    const settingsButton = wrapper.find("[data-testid='open-settings']");
    await settingsButton.trigger("click");
    expect(wrapper.text()).toContain("画布缩放");
    expect(wrapper.find("[data-testid='zoom-percent']").text()).toBe("100%");
    await wrapper.find("[aria-label='放大']").trigger("click");
    expect(wrapper.find("[data-testid='zoom-percent']").text()).toBe("105%");
    const pinButton = wrapper.findAll("button").find((item) => item.text() === "钉住");
    await pinButton?.trigger("click");
    expect(wrapper.text()).toContain("上下文：— · 已钉住");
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

    const message = sessionMessage();
    session.applySessionState(message);
    expect(session.authenticated).toBe(true);
    expect(session.permission).toBe("viewer");
    expect(session.canControl).toBe(false);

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
