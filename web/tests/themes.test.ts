// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchThemeCatalog } from "../src/api/themes";
import { ApiError } from "../src/api/pairing";
import { useNormalizedState } from "../src/stores/normalizedState";
import { useThemeStore } from "../src/stores/theme";
import { BASELINE_THEME, DEFAULT_THEME_SLOTS } from "../src/themes/baseline";
import {
  buildManufacturerAliasMap,
  normalizeAlias,
  parseThemeCatalog,
  ThemeCatalogError,
} from "../src/themes/catalog";
import { buildNaiveThemeOverrides, componentBackground, mixSlotColor } from "../src/themes/naive";
import {
  extractManufacturer,
  formatSlotCssVariable,
  resolveActiveTheme,
  resolveManufacturerTheme,
  resolveSpecifiedTheme,
  themeCssVariables,
} from "../src/themes/resolve";
import {
  loadThemeSettings,
  saveThemeSettings,
  THEME_SETTINGS_STORAGE_KEY,
} from "../src/themes/storage";
import { THEME_SLOT_NAMES } from "../src/themes/types";
import type {
  ThemeCatalog,
  ThemeSettings,
  ThemeSlots,
} from "../src/themes/types";

function makeSlots(base = "#b3e5fc", background = "#080808"): ThemeSlots {
  return { ...DEFAULT_THEME_SLOTS, Base: base, Background: background };
}

function makeCatalog(): ThemeCatalog {
  return {
    default: "DEFAULT",
    themes: [
      { id: "DEFAULT", slots: makeSlots(), source: "builtin" },
      {
        id: "AEGS",
        slots: makeSlots("#6cb8c7"),
        source: "builtin",
        manufacturer: {
          code: "AEGS",
          name_zh: "圣盾动力",
          name_en: "Aegis Dynamics",
        },
      },
      { id: "Midnight", slots: makeSlots("#112233", "#000000"), source: "user" },
    ],
    manufacturer_themes: { AEGS: "AEGS" },
  };
}

const catalog = makeCatalog();
const defaultSettings: ThemeSettings = {
  mode: "follow_manufacturer",
  specifiedThemeId: "DEFAULT",
};

function fakeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("主题目录解析与校验", () => {
  it("本地基线色值与 themes/v1/palettes/DEFAULT.json 保持一致", () => {
    const path = resolve(process.cwd(), "../themes/v1/palettes/DEFAULT.json");
    const data = JSON.parse(readFileSync(path, "utf-8")) as {
      slots: Array<{ name: string; hex: string }>;
    };
    const slots: Record<string, string> = {};
    for (const slot of data.slots) slots[slot.name] = slot.hex;
    expect(DEFAULT_THEME_SLOTS).toEqual(slots);
    expect(BASELINE_THEME.id).toBe("DEFAULT");
  });

  it("解析合法主题目录并保留厂商元数据", () => {
    const parsed = parseThemeCatalog(JSON.parse(JSON.stringify(catalog)));
    expect(parsed).toEqual(catalog);
    expect(parsed.themes[1]?.manufacturer?.name_zh).toBe("圣盾动力");
  });

  it("拒绝非法主题目录", () => {
    expect(() => parseThemeCatalog(null)).toThrow(ThemeCatalogError);
    expect(() => parseThemeCatalog({ ...catalog, default: "Missing" })).toThrow(
      ThemeCatalogError,
    );
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        themes: [...catalog.themes, catalog.themes[0]],
      }),
    ).toThrow(ThemeCatalogError);
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        themes: [{ ...catalog.themes[0], source: "unknown" }],
      }),
    ).toThrow(ThemeCatalogError);
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        themes: [{ id: "DEFAULT", slots: { ...makeSlots(), Base: "blue" }, source: "builtin" }],
      }),
    ).toThrow(ThemeCatalogError);
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        themes: [
          {
            id: "DEFAULT",
            slots: { ...makeSlots(), Nope: "#ffffff" },
            source: "builtin",
          },
        ],
      }),
    ).toThrow(ThemeCatalogError);
    const missingSlot = { ...makeSlots() } as Record<string, string>;
    delete missingSlot["Accent2"];
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        themes: [{ id: "DEFAULT", slots: missingSlot, source: "builtin" }],
      }),
    ).toThrow(ThemeCatalogError);
    expect(() =>
      parseThemeCatalog({
        ...catalog,
        manufacturer_themes: { AEGS: "Missing" },
      }),
    ).toThrow(ThemeCatalogError);
  });

  it("构建厂商别名映射并处理大小写与冲突", () => {
    expect(normalizeAlias("  Aegis Dynamics ")).toBe("aegis dynamics");
    const aliases = buildManufacturerAliasMap(catalog);
    expect(aliases.get("aegis dynamics")).toBe("AEGS");
    expect(aliases.get("圣盾动力")).toBe("AEGS");

    const conflicted = parseThemeCatalog({
      ...catalog,
      themes: [
        ...catalog.themes,
        {
          id: "ANVL",
          slots: makeSlots("#ffffff"),
          source: "builtin",
          manufacturer: { code: "ANVL", name_zh: "铁砧航天", name_en: "Aegis Dynamics" },
        },
      ],
      manufacturer_themes: { AEGS: "AEGS", ANVL: "ANVL" },
    });
    const conflictedAliases = buildManufacturerAliasMap(conflicted);
    expect(conflictedAliases.has("aegis dynamics")).toBe(false);
    expect(conflictedAliases.get("铁砧航天")).toBe("ANVL");
  });
});

describe("主题解析", () => {
  it("解析指定主题与缺失回退", () => {
    expect(resolveSpecifiedTheme(catalog, "Midnight").id).toBe("Midnight");
    expect(resolveSpecifiedTheme(catalog, "Missing").id).toBe("DEFAULT");
    expect(resolveSpecifiedTheme(null, "Midnight")).toEqual(BASELINE_THEME);
  });

  it("按厂商中英文别名匹配，未知或空厂商返回 null", () => {
    expect(resolveManufacturerTheme(catalog, "Aegis Dynamics")?.id).toBe("AEGS");
    expect(resolveManufacturerTheme(catalog, " aegis dynamics ")?.id).toBe("AEGS");
    expect(resolveManufacturerTheme(catalog, "圣盾动力")?.id).toBe("AEGS");
    expect(resolveManufacturerTheme(catalog, "Drake Interplanetary")).toBeNull();
    expect(resolveManufacturerTheme(catalog, "")).toBeNull();
    expect(resolveManufacturerTheme(catalog, null)).toBeNull();
    expect(resolveManufacturerTheme(null, "Aegis Dynamics")).toBeNull();
  });

  it("按模式与厂商组合解析当前主题", () => {
    expect(resolveActiveTheme(catalog, defaultSettings, "Aegis Dynamics").id).toBe("AEGS");
    expect(resolveActiveTheme(catalog, defaultSettings, "Drake Interplanetary").id).toBe(
      "DEFAULT",
    );

    const followMidnight: ThemeSettings = {
      mode: "follow_manufacturer",
      specifiedThemeId: "Midnight",
    };
    expect(resolveActiveTheme(catalog, followMidnight, "Aegis Dynamics").id).toBe("AEGS");
    expect(resolveActiveTheme(catalog, followMidnight, null).id).toBe("Midnight");

    const specifiedMidnight: ThemeSettings = {
      mode: "specified",
      specifiedThemeId: "Midnight",
    };
    expect(resolveActiveTheme(catalog, specifiedMidnight, "Aegis Dynamics").id).toBe(
      "Midnight",
    );
    expect(resolveActiveTheme(null, followMidnight, "Aegis Dynamics")).toEqual(
      BASELINE_THEME,
    );
  });

  it("从规范化状态提取厂商并生成槽位 CSS 变量", () => {
    expect(extractManufacturer({ vehicle: { manufacturer: "圣盾动力" } })).toBe("圣盾动力");
    expect(extractManufacturer({ vehicle: {} })).toBeNull();
    expect(extractManufacturer({ vehicle: { manufacturer: "" } })).toBeNull();
    expect(extractManufacturer(null)).toBeNull();

    expect(formatSlotCssVariable("ContactPositiveRep")).toBe("--sc-contact-positive-rep");
    const variables = themeCssVariables(catalog.themes[1] ?? BASELINE_THEME);
    expect(Object.keys(variables)).toHaveLength(THEME_SLOT_NAMES.length);
    expect(variables["--sc-base"]).toBe("#6cb8c7");
    expect(variables["--sc-background"]).toBe("#080808");
  });

  it("生成 Naive UI 的临时主题覆盖与派生色", () => {
    expect(componentBackground("#080808")).toBe("#161616");
    expect(mixSlotColor("#ffffff", "#000000", 0.25)).toBe("#404040");
    const overrides = buildNaiveThemeOverrides(DEFAULT_THEME_SLOTS);
    expect(overrides.common?.primaryColor).toBe("#b3e5fc");
    expect(overrides.common?.textColorBase).toBe("#e8edf2");
  });
});

describe("主题设置持久化与 Store", () => {
  it("默认值、持久化、损坏数据与不可用存储", () => {
    expect(loadThemeSettings()).toEqual(defaultSettings);
    expect(saveThemeSettings({ mode: "specified", specifiedThemeId: "Midnight" })).toBe(true);
    expect(loadThemeSettings()).toEqual({
      mode: "specified",
      specifiedThemeId: "Midnight",
    });

    localStorage.setItem(THEME_SETTINGS_STORAGE_KEY, "{not json");
    expect(loadThemeSettings()).toEqual(defaultSettings);
    localStorage.setItem(
      THEME_SETTINGS_STORAGE_KEY,
      JSON.stringify({ mode: "bad", specifiedThemeId: "  " }),
    );
    expect(loadThemeSettings()).toEqual(defaultSettings);
    expect(loadThemeSettings(null)).toEqual(defaultSettings);
    expect(saveThemeSettings(defaultSettings, null)).toBe(false);
  });

  it("加载目录、独立保存设置并在状态变化时重新解析主题", async () => {
    setActivePinia(createPinia());
    const fetchMock = vi.fn(async () => fakeResponse(catalog));
    vi.stubGlobal("fetch", fetchMock);
    const theme = useThemeStore();
    const normalized = useNormalizedState();

    expect(theme.activePalette.id).toBe("DEFAULT");
    expect(await theme.loadCatalog()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/themes", {
      method: "GET",
      credentials: "same-origin",
    });
    expect(theme.availableThemes).toHaveLength(3);
    expect(theme.activePalette.id).toBe("DEFAULT");

    theme.setMode("specified");
    theme.setSpecifiedTheme("Midnight");
    expect(theme.activePalette.id).toBe("Midnight");
    expect(JSON.parse(localStorage.getItem(THEME_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      mode: "specified",
      specifiedThemeId: "Midnight",
    });

    theme.setMode("follow_manufacturer");
    expect(theme.activePalette.id).toBe("Midnight");
    normalized.apply({
      schema_version: 2,
      type: "snapshot",
      game_connection_id: "conn-theme-1",
      state_version: 1,
      sent_at: "2026-12-20T00:00:00.000Z",
      state: {
        frame: {
          received_at: "2026-12-20T00:00:00.000Z",
          duplicate: false,
          stale: false,
        },
        vehicle: {
          name: "Test Ship",
          class_name: "TEST_Test",
          manufacturer: "Aegis Dynamics",
          type: "VEHICLE_TYPE_SPACESHIP",
          lights_enabled: false,
        },
      },
    });
    expect(theme.activePalette.id).toBe("AEGS");
    expect(theme.cssVariables["--sc-base"]).toBe("#6cb8c7");

    theme.setSpecifiedTheme("Missing");
    theme.setMode("specified");
    expect(theme.activePalette.id).toBe("DEFAULT");
  });

  it("接口失败或未授权时回退本地基线并暴露错误", async () => {
    setActivePinia(createPinia());
    const theme = useThemeStore();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce(
        fakeResponse({ code: "unauthenticated", message: "会话无效或已失效" }, 401),
      );
    vi.stubGlobal("fetch", fetchMock);
    expect(await theme.loadCatalog()).toBe(false);
    expect(theme.catalog).toBeNull();
    expect(theme.error).toBe("主题目录加载失败");
    expect(theme.activePalette).toEqual(BASELINE_THEME);

    expect(await theme.loadCatalog()).toBe(false);
    expect(theme.error).toBe("会话无效或已失效");
    expect(theme.activePalette).toEqual(BASELINE_THEME);
  });

  it("主题接口将 HTTP 错误与非法响应转为 ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => fakeResponse({ code: "unauthenticated", message: "未授权" }, 401)),
    );
    await expect(fetchThemeCatalog()).rejects.toMatchObject({
      name: "ApiError",
      code: "unauthenticated",
      status: 401,
      message: "未授权",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => fakeResponse({ default: "DEFAULT", themes: [] })),
    );
    await expect(fetchThemeCatalog()).rejects.toBeInstanceOf(ApiError);
  });
});
