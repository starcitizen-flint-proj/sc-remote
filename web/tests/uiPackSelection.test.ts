// @vitest-environment happy-dom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";

import { parseUiPackCatalog } from "../src/api/uiPacks";
import {
  BUILTIN_SELECTION,
  type PackSelection,
} from "../src/packs/api/pack";
import {
  activeExternalResources,
  resolveActiveView,
  resolveBuiltinView,
  setActiveExternalViews,
} from "../src/packs/core/activeViews";
import {
  PACK_SELECTION_STORAGE_KEY,
  forcedBuiltinFromSearch,
  loadPackSelection,
  samePackSelection,
  savePackSelection,
  selectionKey,
} from "../src/packs/loader/storage";
import { useUiPackStore } from "../src/stores/uiPack";

function external(id = "demo-pack"): PackSelection {
  return { source: "external", id };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

afterEach(() => {
  setActiveExternalViews(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P3 本机外观包选择存储", () => {
  it("只保存来源与 ID，读取损坏/非法记录回退内置", () => {
    expect(loadPackSelection()).toEqual(BUILTIN_SELECTION);
    expect(savePackSelection(external())).toBe(true);
    expect(localStorage.getItem(PACK_SELECTION_STORAGE_KEY)).toBe(
      '{"source":"external","id":"demo-pack"}',
    );
    expect(loadPackSelection()).toEqual(external());
    expect(selectionKey(external())).toBe("external:demo-pack");
    expect(selectionKey(BUILTIN_SELECTION)).toBe("builtin:default");
    expect(samePackSelection(external(), external())).toBe(true);
    expect(samePackSelection(external(), BUILTIN_SELECTION)).toBe(false);

    for (const raw of [
      "{bad",
      JSON.stringify({ source: "external", id: "../etc" }),
      JSON.stringify({ source: "builtin", id: "other" }),
      JSON.stringify({ source: "external", id: "demo-pack", url: "https://x" }),
      JSON.stringify({ source: "network", id: "demo-pack" }),
    ]) {
      localStorage.setItem(PACK_SELECTION_STORAGE_KEY, raw);
      expect(loadPackSelection()).toEqual(BUILTIN_SELECTION);
    }
    expect(savePackSelection({ source: "external", id: "Bad_ID" })).toBe(false);
    expect(forcedBuiltinFromSearch("?ui-pack=builtin")).toBe(true);
    expect(forcedBuiltinFromSearch("?ui-pack=other")).toBe(false);
  });

  it("存储禁用或写入失败时安全回退并返回失败", () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    } as unknown as Storage;
    expect(loadPackSelection(throwing)).toEqual(BUILTIN_SELECTION);
    expect(savePackSelection(external(), throwing)).toBe(false);
  });
});

describe("P3 外观包目录解析与解析层", () => {
  it("目录响应校验字段并拒绝损坏条目", () => {
    const catalog = parseUiPackCatalog({
      default: "builtin:default",
      packs: [
        {
          source: "external",
          id: "demo-pack",
          name: "示例",
          version: "1.0.0",
          api_version: 1,
          vue: "^3.5.0",
          components: ["value@1"],
          revision: "abc123abc123",
        },
      ],
    });
    expect(catalog.packs[0]?.id).toBe("demo-pack");
    expect(() => parseUiPackCatalog(null)).toThrow();
    expect(() => parseUiPackCatalog({ default: "builtin:default", packs: [{}] })).toThrow();
    expect(() =>
      parseUiPackCatalog({ default: "builtin:default", packs: [{ source: "builtin" }] }),
    ).toThrow();
  });

  it("外部层覆盖同名键，缺项回退内置，清除后恢复纯内置", () => {
    const externalValue = defineComponent({ render: () => h("div", "external") });
    setActiveExternalViews(
      { "value@1": externalValue },
      {
        id: "demo-pack",
        version: "1.2.3",
        settings: { glow: 0.7 },
        assets: { "assets/a.svg": "/api/ui-packs/demo-pack/rev/assets/assets/a.svg" },
      },
    );
    expect(resolveActiveView("value@1")).toMatchObject({
      component: externalValue,
      layer: "external:demo-pack",
      scope: "demo-pack@1.2.3",
    });
    expect(resolveActiveView("title@1")?.layer).toBe("builtin:default");
    expect(resolveBuiltinView("value@1")?.layer).toBe("builtin:default");
    expect(activeExternalResources()).toEqual({
      settings: { glow: 0.7 },
      assets: { "assets/a.svg": "/api/ui-packs/demo-pack/rev/assets/assets/a.svg" },
    });
    setActiveExternalViews(null);
    expect(resolveActiveView("value@1")?.layer).toBe("builtin:default");
    expect(resolveActiveView("value@1")?.scope).toBeUndefined();
    expect(activeExternalResources()).toEqual({ settings: {}, assets: {} });
  });
});

describe("P3 外观包 Store 隔离与恢复", () => {
  it("目录不可用时保持已保存选择并回退内置，保留提示", async () => {
    localStorage.setItem(
      PACK_SELECTION_STORAGE_KEY,
      JSON.stringify({ source: "external", id: "demo-pack" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ code: "server_error", message: "boom" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      })),
    );
    const store = useUiPackStore();
    await store.activateForPage();
    expect(store.ready).toBe(true);
    expect(store.failed).toBe(true);
    expect(store.activeSelection).toEqual(BUILTIN_SELECTION);
    expect(store.savedSelection).toEqual(external());
    expect(store.loadErrorCode).toBe("catalog_unavailable");
    expect(store.fallbackNotice).toContain("已使用内置外观");
    expect(store.reloadRequired).toBe(true);
    expect(store.catalogError).toBeTruthy();
    store.dismissFallbackNotice();
    expect(store.fallbackNotice).toBeNull();
  });

  it("目录中找不到已选包时回退内置且允许改选；写入失败保持选择", async () => {
    localStorage.setItem(
      PACK_SELECTION_STORAGE_KEY,
      JSON.stringify({ source: "external", id: "missing-pack" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ default: "builtin:default", packs: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const store = useUiPackStore();
    await store.activateForPage();
    expect(store.ready).toBe(true);
    expect(store.loadErrorCode).toBe("pack_not_found");
    expect(store.savedSelection).toEqual(external("missing-pack"));
    expect(store.savedExternalAvailable).toBe(false);
    expect(store.reloadRequired).toBe(true);
    expect(store.selectPack(BUILTIN_SELECTION)).toBe(true);
    expect(store.savedSelection).toEqual(BUILTIN_SELECTION);
    expect(store.reloadRequired).toBe(false);

    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(store.selectPack(external("other"))).toBe(false);
    expect(store.savedSelection).toEqual(BUILTIN_SELECTION);
    expect(store.storageError).toContain("无法保存");
    setItem.mockRestore();
  });

  it("内置模式合法且不触发任何目录请求；selectByKey 解析标准键", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const store = useUiPackStore();
    await store.activateForPage();
    expect(store.ready).toBe(true);
    expect(store.activeSelection).toEqual(BUILTIN_SELECTION);
    expect(store.activeLabel).toContain("builtin:default");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.selectByKey("external:pack-a")).toBe(true);
    expect(store.savedSelection).toEqual(external("pack-a"));
    expect(store.selectByKey("builtin:default")).toBe(true);
    expect(store.savedSelection).toEqual(BUILTIN_SELECTION);
    expect(store.selectByKey("bogus")).toBe(false);
    store.release();
    expect(store.ready).toBe(false);
  });
});
