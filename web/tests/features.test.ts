// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import PresetRenderer from "../src/components/PresetRenderer.vue";
import { listComponents, resolveComponent, validateComponentConfig } from "../src/components/registry";
import type { JsonObject } from "../src/contracts";
import { CONTEXT_LABELS } from "../src/contexts";
import { defaultPreset, defaultPresetEntries } from "../src/presets/defaultPreset";
import { resolvePath } from "../src/presets/path";
import { parsePresetJson, serializePreset, validatePreset } from "../src/presets/schema";
import { clearStoredPreset, loadStoredPreset, saveStoredPreset } from "../src/presets/storage";
import type { Preset } from "../src/presets/types";
import PairView from "../src/views/PairView.vue";
import { useActionRuntime } from "../src/stores/actionRuntime";
import { useActionSpecsStore } from "../src/stores/actionSpecs";
import { useRemoteConnection } from "../src/stores/connection";
import { useNoticeStore } from "../src/stores/notices";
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


async function fireTrusted(
  target: EventTarget,
  type: "click" | "pointerdown" | "pointerup" | "pointerleave" | "pointercancel",
  options: { pointerId?: number; button?: number } = {},
): Promise<void> {
  let event: Event;
  if (type === "click") {
    event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  } else {
    const Ctor = (globalThis as unknown as { PointerEvent?: typeof MouseEvent }).PointerEvent;
    event = new (Ctor ?? MouseEvent)(type, {
      bubbles: true,
      cancelable: true,
      button: options.button ?? 0,
      pointerId: options.pointerId ?? 1,
    } as MouseEventInit);
    Object.defineProperty(event, "pointerId", { value: options.pointerId ?? 1 });
  }
  Object.defineProperty(event, "isTrusted", { value: true });
  target.dispatchEvent(event);
  await nextTick();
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
  it("默认预设集合与契约示例有效且一致", () => {
    const example = readExample("presets/v1/examples/default.json");
    const validated = validatePreset(example);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.preset).toEqual(defaultPreset);
    expect(validatePreset(defaultPreset).ok).toBe(true);
    expect(parsePresetJson(serializePreset(defaultPreset)).ok).toBe(true);

    const collection = readExample("presets/v1/defaults.json") as unknown as {
      version: number;
      presets: Array<{ id: string; preset: Preset }>;
    };
    expect(collection.version).toBe(1);
    expect(defaultPresetEntries.map((entry) => entry.id)).toEqual(
      collection.presets.map((entry) => entry.id),
    );
    const contextIds: string[] = [];
    const usedComponents = new Set<string>();
    for (const entry of defaultPresetEntries) {
      const result = validatePreset(entry.preset);
      expect(result.ok, `默认预设 ${entry.id} 无效`).toBe(true);
      if (!result.ok) continue;
      expect(result.diagnostics.filter((item) => item.severity === "warning")).toEqual([]);
      if (entry.preset.context_id !== undefined) contextIds.push(entry.preset.context_id);
      const { layout } = entry.preset;
      expect(layout.columns).toBe(16);
      expect(layout.rows).toBe(24);
      expect(layout.cell_size).toBe(60);
      for (const component of entry.preset.components) {
        usedComponents.add(component.component);
        expect(component.placement.y + component.placement.h).toBeLessThanOrEqual(layout.rows / 2);
        if (component.component === "switch") {
          expect(component.binding?.enabled_path).toBe("");
          expect(component.binding?.enabled_cases).toEqual([]);
        }
      }
    }
    expect(contextIds.sort()).toEqual(Object.keys(CONTEXT_LABELS).sort());
    const allComponents = [
      "title",
      "text",
      "icon",
      "line",
      "value",
      "progress_bar",
      "progress_segmented",
      "progress_fill",
      "progress_circle",
      "progress_circle_segmented",
      "trace",
      "lamp",
      "tap",
      "hold",
      "timed_hold",
      "confirm",
      "switch",
    ];
    expect([...usedComponents].sort()).toEqual(allComponents.sort());
  });

  it("拒绝非法预设并检查重复实例 id、网格越界与数值配置", () => {
    expect(validatePreset({ ...defaultPreset, name: "" }).ok).toBe(false);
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
    expect(validatePreset({ ...defaultPreset, layout: { type: "grid", columns: 0 } }).ok).toBe(false);

    const columns = defaultPreset.layout.columns;
    const outOfBounds = {
      ...defaultPreset,
      components: [
        { ...defaultPreset.components[0], placement: { x: columns - 1, y: 0, w: 4, h: 2 } },
      ],
    };
    expect(validatePreset(outOfBounds).ok).toBe(false);

    const progressComponent = defaultPreset.components.find(
      (component) => component.component === "progress_bar",
    );
    expect(progressComponent).toBeDefined();
    if (!progressComponent) return;

    const badProgress = {
      ...defaultPreset,
      components: [
        {
          ...progressComponent,
          config: { label: "氢燃料", min: 1, max: 1 },
        },
      ],
    };
    expect(validatePreset(badProgress).ok).toBe(false);

    const conflictingProgress = {
      ...defaultPreset,
      components: [
        {
          ...progressComponent,
          config: { label: "氢燃料", multiply: 100, show_percentage: true },
        },
      ],
    };
    expect(validatePreset(conflictingProgress).ok).toBe(false);

    const blankEnabledSwitch = {
      id: "blank-enabled",
      component: "switch",
      component_version: 1,
      placement: { x: 0, y: 0, w: 2, h: 1 },
      config: { label: "测试开关", orientation: "auto" },
      binding: {
        path: "vehicle.lights_enabled",
        cases: [
          { match: { eq: true }, state: "on" },
          { match: { eq: false }, state: "off" },
        ],
        default: { state: "off" },
        enabled_path: "",
        enabled_cases: [],
      },
      action: {
        on: { action_name: "v_lights" },
        off: { action_name: "v_lights" },
      },
    };
    expect(validatePreset({ ...defaultPreset, components: [blankEnabledSwitch] }).ok).toBe(true);
    const nonBlankEmptyCases = {
      ...blankEnabledSwitch,
      binding: { ...blankEnabledSwitch.binding, enabled_path: "vehicle.lights_enabled" },
    };
    expect(validatePreset({ ...defaultPreset, components: [nonBlankEmptyCases] }).ok).toBe(false);
  });

  it("校验输入组件动作绑定、switch 四态绑定与可用性拆分", () => {
    const example = readExample("presets/v1/examples/action-buttons.json");
    const validated = validatePreset(example);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.preset.components.map((item) => item.component)).toEqual([
      "tap",
      "hold",
      "timed_hold",
      "confirm",
      "switch",
    ]);

    const byId = (id: string) => {
      const found = validated.preset.components.find((item) => item.id === id);
      if (!found) throw new Error(`缺少示例组件 ${id}`);
      return found;
    };
    const replace = (component: unknown) => ({
      ...validated.preset,
      components: [component],
    });

    const scan = byId("scan");
    expect(validatePreset(replace({ ...scan, action: { action_name: "v_scan" } })).ok).toBe(false);

    const tapLights = byId("lights");
    expect(
      validatePreset(replace({ ...tapLights, action: { action_name: "toggleEquipHelmet" } })).ok,
    ).toBe(true);

    const jump = byId("jump");
    expect(validatePreset(replace({ ...jump, action: { action_name: "v_jump" } })).ok).toBe(false);

    const coupled = byId("coupled");
    expect(
      validatePreset(replace({ ...coupled, action: { action_name: "v_lights" } })).ok,
    ).toBe(false);
    expect(
      validatePreset(
        replace({
          ...coupled,
          binding: {
            path: "vehicle.flight.settings.ifcs_coupled.active",
            cases: [{ match: { eq: true }, state: "on" }],
            default: { state: "off" },
            enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
          },
        }),
      ).ok,
    ).toBe(false);
    expect(
      validatePreset(
        replace({
          ...coupled,
          binding: {
            path: "vehicle.flight.settings.ifcs_coupled.active",
            cases: [{ match: { eq: true }, state: "on", enabled: true }],
            default: { state: "off" },
            enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
            enabled_cases: [{ match: { eq: true }, enabled: true }],
          },
        }),
      ).ok,
    ).toBe(false);

    const lights = byId("lights");
    expect(
      validatePreset(
        replace({
          ...lights,
          binding: {
            path: "vehicle.lights_enabled",
            cases: [{ match: { eq: true }, label: "开", available: true }],
            default: { available: false },
            enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
            enabled_cases: [{ match: { eq: true }, enabled: true }],
          },
        }),
      ).ok,
    ).toBe(false);
    expect(
      validatePreset(
        replace({
          ...lights,
          binding: {
            path: "vehicle.lights_enabled",
            cases: [{ match: { eq: true }, label: "开" }],
            default: { label: "默认" },
            enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
          },
        }),
      ).ok,
    ).toBe(false);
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
      "title",
      "text",
      "icon",
      "line",
      "value",
      "progress_bar",
      "progress_segmented",
      "progress_fill",
      "progress_circle",
      "progress_circle_segmented",
      "trace",
      "lamp",
      "tap",
      "hold",
      "timed_hold",
      "confirm",
      "switch",
    ]);
    const value = resolveComponent("value", 1, { label: "速度" }, { path: "a.b" });
    expect(value.kind).toBe("ok");
    if (value.kind === "ok") {
      expect(validateComponentConfig(value.manifest, { unknown: true })).not.toEqual([]);
    }
    expect(resolveComponent("missing_widget", 1, {}).kind).toBe("missing");
    expect(
      resolveComponent("progress_bar", 1, { color: "NotAColor" }, { path: "a.b" }).kind,
    ).toBe("invalid_config");
    expect(
      resolveComponent("tap", 1, {}, undefined, { action_name: "v_lights" }).kind,
    ).toBe("ok");
    expect(resolveComponent("tap", 1, {}).kind).toBe("invalid_config");
    expect(
      resolveComponent("value", 1, {}, { path: "a.b" }, { action_name: "v_lights" }).kind,
    ).toBe("invalid_config");
    expect(
      resolveComponent("switch", 1, { label: "开关" }, undefined, {
        on: { action_name: "v_lights" },
        off: { action_name: "v_lights" },
      }).kind,
    ).toBe("invalid_config");
    expect(resolvePath({ a: { b: 2 } }, "a.b")).toBe(2);
    expect(resolvePath({ a: { b: 2 } }, "a.missing")).toBeUndefined();
    expect(resolvePath(null, "a.b")).toBeUndefined();
  });
});

describe("显示组件渲染", () => {
  const snapshot = readExample("v2/examples/snapshot.json");

  it("渲染默认预设中的显示组件并处理缺失/陈旧", () => {
    const state = snapshot.state as JsonObject;
    const wrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state },
    });
    expect(wrapper.text()).toContain("速度");
    expect(wrapper.text()).toContain("154.3");
    expect(wrapper.text()).toContain("m/s");
    expect(wrapper.text()).toContain("82%");
    expect(wrapper.text()).toContain("游戏状态");
    expect(wrapper.text()).toContain("游戏内");
    expect(wrapper.text()).toContain("着陆状态");
    expect(wrapper.text()).toContain("飞行中");

    const staleState = structuredClone(state);
    (staleState.frame as JsonObject).stale = true;
    const staleWrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state: staleState },
    });
    expect(staleWrapper.text()).not.toContain("154.3");
    expect(staleWrapper.text()).toContain("--");

    const missingWrapper = mount(PresetRenderer, {
      props: { preset: defaultPreset, state: null },
    });
    expect(missingWrapper.text()).toContain("--");
  });

  it("缺失组件与非法配置显示占位而不是整体失败", () => {
    const layout = { type: "grid" as const, columns: 24, rows: 12, cell_size: 32 };
    const style = { border: false, background: true };
    const preset: Preset = {
      schema_version: 1,
      name: "占位测试",
      style,
      layout,
      components: [
        {
          id: "future",
          component: "future_widget",
          component_version: 2,
          placement: { x: 0, y: 0, w: 2, h: 1 },
          config: {},
          binding: { path: "game.state" },
        },
        {
          id: "broken",
          component: "progress_bar",
          component_version: 1,
          placement: { x: 2, y: 0, w: 2, h: 1 },
          config: { color: "NotAColor" },
          binding: { path: "vehicle.health" },
        },
      ],
    };
    const wrapper = mount(PresetRenderer, { props: { preset, state: null } });
    expect(wrapper.text()).toContain("未知组件：future_widget@2");
    expect(wrapper.text()).toContain("配置无效：");
  });

  it("编辑模式显示网格边界描边，运行态隐藏", () => {
    const layout = { type: "grid" as const, columns: 4, rows: 3, cell_size: 20 };
    const preset: Preset = {
      schema_version: 1,
      name: "网格测试",
      style: { border: false, background: true },
      layout,
      components: [],
    };
    const editing = mount(PresetRenderer, {
      props: { preset, state: null, editing: true },
    });
    const grid = editing.find("[data-testid='edit-grid']");
    expect(grid.exists()).toBe(true);
    expect((grid.element as HTMLElement).style.getPropertyValue("--preset-grid-step")).toBe("20px");
    expect(editing.find(".preset-canvas").classes()).toContain("preset-canvas--editing");

    const running = mount(PresetRenderer, {
      props: { preset, state: null, editing: false },
    });
    expect(running.find("[data-testid='edit-grid']").exists()).toBe(false);
  });
});

describe("通用输入组件动作交互", () => {
  const snapshot = readExample("v2/examples/snapshot.json");

  function actionPreset(): Preset {
    const result = validatePreset(readExample("presets/v1/examples/action-buttons.json"));
    if (!result.ok) throw new Error(result.errors.join("; "));
    return result.preset;
  }

  function setupActionContext(permission: "controller" | "viewer" = "controller") {
    const pinia = createPinia();
    setActivePinia(pinia);
    const session = useSessionStore();
    session.setSession({
      permission,
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    });
    const connection = useRemoteConnection();
    const socket = new FakeSocket();
    connection.connect(() => socket);
    socket.onopen?.(new Event("open"));
    return { pinia, session, connection, socket };
  }

  it("tap 点击直接发送动作命令并接收结果反馈", async () => {
    const { pinia, connection, socket } = setupActionContext();
    const wrapper = mount(PresetRenderer, {
      props: { preset: actionPreset(), state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-lights'] button");
    await fireTrusted(button.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    const command = JSON.parse(socket.sent[0] ?? "{}") as JsonObject;
    expect(command.type).toBe("action.command");
    expect(command.action_name).toBe("v_lights");
    expect(command.hold_ms).toBeUndefined();
    expect(typeof command.request_id).toBe("string");
    connection.handleMessage({
      schema_version: 2,
      type: "action.result",
      request_id: command.request_id,
      action_name: "v_lights",
      outcome: "ok",
      message: "",
    });
    await flushPromises();
    expect(useActionRuntime().feedbacks[String(command.request_id)]?.outcome).toBe("ok");
    wrapper.unmount();
  });

  it("confirm 需要窗口内二次点击才发送，超时只取消", async () => {
    const { pinia, connection, socket } = setupActionContext();
    const preset = actionPreset();
    const jump = preset.components.find((item) => item.id === "jump");
    if (!jump) throw new Error("缺少 confirm 示例");
    jump.action = { action_name: "v_quantum_jump", confirm_window_ms: 40 };
    const wrapper = mount(PresetRenderer, {
      props: { preset, state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-jump'] button");
    await fireTrusted(button.element, "click");
    expect(button.attributes("data-state")).toBe("armed");
    expect(socket.sent).toEqual([]);
    await vi.waitFor(
      () => {
        expect(button.attributes("data-state")).toBe("idle");
      },
      { timeout: 2000, interval: 20 },
    );
    expect(socket.sent).toEqual([]);

    await fireTrusted(button.element, "click");
    await fireTrusted(button.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    const command = JSON.parse(socket.sent[0] ?? "{}") as JsonObject;
    expect(command.action_name).toBe("v_quantum_jump");
    connection.handleMessage({
      schema_version: 2,
      type: "action.result",
      request_id: command.request_id,
      action_name: "v_quantum_jump",
      outcome: "ok",
      message: "",
    });
    wrapper.unmount();
  });

  it("timed_hold 按下发送固定 hold_ms，5 秒无结果标记未知并提示且不自动重试", async () => {
    vi.useFakeTimers();
    const { pinia, connection, socket } = setupActionContext();
    const wrapper = mount(PresetRenderer, {
      props: { preset: actionPreset(), state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-scan'] button");
    await fireTrusted(button.element, "pointerdown");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    const command = JSON.parse(socket.sent[0] ?? "{}") as JsonObject;
    expect(command.action_name).toBe("v_scan");
    expect(command.hold_ms).toBe(800);

    await vi.advanceTimersByTimeAsync(5000);
    await flushPromises();
    expect(useActionRuntime().feedbacks[String(command.request_id)]?.outcome).toBe(
      "result_unknown",
    );
    expect(useNoticeStore().current).toMatchObject({ scene: "result_unknown" });
    expect(socket.sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect(socket.sent).toHaveLength(1);
    connection.handleMessage({
      schema_version: 2,
      type: "action.result",
      request_id: command.request_id,
      action_name: "v_scan",
      outcome: "ok",
    });
    wrapper.unmount();
  });

  it("switch 按遥测状态决定方向并处理四态可用性", async () => {
    const { pinia, socket } = setupActionContext();
    const preset = actionPreset();
    const state = structuredClone(snapshot.state) as JsonObject;
    const wrapper = mount(PresetRenderer, {
      props: { preset, state },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-coupled'] button");
    expect(button.attributes("data-state")).toBe("on");
    await fireTrusted(button.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    const command = JSON.parse(socket.sent[0] ?? "{}") as JsonObject;
    expect(command.action_name).toBe("v_ifcs_vector_decoupling_toggle");

    const disabledState = structuredClone(snapshot.state) as JsonObject;
    const settings = (((disabledState.vehicle as JsonObject).flight as JsonObject).settings as JsonObject);
    settings.ifcs_coupled = { enabled: false, active: true };
    await wrapper.setProps({ state: disabledState });
    await nextTick();
    expect(button.attributes("data-state")).toBe("on");
    expect(button.classes()).toContain("ui-btn--disabled");
    wrapper.unmount();
  });

  it("按实时动作规格处理 holdable：tap/confirm 发 50ms，hold/timed_hold/switch 已知违规时禁用", async () => {
    const { pinia, socket } = setupActionContext();
    const specs = useActionSpecsStore();
    specs.apply({
      schema_version: 2,
      type: "action.specs",
      game_connection_id: "conn-1",
      sent_at: "2026-12-20T00:00:00.000Z",
      actions: [
        { action_name: "v_lights", category: "lights", holdable: true },
        { action_name: "v_invoke_ping", category: "scan", holdable: false },
        { action_name: "v_scan", category: "scan", holdable: false },
        { action_name: "v_ifcs_vector_decoupling_toggle", category: "ifcs", holdable: true },
      ],
    });
    const wrapper = mount(PresetRenderer, {
      props: { preset: actionPreset(), state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });

    await fireTrusted(wrapper.find("[data-testid='action-lights'] button").element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    const tapCommand = JSON.parse(socket.sent[0] ?? "{}") as JsonObject;
    expect(tapCommand.action_name).toBe("v_lights");
    expect(tapCommand.hold_ms).toBe(50);

    const scanButton = wrapper.find("[data-testid='action-scan'] button");
    expect(scanButton.classes()).toContain("ui-btn--disabled");
    await fireTrusted(scanButton.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    expect(useNoticeStore().current).toMatchObject({ scene: "unavailable", reason: "state" });

    const switchButton = wrapper.find("[data-testid='action-coupled'] button");
    expect(switchButton.classes()).toContain("ui-btn--disabled");

    const confirmButton = wrapper.find("[data-testid='action-jump'] button");
    await fireTrusted(confirmButton.element, "click");
    await fireTrusted(confirmButton.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(2);
    const confirmCommand = JSON.parse(socket.sent[1] ?? "{}") as JsonObject;
    expect(confirmCommand.action_name).toBe("v_quantum_jump");
    expect(confirmCommand.hold_ms).toBeUndefined();
    wrapper.unmount();
  });

  it("Viewer 禁用、点击只提示不可用原因", async () => {
    const viewerContext = setupActionContext("viewer");
    const wrapper = mount(PresetRenderer, {
      props: { preset: actionPreset(), state: snapshot.state as JsonObject },
      global: { plugins: [viewerContext.pinia] },
    });
    const button = wrapper.find("[data-testid='action-lights'] button");
    expect(button.classes()).toContain("ui-btn--disabled");
    await fireTrusted(button.element, "click");
    await flushPromises();
    expect(viewerContext.socket.sent).toEqual([]);
    expect(useNoticeStore().current).toMatchObject({ scene: "unavailable", reason: "permission" });
    wrapper.unmount();
  });

  it("hold 经真实指针事件按实际时长发送，移出/第二指/编辑均不误发", async () => {
    const { pinia, connection, socket } = setupActionContext();
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(PresetRenderer, {
      props: { preset: actionPreset(), state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-ping'] button");
    const finishOk = (): void => {
      const command = JSON.parse(socket.sent[socket.sent.length - 1] ?? "{}") as JsonObject;
      connection.handleMessage({
        schema_version: 2,
        type: "action.result",
        request_id: command.request_id,
        action_name: command.action_name ?? "v_invoke_ping",
        outcome: "ok",
        message: "",
      });
    };

    await fireTrusted(button.element, "pointerdown", { pointerId: 1 });
    now = 1350;
    await fireTrusted(window, "pointerup", { pointerId: 1 });
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    expect(JSON.parse(socket.sent[0] ?? "{}")).toMatchObject({
      action_name: "v_invoke_ping",
      hold_ms: 350,
    });
    finishOk();
    await flushPromises();

    // pointerleave 取消：松开不发送
    await fireTrusted(button.element, "pointerdown", { pointerId: 2 });
    await fireTrusted(button.element, "pointerleave", { pointerId: 2 });
    now = 2100;
    await fireTrusted(window, "pointerup", { pointerId: 2 });
    await flushPromises();
    expect(socket.sent).toHaveLength(1);

    // 第二根手指不能结束第一根的计时
    now = 3000;
    await fireTrusted(button.element, "pointerdown", { pointerId: 3 });
    await fireTrusted(button.element, "pointerdown", { pointerId: 4 });
    now = 3250;
    await fireTrusted(window, "pointerup", { pointerId: 4 });
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    await fireTrusted(window, "pointerup", { pointerId: 3 });
    await flushPromises();
    expect(socket.sent).toHaveLength(2);
    expect(JSON.parse(socket.sent[1] ?? "{}")).toMatchObject({
      action_name: "v_invoke_ping",
      hold_ms: 250,
    });
    finishOk();
    await flushPromises();

    // 进入编辑取消按压，编辑态再按下也不发送
    await fireTrusted(button.element, "pointerdown", { pointerId: 5 });
    await wrapper.setProps({ editing: true });
    now = 4000;
    await fireTrusted(window, "pointerup", { pointerId: 5 });
    await flushPromises();
    expect(socket.sent).toHaveLength(2);
    await fireTrusted(button.element, "pointerdown", { pointerId: 6 });
    await fireTrusted(window, "pointerup", { pointerId: 6 });
    expect(socket.sent).toHaveLength(2);
    wrapper.unmount();
  });

  it("confirm 普通状态更新不重置确认态，编辑/降权/预设切换取消且不发", async () => {
    const { pinia, session, socket } = setupActionContext();
    const preset = actionPreset();
    const jump = preset.components.find((item) => item.id === "jump");
    if (!jump) throw new Error("缺少 confirm 示例");
    jump.action = { action_name: "v_quantum_jump", confirm_window_ms: 500 };

    // 普通状态更新不重建控制器 / 不清空 armed
    const wrapper = mount(PresetRenderer, {
      props: { preset, presetKey: "preset-a", state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const button = wrapper.find("[data-testid='action-jump'] button");
    await fireTrusted(button.element, "click");
    expect(button.attributes("data-state")).toBe("armed");
    await wrapper.setProps({ state: structuredClone(snapshot.state as JsonObject) });
    await nextTick();
    expect(button.attributes("data-state")).toBe("armed");
    await fireTrusted(button.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    expect(JSON.parse(socket.sent[0] ?? "{}")).toMatchObject({
      action_name: "v_quantum_jump",
    });
    wrapper.unmount();

    // 进入编辑取消已打开确认窗口
    const editingWrapper = mount(PresetRenderer, {
      props: { preset, state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const editingButton = editingWrapper.find("[data-testid='action-jump'] button");
    await fireTrusted(editingButton.element, "click");
    expect(editingButton.attributes("data-state")).toBe("armed");
    await editingWrapper.setProps({ editing: true });
    expect(editingButton.attributes("data-state")).not.toBe("armed");
    await fireTrusted(editingButton.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    editingWrapper.unmount();

    // 权限降权取消确认并进入禁用态
    const downgradeWrapper = mount(PresetRenderer, {
      props: { preset, state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    const downgradeButton = downgradeWrapper.find("[data-testid='action-jump'] button");
    await fireTrusted(downgradeButton.element, "click");
    expect(downgradeButton.attributes("data-state")).toBe("armed");
    session.setSession({
      permission: "viewer",
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    });
    await nextTick();
    expect(downgradeButton.attributes("data-state")).not.toBe("armed");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    await vi.waitFor(() => {
      expect(downgradeButton.attributes("data-state")).toBe("idle");
    });
    await fireTrusted(downgradeButton.element, "click");
    await flushPromises();
    expect(socket.sent).toHaveLength(1);
    expect(useNoticeStore().current).toMatchObject({ scene: "unavailable", reason: "permission" });
    downgradeWrapper.unmount();

    // 预设切换：相同实例 ID 也按预设身份重建控制器，旧确认态取消
    session.setSession({
      permission: "controller",
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    });
    const presetWrapper = mount(PresetRenderer, {
      props: { preset, presetKey: "preset-a", state: snapshot.state as JsonObject },
      global: { plugins: [pinia] },
    });
    await fireTrusted(presetWrapper.find("[data-testid='action-jump'] button").element, "click");
    expect(presetWrapper.find("[data-testid='action-jump'] button").attributes("data-state")).toBe(
      "armed",
    );
    await presetWrapper.setProps({ presetKey: "preset-b" });
    await nextTick();
    expect(presetWrapper.find("[data-testid='action-jump'] button").attributes("data-state")).toBe(
      "idle",
    );
    await fireTrusted(presetWrapper.find("[data-testid='action-jump'] button").element, "click");
    expect(socket.sent).toHaveLength(1);
    presetWrapper.unmount();
  });
});

describe("WebSocket 连接 Store 与配对页", () => {
  const snapshot = readExample("v2/examples/snapshot.json");
  const delta = readExample("v2/examples/delta.json");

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
      schema_version: 2,
      type: "snapshot.request",
      reason: "version_mismatch",
    });

    const badDelta = { ...delta, base_version: 99, state_version: 100 };
    connection.handleMessage(JSON.stringify(badDelta));
    expect(normalized.needsSnapshot).toBe(true);
    const requests = socket.sent.map((text) => JSON.parse(text) as JsonObject);
    expect(requests.some((request) => request.type === "snapshot.request")).toBe(true);

    connection.handleMessage({
      schema_version: 2,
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
    const pending = readExample("v2/examples/pair.pending.json");
    const result = readExample("v2/examples/pair.result.json");
    const sessionState = {
      schema_version: 2,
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
