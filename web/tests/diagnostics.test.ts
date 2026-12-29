// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { describeDeviceLabel } from "../src/api/pairing";
import PanelSettingsDrawer from "../src/components/PanelSettingsDrawer.vue";
import type { ContextChangedMessage } from "../src/contracts";
import { useActionSpecsStore } from "../src/stores/actionSpecs";
import { useRemoteConnection } from "../src/stores/connection";
import { useContextStore } from "../src/stores/context";
import { useNormalizedState } from "../src/stores/normalizedState";
import { usePresetStore } from "../src/stores/preset";
import { useSessionStore } from "../src/stores/session";

class FakeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  send(): void {}
  close(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("面板连接诊断摘要", () => {
  it("设置抽屉展示连接、上下文、状态版本与动作规格摘要", () => {
    vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost" } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ default: "DEFAULT", themes: [], manufacturer_themes: {} }),
      })),
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const session = useSessionStore();
    session.setSession({
      permission: "controller",
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    });
    const connection = useRemoteConnection();
    const socket = new FakeSocket();
    connection.connect(() => socket);
    socket.onopen?.(new Event("open"));
    const snapshot = JSON.parse(
      readFileSync(resolve(process.cwd(), "../contracts/v2/examples/snapshot.json"), "utf8"),
    ) as { state: Record<string, unknown> };
    connection.handleMessage({
      schema_version: 2,
      type: "snapshot",
      game_connection_id: "conn-diag",
      state_version: 3,
      sent_at: "2026-12-20T00:00:00.000Z",
      state: snapshot.state,
    });
    connection.handleMessage({
      schema_version: 2,
      type: "action.specs",
      sent_at: "2026-12-20T00:00:00.000Z",
      game_connection_id: "conn-diag",
      actions: [
        { action_name: "v_lights", category: "lights", holdable: false },
        { action_name: "v_charge", category: "power", holdable: true },
      ],
    });
    useContextStore().apply({
      schema_version: 2,
      type: "context.changed",
      game_connection_id: "conn-diag",
      state_version: 3,
      context_id: "ship_flight",
      previous_context_id: "on_foot",
      priority: 50,
      reason: "entered",
      occurred_at: "2026-12-20T00:00:00.000Z",
    } as ContextChangedMessage);
    const preset = usePresetStore();
    preset.applyContext("ship_flight");

    expect(useNormalizedState().version).toBe(3);
    const wrapper = mount(PanelSettingsDrawer, {
      props: { open: true },
      global: { plugins: [pinia] },
    });
    const section = wrapper.find("[data-testid='connection-diagnostics']");
    expect(section.exists()).toBe(true);
    expect(section.text()).toContain("已连接");
    expect(section.text()).toContain("控制权限");
    expect(section.text()).toContain("v3");
    expect(section.find("[data-testid='diag-game-connection']").text()).toBe("conn-diag");
    expect(section.find("[data-testid='diag-context']").text()).toBe("舰船飞行（ship_flight）");
    expect(section.text()).toContain("entered · 优先级 50");
    expect(section.find("[data-testid='diag-action-specs']").text()).toBe("2 项（可按住 1）");
    expect(section.find("[data-testid='diag-preset']").text()).toBe("舰船飞行（舰船飞行）");

    connection.disconnect();
    wrapper.unmount();
    expect(useActionSpecsStore().loaded).toBe(false);
  });

  it("设备标签仅取平台与浏览器标识并截断到契约上限", () => {
    vi.stubGlobal("navigator", {
      platform: "Linux x86_64",
      userAgent: `Mozilla/5.0 ${"x".repeat(120)}`,
    });
    const label = describeDeviceLabel();
    expect(label).toBeDefined();
    expect(label?.startsWith("Linux x86_64 · Mozilla/5.0")).toBe(true);
    expect(label?.length).toBe(64);

    vi.stubGlobal("navigator", { platform: "", userAgent: "" });
    expect(describeDeviceLabel()).toBeUndefined();
  });
});
