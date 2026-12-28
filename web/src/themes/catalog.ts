import { isPlainObject } from "../contracts";
import { THEME_SLOT_NAMES } from "./types";
import type {
  ThemeCatalog,
  ThemeManufacturer,
  ThemePalette,
  ThemeSlots,
} from "./types";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export class ThemeCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThemeCatalogError";
  }
}

function parseManufacturer(value: unknown): ThemeManufacturer | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) throw new ThemeCatalogError("manufacturer 必须是对象");
  const code = value.code;
  const nameZh = value.name_zh;
  const nameEn = value.name_en;
  if (
    typeof code !== "string" ||
    !code ||
    typeof nameZh !== "string" ||
    !nameZh ||
    typeof nameEn !== "string" ||
    !nameEn
  ) {
    throw new ThemeCatalogError("manufacturer 字段不完整");
  }
  return { code, name_zh: nameZh, name_en: nameEn };
}

function parseSlots(value: unknown): ThemeSlots {
  if (!isPlainObject(value)) throw new ThemeCatalogError("slots 必须是对象");
  const entries: Partial<ThemeSlots> = {};
  const expected = new Set<string>(THEME_SLOT_NAMES);
  for (const key of Object.keys(value)) {
    if (!expected.has(key)) throw new ThemeCatalogError(`未知槽位：${key}`);
  }
  for (const name of THEME_SLOT_NAMES) {
    const raw = value[name];
    if (typeof raw !== "string" || !HEX_COLOR.test(raw)) {
      throw new ThemeCatalogError(`槽位 ${name} 颜色不合法`);
    }
    entries[name] = raw.toLowerCase();
  }
  return entries as ThemeSlots;
}

function parseTheme(value: unknown): ThemePalette {
  if (!isPlainObject(value)) throw new ThemeCatalogError("主题项必须是对象");
  const id = value.id;
  const source = value.source;
  if (typeof id !== "string" || !id) throw new ThemeCatalogError("主题缺少 id");
  if (source !== "builtin" && source !== "user") {
    throw new ThemeCatalogError(`主题 ${id} 的 source 不合法`);
  }
  const slots = parseSlots(value.slots);
  const manufacturer = parseManufacturer(value.manufacturer);
  return manufacturer === undefined
    ? { id, slots, source }
    : { id, slots, source, manufacturer };
}

export function parseThemeCatalog(raw: unknown): ThemeCatalog {
  if (!isPlainObject(raw)) throw new ThemeCatalogError("主题目录响应不是对象");
  const defaultId = raw.default;
  if (typeof defaultId !== "string" || !defaultId) {
    throw new ThemeCatalogError("主题目录缺少 default");
  }
  const rawThemes = raw.themes;
  if (!Array.isArray(rawThemes)) throw new ThemeCatalogError("主题目录缺少 themes");
  const themes = rawThemes.map((item) => parseTheme(item));
  const ids = new Set<string>();
  for (const theme of themes) {
    if (ids.has(theme.id)) throw new ThemeCatalogError(`主题 id 重复：${theme.id}`);
    ids.add(theme.id);
  }
  if (!ids.has(defaultId)) throw new ThemeCatalogError("default 指向不存在的主题");

  const rawMap = raw.manufacturer_themes;
  if (!isPlainObject(rawMap)) throw new ThemeCatalogError("主题目录缺少 manufacturer_themes");
  const manufacturerThemes: Record<string, string> = {};
  for (const [code, target] of Object.entries(rawMap)) {
    if (typeof target !== "string" || !ids.has(target)) {
      throw new ThemeCatalogError(`厂商主题映射无效：${code}`);
    }
    manufacturerThemes[code] = target;
  }
  return { default: defaultId, themes, manufacturer_themes: manufacturerThemes };
}

export function findTheme(catalog: ThemeCatalog, id: string): ThemePalette | undefined {
  return catalog.themes.find((theme) => theme.id === id);
}

export function normalizeAlias(value: string): string {
  return value.trim().toLowerCase();
}

/** 由主题目录的厂商元数据构建 别名 → 厂商主题 id 映射；同别名冲突时不匹配。 */
export function buildManufacturerAliasMap(catalog: ThemeCatalog): ReadonlyMap<string, string> {
  const aliases = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const theme of catalog.themes) {
    if (!theme.manufacturer) continue;
    const target = catalog.manufacturer_themes[theme.manufacturer.code] ?? theme.id;
    if (!catalog.themes.some((item) => item.id === target)) continue;
    for (const alias of [theme.manufacturer.name_zh, theme.manufacturer.name_en]) {
      const key = normalizeAlias(alias);
      if (!key || ambiguous.has(key)) continue;
      const existing = aliases.get(key);
      if (existing !== undefined && existing !== target) {
        aliases.delete(key);
        ambiguous.add(key);
        continue;
      }
      aliases.set(key, target);
    }
  }
  return aliases;
}
