import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContextChangedMessage } from "../src/contracts";
import { defaultPreset } from "../src/presets/defaultPreset";
import {
  CANVAS_SETTINGS_STORAGE_KEY,
  useCanvasStore,
} from "../src/stores/canvas";
import { useRemoteConnection } from "../src/stores/connection";
import { useContextStore } from "../src/stores/context";
import { usePresetStore } from "../src/stores/preset";
import {
  PRESET_SELECTION_STORAGE_KEY,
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

function presetWith(name: string, contextId?: string) {
  return {
    ...structuredClone(defaultPreset),
    name,
    ...(contextId !== undefined ? { context_id: contextId } : {}),
  };
}

describe("多预设与上下文自动切换", () => {
  it("导入、手动选择钉住、上下文自动切换与解除钉住", () => {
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
    const store = usePresetStore();
    expect(store.deletePreset(store.activeId)).toBe(false);
    expect(store.importError).toContain("至少保留一个预设");
    expect(store.importJson(JSON.stringify(presetWith("飞行页", "ship_flight")))).toBe(true);
    const id = store.activeId;
    expect(store.deletePreset(id)).toBe(true);
    expect(store.presetOptions).toHaveLength(1);
    store.resetDefault();
    expect(store.presetOptions).toHaveLength(1);
    expect(store.preset.name).toBe(defaultPreset.name);
    expect(store.pinned).toBe(true);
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
