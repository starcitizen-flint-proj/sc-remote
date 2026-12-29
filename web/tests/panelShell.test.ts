import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONTEXT_LABELS } from "../src/contexts";
import type { ContextChangedMessage } from "../src/contracts";
import { defaultPreset, defaultPresetEntries } from "../src/presets/defaultPreset";
import {
  CANVAS_SETTINGS_STORAGE_KEY,
  useCanvasStore,
} from "../src/stores/canvas";
import { useActionSpecsStore } from "../src/stores/actionSpecs";
import { useRemoteConnection } from "../src/stores/connection";
import { useContextStore } from "../src/stores/context";
import { useEditorStore } from "../src/stores/editor";
import { useNoticeStore } from "../src/stores/notices";
import { usePresetStore } from "../src/stores/preset";
import {
  PRESET_SELECTION_STORAGE_KEY,
  saveStoredPresetCollection,
  saveStoredPresetSelection,
} from "../src/presets/storage";

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("localStorage", storage);
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function seedManualOnly(): void {
  saveStoredPresetCollection(
    [{ id: "default", preset: structuredClone(defaultPreset) }],
    storage,
  );
}

function presetWith(name: string, contextId?: string) {
  return {
    ...structuredClone(defaultPreset),
    name,
    ...(contextId !== undefined ? { context_id: contextId } : {}),
  };
}

describe("多预设与上下文自动切换", () => {
  it("导入、手动选择钉住、上下文自动切换与解除钉住", () => {
    seedManualOnly();
    const store = usePresetStore();
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.presetOptions).toHaveLength(1);
    expect(store.pinned).toBe(false);

    expect(store.importJson(JSON.stringify(presetWith("徒步页", "on_foot")))).toBe(true);
    expect(store.preset.name).toBe("徒步页");
    expect(store.pinned).toBe(true);

    store.togglePin();
    expect(store.pinned).toBe(false);
    expect(store.importJson(JSON.stringify(presetWith("飞行页", "ship_flight")))).toBe(true);
    expect(store.preset.name).toBe("飞行页");
    expect(store.pinned).toBe(true);
    store.togglePin();
    expect(store.pinned).toBe(false);

    store.applyContext("on_foot");
    expect(store.preset.name).toBe("徒步页");
    expect(store.pinned).toBe(false);
    expect(store.notice?.kind).toBe("auto");

    store.applyContext("ship_flight");
    expect(store.preset.name).toBe("飞行页");
    expect(store.notice?.kind).toBe("auto");

    store.applyContext("mining");
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.notice?.kind).toBe("fallback");

    store.applyContext("on_foot");
    expect(store.preset.name).toBe("徒步页");

    store.togglePin();
    expect(store.pinned).toBe(true);
    store.applyContext("ship_flight");
    expect(store.preset.name).toBe("徒步页");
    expect(store.notice?.kind).toBe("pinned");

    store.togglePin();
    expect(store.pinned).toBe(false);
    expect(store.preset.name).toBe("飞行页");
  });

  it("重复 context_id 的导入与保存被拒绝", () => {
    seedManualOnly();
    const store = usePresetStore();
    expect(store.importJson(JSON.stringify(presetWith("徒步页", "on_foot")))).toBe(true);
    const before = store.presetOptions.length;
    expect(store.importJson(JSON.stringify(presetWith("重复徒步", "on_foot")))).toBe(false);
    expect(store.importError).toContain("context_id 冲突");
    expect(store.presetOptions).toHaveLength(before);

    const custom = presetWith("手动页");
    expect(store.importJson(JSON.stringify(custom))).toBe(true);
    expect(store.setPreset({ ...custom, context_id: "on_foot" })).toBe(false);
    expect(store.importError).toContain("context_id 冲突");
  });

  it("钉住状态与活动预设跨刷新持久化；失效活动预设回退为未钉住", () => {
    seedManualOnly();
    const store = usePresetStore();
    expect(store.importJson(JSON.stringify(presetWith("徒步页", "on_foot")))).toBe(true);
    store.togglePin();
    const importedId = store.activeId;
    store.applyContext("on_foot");

    setActivePinia(createPinia());
    const reloaded = usePresetStore();
    expect(reloaded.activeId).toBe(importedId);
    expect(reloaded.preset.name).toBe("徒步页");
    expect(reloaded.pinned).toBe(false);

    expect(reloaded.importJson(JSON.stringify(presetWith("飞行页", "ship_flight")))).toBe(true);
    const flightId = reloaded.activeId;
    setActivePinia(createPinia());
    const pinnedReload = usePresetStore();
    expect(pinnedReload.activeId).toBe(flightId);
    expect(pinnedReload.preset.name).toBe("飞行页");
    expect(pinnedReload.pinned).toBe(true);

    saveStoredPresetSelection(
      { active_preset_id: "missing-id", pinned: true },
      storage,
    );
    setActivePinia(createPinia());
    const fallback = usePresetStore();
    expect(fallback.pinned).toBe(false);
    expect(fallback.activeId).not.toBe("missing-id");
  });

  it("删除预设与恢复默认限制", () => {
    seedManualOnly();
    const store = usePresetStore();
    expect(store.deletePreset(store.activeId)).toBe(false);
    expect(store.importError).toContain("至少保留一个预设");
    expect(store.importJson(JSON.stringify(presetWith("飞行页", "ship_flight")))).toBe(true);
    const id = store.activeId;
    expect(store.deletePreset(id)).toBe(true);
    expect(store.presetOptions).toHaveLength(1);
    store.resetDefault();
    expect(store.presetOptions).toHaveLength(defaultPresetEntries.length);
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.pinned).toBe(true);
  });

  it("首次启动加载正式默认预设集合，上下文自动切换到对应场景预设", () => {
    const store = usePresetStore();
    expect(store.presetOptions).toHaveLength(defaultPresetEntries.length);
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.pinned).toBe(false);

    const expectedContexts = Object.keys(CONTEXT_LABELS);
    for (const contextId of expectedContexts) {
      store.applyContext(contextId);
      expect(store.preset.context_id).toBe(contextId);
      expect(store.preset.name).not.toBe(defaultPreset.name);
      expect(store.notice?.kind).toBe("auto");
    }
  });
});

describe("上下文 Store 与连接", () => {
  class FakeSocket {
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    send(): void {}
    close(): void {}
  }

  it("消费 context.changed 并在断开时清空", () => {
    vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost" } });
    const connection = useRemoteConnection();
    const context = useContextStore();
    const socket = new FakeSocket();
    connection.connect(() => socket);
    socket.onopen?.(new Event("open"));

    const message: ContextChangedMessage = {
      schema_version: 2,
      type: "context.changed",
      game_connection_id: "conn-1",
      state_version: 2,
      context_id: "ship_flight",
      previous_context_id: "on_foot",
      priority: 40,
      reason: "entered",
      occurred_at: "2026-12-20T00:00:00.050Z",
    };
    connection.handleMessage(message);
    expect(context.currentId).toBe("ship_flight");
    expect(context.previousId).toBe("on_foot");
    expect(context.reason).toBe("entered");
    expect(context.priority).toBe(40);

    connection.handleMessage({ ...message, priority: 200 });
    expect(context.currentId).toBe("ship_flight");
    expect(context.priority).toBe(40);

    connection.disconnect();
    expect(context.currentId).toBeNull();
  });
});

describe("画布缩放 Store", () => {
  it("默认 manual 100%，手动步进 5% 并夹取 50%–200%", () => {
    const canvas = useCanvasStore();
    expect(canvas.zoomMode).toBe("manual");
    expect(canvas.zoomPercent).toBe(100);
    canvas.stepZoom(0.05);
    expect(canvas.zoomPercent).toBe(105);
    expect(canvas.zoomMode).toBe("manual");
    canvas.stepZoom(5);
    expect(canvas.zoomPercent).toBe(200);
    canvas.stepZoom(-5);
    expect(canvas.zoomPercent).toBe(50);
    canvas.setManualZoom(1);
    expect(canvas.zoomPercent).toBe(100);
  });

  it("fit 按视口与画布计算、视口变化重算并夹取，手动调整保留生效比例", () => {
    const canvas = useCanvasStore();
    canvas.setLogicalSize(1000, 500);
    canvas.setViewport(800, 600);
    canvas.fitToScreen();
    expect(canvas.zoomMode).toBe("fit");
    expect(canvas.effectiveZoom).toBeCloseTo(0.8);
    expect(canvas.zoomPercent).toBe(80);

    canvas.setViewport(300, 600);
    expect(canvas.effectiveZoom).toBeCloseTo(0.5);

    canvas.setViewport(800, 600);
    canvas.stepZoom(0.05);
    expect(canvas.zoomMode).toBe("manual");
    expect(canvas.zoomPercent).toBe(85);

    setActivePinia(createPinia());
    const reloaded = useCanvasStore();
    expect(reloaded.zoomMode).toBe("manual");
    expect(reloaded.zoomPercent).toBe(85);
    expect(JSON.parse(storage.getItem(CANVAS_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      zoom_mode: "manual",
      zoom: 0.85,
    });
  });

  it("读取损坏或缺失的本地设置在范围内回退", () => {
    storage.setItem(CANVAS_SETTINGS_STORAGE_KEY, "{bad");
    expect(useCanvasStore().zoomPercent).toBe(100);
    storage.setItem(PRESET_SELECTION_STORAGE_KEY, "not-json");
    expect(usePresetStore().pinned).toBe(false);
  });
});


describe("编辑模式 Store", () => {
  function makeEditablePreset() {
    return {
      ...presetWith("编辑页"),
      layout: { type: "grid" as const, columns: 2, rows: 2, cell_size: 32 },
      components: [],
    };
  }

  it("添加组件、首个空位、无空位拒绝、撤销重做与即时持久化", () => {
    const presetStore = usePresetStore();
    expect(presetStore.setPreset(makeEditablePreset())).toBe(true);
    const editor = useEditorStore();
    editor.setEditing(true);

    expect(editor.addComponent("value")).toBeNull();
    expect(editor.error).toContain("没有足够空位");

    const first = editor.addComponent("tap");
    expect(first).toBe("tap-1");
    expect(presetStore.preset.components).toHaveLength(1);
    expect(presetStore.preset.components[0]?.placement).toEqual({ x: 0, y: 0, w: 2, h: 1 });
    expect(editor.selectedId).toBe("tap-1");

    const second = editor.addComponent("tap");
    expect(second).toBe("tap-2");
    expect(presetStore.preset.components[1]?.placement).toEqual({ x: 0, y: 1, w: 2, h: 1 });
    expect(editor.addComponent("tap")).toBeNull();
    expect(editor.error).toContain("没有足够空位");

    expect(editor.undo()).toBe(true);
    expect(presetStore.preset.components).toHaveLength(1);
    expect(editor.canRedo).toBe(true);
    expect(editor.redo()).toBe(true);
    expect(presetStore.preset.components).toHaveLength(2);

    expect(editor.moveComponentLayer("tap-1", "up")).toBe(true);
    expect(presetStore.preset.components.map((item) => item.id)).toEqual(["tap-2", "tap-1"]);
    expect(editor.moveComponentLayer("tap-1", "up")).toBe(true);
    expect(presetStore.preset.components.map((item) => item.id)).toEqual(["tap-2", "tap-1"]);

    expect(editor.moveComponentLayer("tap-1", "down")).toBe(true);
    expect(presetStore.preset.components.map((item) => item.id)).toEqual(["tap-1", "tap-2"]);
    expect(editor.setComponentPlacement("tap-1", { x: 0, y: 1, w: 2, h: 1 })).toBe(true);
    expect(editor.setComponentPlacement("tap-1", { x: 1, y: 0, w: 2, h: 1 })).toBe(false);
    expect(editor.error).toContain("超出网格列范围");

    expect(
      editor.updateComponentField("tap-1", "config", { label: "新动作", color: "Positive" }),
    ).toBe(true);
    expect(presetStore.preset.components[0]?.config).toMatchObject({ label: "新动作" });

    expect(editor.removeComponent("tap-2")).toBe(true);
    expect(presetStore.preset.components.map((item) => item.id)).toEqual(["tap-1"]);

    editor.setEditing(false);
    editor.setEditing(true);
    expect(editor.canUndo).toBe(false);
    expect(editor.selectedId).toBeNull();

    setActivePinia(createPinia());
    const reloaded = usePresetStore();
    expect(reloaded.preset.components).toHaveLength(1);
    expect(reloaded.preset.components[0]?.config).toMatchObject({ label: "新动作" });
  });

  it("元数据编辑校验并支持撤销", () => {
    const presetStore = usePresetStore();
    expect(presetStore.setPreset(makeEditablePreset())).toBe(true);
    const editor = useEditorStore();
    editor.setEditing(true);
    expect(
      editor.updatePresetMetadata((preset) => {
        preset.name = "新名称";
        preset.layout.columns = 3;
      }),
    ).toBe(true);
    expect(presetStore.preset.name).toBe("新名称");
    expect(presetStore.preset.layout.columns).toBe(3);

    expect(
      editor.updatePresetMetadata((preset) => {
        preset.name = "";
      }),
    ).toBe(false);
    expect(editor.error).not.toBeNull();
    expect(presetStore.preset.name).toBe("新名称");

    expect(editor.undo()).toBe(true);
    expect(presetStore.preset.name).toBe("编辑页");
    expect(presetStore.preset.layout.columns).toBe(2);
  });
});


describe("实时动作规格 Store", () => {
  class FakeSocket {
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    send(): void {}
    close(): void {}
  }

  it("消费 action.specs，整体替换、拒绝非法消息，断开清空", () => {
    vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost" } });
    const connection = useRemoteConnection();
    const specs = useActionSpecsStore();
    const socket = new FakeSocket();
    connection.connect(() => socket);
    socket.onopen?.(new Event("open"));

    connection.handleMessage({
      schema_version: 2,
      type: "action.specs",
      game_connection_id: "conn-spec-1",
      sent_at: "2026-12-20T00:00:00.000Z",
      actions: [
        { action_name: "v_lights", category: "lights", holdable: false },
        { action_name: "v_charge", category: "resource_network", holdable: true },
      ],
    });
    expect(specs.loaded).toBe(true);
    expect(specs.connectionId).toBe("conn-spec-1");
    expect(specs.getSpec("v_lights")).toEqual({
      action_name: "v_lights",
      category: "lights",
      holdable: false,
    });
    expect(specs.getSpec("v_charge")?.holdable).toBe(true);

    connection.handleMessage({
      schema_version: 2,
      type: "action.specs",
      sent_at: "2026-12-20T00:00:00.000Z",
      actions: [{ action_name: "v_charge", category: "resource_network", holdable: false }],
    });
    expect(specs.getSpec("v_lights")).toBeUndefined();
    expect(specs.getSpec("v_charge")?.holdable).toBe(false);
    expect(specs.connectionId).toBeNull();

    connection.handleMessage({
      schema_version: 2,
      type: "action.specs",
      sent_at: "2026-12-20T00:00:00.000Z",
      actions: [{ action_name: "v_scan", category: "scan", holdable: "yes" }],
    });
    expect(specs.getSpec("v_scan")).toBeUndefined();

    connection.disconnect();
    expect(specs.loaded).toBe(false);
    expect(specs.getSpec("v_charge")).toBeUndefined();
  });
});


describe("全局提示队列", () => {
  it("同一时刻只展示一条、相同提示去重、关闭后按顺序推进与清空", () => {
    const store = useNoticeStore();
    expect(store.current).toBeNull();
    store.push({ scene: "rate_limit" });
    store.push({ scene: "rate_limit" });
    store.push({ scene: "unavailable", reason: "permission" });
    store.push({ scene: "unavailable", reason: "permission" });
    store.push({ scene: "unavailable", reason: "state" });
    store.push({ scene: "result_unknown" });
    expect(store.current).toMatchObject({ scene: "rate_limit" });
    expect(store.pending).toHaveLength(3);
    expect(store.pending.map((item) => item.scene)).toEqual([
      "unavailable",
      "unavailable",
      "result_unknown",
    ]);

    const firstId = store.current?.id;
    store.dismiss(firstId);
    expect(store.current).toMatchObject({ scene: "unavailable", reason: "permission" });
    store.dismiss();
    expect(store.current).toMatchObject({ scene: "unavailable", reason: "state" });
    store.dismiss();
    expect(store.current).toMatchObject({ scene: "result_unknown" });
    expect(store.pending).toEqual([]);
    store.dismiss();
    expect(store.current).toBeNull();

    store.push({ scene: "send_failed" });
    store.push({ scene: "rate_limit" });
    store.push({ scene: "result_unknown" });
    const target = store.pending[0]?.id;
    expect(target).toBeDefined();
    store.dismiss(target);
    expect(store.current).toMatchObject({ scene: "send_failed" });
    expect(store.pending).toHaveLength(1);
    store.dismiss(store.current?.id);
    expect(store.current).toMatchObject({ scene: "result_unknown" });
    store.dismiss();
    expect(store.current).toBeNull();

    store.push({ scene: "rate_limit" });
    store.reset();
    expect(store.current).toBeNull();
    expect(store.pending).toEqual([]);
  });

  it("排队上限保留最近的待显示项", () => {
    const store = useNoticeStore();
    store.push({ scene: "rate_limit" });
    for (let i = 0; i < 15; i += 1) {
      store.push({ scene: "unavailable", text: `原因 ${i}`, reason: "state" });
    }
    expect(store.pending.length).toBeLessThanOrEqual(10);
    expect(store.pending.at(-1)?.text).toBe("原因 14");
  });
});
