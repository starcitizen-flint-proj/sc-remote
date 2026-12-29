import { describe, expect, it } from "vitest";

import {
  DEFAULT_RAIL_SETTINGS,
  RAIL_SETTINGS_STORAGE_KEY,
  loadRailSettings,
  saveRailSettings,
} from "../src/shell/railSettings";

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

describe("常驻栏展开状态持久化", () => {
  it("默认收起，保存后可读回", () => {
    const storage = new MemoryStorage();
    expect(loadRailSettings(storage)).toEqual(DEFAULT_RAIL_SETTINGS);
    expect(DEFAULT_RAIL_SETTINGS.expanded).toBe(false);
    expect(saveRailSettings({ expanded: true }, storage)).toBe(true);
    expect(loadRailSettings(storage)).toEqual({ expanded: true });
    expect(JSON.parse(storage.getItem(RAIL_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      expanded: true,
    });
    expect(saveRailSettings({ expanded: false }, storage)).toBe(true);
    expect(loadRailSettings(storage)).toEqual({ expanded: false });
  });

  it("损坏、非对象或字段类型错误时回退默认收起", () => {
    const storage = new MemoryStorage();
    storage.setItem(RAIL_SETTINGS_STORAGE_KEY, "{bad");
    expect(loadRailSettings(storage)).toEqual(DEFAULT_RAIL_SETTINGS);
    storage.setItem(RAIL_SETTINGS_STORAGE_KEY, "[]");
    expect(loadRailSettings(storage)).toEqual(DEFAULT_RAIL_SETTINGS);
    storage.setItem(RAIL_SETTINGS_STORAGE_KEY, JSON.stringify({ expanded: "yes" }));
    expect(loadRailSettings(storage)).toEqual(DEFAULT_RAIL_SETTINGS);
    expect(loadRailSettings(null)).toEqual(DEFAULT_RAIL_SETTINGS);
    expect(saveRailSettings({ expanded: true }, null)).toBe(false);
  });
});
