// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import PresetRenderer from "../src/components/PresetRenderer.vue";
import { listComponents, resolveComponent, validateComponentConfig } from "../src/components/registry";
import type { JsonObject } from "../src/contracts";
import { defaultPreset } from "../src/presets/defaultPreset";
import { resolvePath } from "../src/presets/path";
import { parsePresetJson, serializePreset, validatePreset } from "../src/presets/schema";
import { clearStoredPreset, loadStoredPreset, saveStoredPreset } from "../src/presets/storage";
import type { Preset } from "../src/presets/types";
import PairView from "../src/views/PairView.vue";
import { useRemoteConnection } from "../src/stores/connection";
import { useNormalizedState } from "../src/stores/normalizedState";
import { usePresetStore } from "../src/stores/preset";
import { useSessionStore } from "../src/stores/session";

function readExample(relative: string): JsonObject {
  const path = resolve(process.cwd(), "..", "contracts", relative);
  return JSON.parse(readFileSync(path, "utf8")) as JsonObject;
}

class FakeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  sent: string[] = [];
  closed = false;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
}

function fakeResponse(data: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => data,
  } as Response;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearStoredPreset();
});

describe("预设 schema、存储与组件注册表", () => {
  it("默认预设与契约示例有效且一致", () => {
    const example = readExample("presets/v1/examples/default.json");
    const validated = validatePreset(example);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.preset).toEqual(defaultPreset);
    expect(validatePreset(defaultPreset).ok).toBe(true);
    expect(parsePresetJson(serializePreset(defaultPreset)).ok).toBe(true);
  });

  it("拒绝非法预设并检查重复实例 id", () => {
    const missingName = { ...defaultPreset, name: "" };
    expect(validatePreset(missingName).ok).toBe(false);
    expect(validatePreset({ ...defaultPreset, schema_version: 2 }).ok).toBe(false);
    expect(validatePreset({ ...defaultPreset, components: "bad" }).ok).toBe(false);
    const duplicate = {
      ...defaultPreset,
      components: [defaultPreset.components[0], defaultPreset.components[0]],
    };
    expect(validatePreset(duplicate).ok).toBe(false);
    const badPath = {
      ...defaultPreset,
      components: [
        {
          ...defaultPreset.components[0],
          binding: { path: "vehicle..speed" },
        },
      ],
    };
    expect(validatePreset(badPath).ok).toBe(false);
    expect(parsePresetJson("{bad").ok).toBe(false);
    expect(parsePresetJson(JSON.stringify({ ...defaultPreset, schema_version: 9 })).ok).toBe(false);
    expect(validatePreset({ ...defaultPreset, layout: { type: "grid", columns: 13 } }).ok).toBe(
      false,
    );
  });

  it("localStorage 保存、读取、清除与 Pinia 预设 Store", () => {
    expect(loadStoredPreset(localStorage)).toBeNull();
    expect(saveStoredPreset(defaultPreset, localStorage)).toBe(true);
    expect(loadStoredPreset(localStorage)).toEqual(defaultPreset);
    clearStoredPreset(localStorage);
    expect(loadStoredPreset(localStorage)).toBeNull();

    setActivePinia(createPinia());
    const store = usePresetStore();
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.importJson("{bad")).toBe(false);
    expect(store.importError).not.toBeNull();
    const renamed = { ...defaultPreset, name: "导入面板" };
    expect(store.importJson(JSON.stringify(renamed))).toBe(true);
    expect(store.preset.name).toBe("导入面板");
    expect(store.exportJson).toContain("导入面板");
    store.resetDefault();
    expect(store.preset.name).toBe(defaultPreset.name);
  });

  it("组件注册表校验配置并返回缺失/非法配置状态", () => {
    expect(listComponents().map((manifest) => manifest.id)).toEqual([
      "value_text",
      "progress_bar",
      "status_indicator",
      "boolean_indicator",
    ]);
    const value = resolveComponent("value_text", 1, { label: "速度" });
    expect(value.kind).toBe("ok");
    if (value.kind === "ok") {
      expect(validateComponentConfig(value.manifest, { unknown: true })).not.toEqual([]);
    }
    expect(resolveComponent("missing_widget", 1, {}).kind).toBe("missing");
    expect(resolveComponent("progress_bar", 1, { min: 1, max: 1 }).kind).toBe("invalid_config");
    expect(resolveComponent("status_indicator", 1, { mapping: { bad: {} } }).kind).toBe(
      "invalid_config",
    );
    expect(resolvePath({ a: { b: 2 } }, "a.b")).toBe(2);
    expect(resolvePath({ a: { b: 2 } }, "a.missing")).toBeUndefined();
    expect(resolvePath(null, "a.b")).toBeUndefined();
  });
});

describe("显示组件渲染", () => {
  const snapshot = readExample("v1/examples/snapshot.json");

  it("渲染默认预设中的四种显示组件并处理缺失/陈旧", () => {
    const state = snapshot.state as JsonObject;
    const wrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state },
    });
    expect(wrapper.text()).toContain("速度");
    expect(wrapper.text()).toContain("154.3");
    expect(wrapper.text()).toContain("m/s");
    expect(wrapper.text()).toContain("82%");
    expect(wrapper.text()).toContain("游戏内");
    expect(wrapper.text()).toContain("飞行中");

    const staleState = structuredClone(state);
    (staleState.frame as JsonObject).stale = true;
    const staleWrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state: staleState },
    });
    expect(staleWrapper.text()).toContain("STALE");

    const missingWrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state: null },
    });
    expect(missingWrapper.text()).toContain("—");
  });

  it("缺失组件与非法配置显示占位而不是整体失败", () => {
    const preset: Preset = {
      schema_version: 1,
      name: "占位测试",
      layout: { type: "grid", columns: 1 },
      components: [
        {
          id: "future",
          component: "future_widget",
          component_version: 2,
          config: {},
          binding: { path: "game.state" },
        },
        {
          id: "broken",
          component: "progress_bar",
          component_version: 1,
          config: { min: 1, max: 1 },
          binding: { path: "vehicle.health" },
        },
      ],
    };
    const wrapper = mount(PresetRenderer, { props: { preset, state: null } });
    expect(wrapper.text()).toContain("未注册组件 future_widget@2");
    expect(wrapper.text()).toContain("组件配置非法");
  });
});

describe("WebSocket 连接 Store 与配对页", () => {
  const snapshot = readExample("v1/examples/snapshot.json");
  const delta = readExample("v1/examples/delta.json");

  it("处理快照/增量、会话事件并在版本不连续时发送快照请求", () => {
    setActivePinia(createPinia());
    const connection = useRemoteConnection();
    const normalized = useNormalizedState();
    const session = useSessionStore();
    const socket = new FakeSocket();
    connection.connect(() => socket);
    expect(connection.status).toBe("connecting");
    socket.onopen?.(new Event("open"));
    expect(connection.status).toBe("connected");

    connection.handleMessage(JSON.stringify(snapshot));
    expect(normalized.version).toBe(1);
    expect(connection.sendSnapshotRequest("version_mismatch")).toMatchObject({
      schema_version: 1,
      type: "snapshot.request",
      reason: "version_mismatch",
    });

    const badDelta = { ...delta, base_version: 99, state_version: 100 };
    connection.handleMessage(JSON.stringify(badDelta));
    expect(normalized.needsSnapshot).toBe(true);
    const requests = socket.sent.map((text) => JSON.parse(text) as JsonObject);
    expect(requests.some((request) => request.type === "snapshot.request")).toBe(true);

    connection.handleMessage({
      schema_version: 1,
      type: "session.state",
      session: {
        permission: "controller",
        state: "active",
        issued_at: "2026-12-20T00:00:00.000Z",
        expires_at: "2026-12-20T01:00:00.000Z",
      },
    });
    expect(session.canControl).toBe(true);

    connection.disconnect();
    expect(connection.status).toBe("disconnected");
    expect(socket.closed).toBe(true);
  });

  it("配对页发起请求、显示核对码并在批准后跳转面板", async () => {
    vi.useFakeTimers();
    const pending = readExample("v1/examples/pair.pending.json");
    const result = readExample("v1/examples/pair.result.json");
    const sessionState = {
      schema_version: 1,
      type: "session.state",
      session: {
        permission: "viewer",
        state: "active",
        issued_at: "2026-12-20T00:00:30.000Z",
        expires_at: "2026-12-20T08:00:00.000Z",
      },
    };
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === "/api/pair/request") return fakeResponse(pending, 200);
      if (url === "/api/pair/status") return fakeResponse(result, 200);
      if (url === "/api/session") return fakeResponse(sessionState, 200);
      return fakeResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const pinia = createPinia();
    setActivePinia(pinia);
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: "/pair", name: "pair", component: PairView },
        { path: "/", name: "panel", component: { template: "<div>panel</div>" } },
      ],
    });
    await router.push("/pair");
    await router.isReady();
    const wrapper = mount(PairView, { global: { plugins: [pinia, router] } });

    const button = wrapper.findAll("button").find((item) => item.text().includes("开始配对"));
    expect(button).toBeDefined();
    await button?.trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-testid='verification-code']").text()).toBe("482913");

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("panel");
    wrapper.unmount();
  });
});
