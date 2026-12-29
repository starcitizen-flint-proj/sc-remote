import { describe, expect, it } from "vitest";

import { listComponentCatalogs } from "../src/catalog/presetCatalog";
import {
  getStatePath,
  listCuratedStatePaths,
  listStatePaths,
  type StatePathEntry,
} from "../src/catalog/pathCatalog";
import type { ComponentInstance } from "../src/presets/types";

const VALID_TYPES = new Set([
  "number",
  "integer",
  "boolean",
  "string",
  "enum",
  "integer-string",
  "timestamp",
  "array",
  "object",
  "map",
  "unknown",
]);

function bindingPaths(instance: ComponentInstance): string[] {
  const paths: string[] = [];
  const binding = instance.binding;
  if (!binding) return paths;
  for (const key of ["path", "enabled_path"]) {
    const value = binding[key];
    if (typeof value === "string") paths.push(value);
  }
  return paths;
}

describe("状态路径目录", () => {
  it("产物结构完整、路径唯一且已按路径排序", () => {
    const catalog = listStatePaths();
    expect(catalog.length).toBeGreaterThan(0);
    const paths = catalog.map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toEqual([...paths].sort());
    for (const entry of catalog) {
      expect(VALID_TYPES.has(entry.value_type), `${entry.path} 类型非法`).toBe(true);
      expect(["always", "optional"]).toContain(entry.presence);
      if (entry.curated) {
        expect(entry.label?.trim(), `${entry.path} 缺少 label`).toBeTruthy();
        expect(entry.summary?.trim(), `${entry.path} 缺少 summary`).toBeTruthy();
        for (const component of entry.recommended_components ?? []) {
          expect(
            listComponentCatalogs().map((item) => item.component),
            `${entry.path} 推荐了未知组件 ${component}`,
          ).toContain(component);
        }
      }
    }
  });

  it("类型与 presence 来自 v2 状态 schema 的实际口径", () => {
    const cases: Array<[string, Partial<StatePathEntry>]> = [
      ["vehicle.flight.instruments.speed", { value_type: "number", presence: "always" }],
      ["vehicle.flight.instruments.altitude", { value_type: "number", presence: "optional" }],
      ["vehicle.flight.state.gear", { value_type: "enum", presence: "optional" }],
      ["vehicle.flight.settings.ifcs_coupled.active", { value_type: "boolean", presence: "always" }],
      ["vehicle.lights_enabled", { value_type: "boolean", presence: "always" }],
      ["actor.state.uec_balance", { value_type: "integer-string", presence: "always" }],
      ["vehicle.shields.faces", { value_type: "array", presence: "always" }],
    ];
    for (const [path, expected] of cases) {
      const entry = getStatePath(path);
      expect(entry, `缺少路径 ${path}`).toBeDefined();
      expect(entry).toMatchObject(expected);
    }
    expect(getStatePath("vehicle.state.lights_enabled")).toBeUndefined();
    expect(getStatePath("frame.received_at")).toBeUndefined();
  });

  it("组件语义目录示例中的绑定路径都能在路径目录中查到", () => {
    for (const entry of listComponentCatalogs()) {
      for (const example of entry.examples ?? []) {
        for (const path of bindingPaths(example)) {
          const found = getStatePath(path);
          expect(found, `${entry.component}/${example.id} 引用了未知路径 ${path}`).toBeDefined();
          expect(found?.curated, `${path} 尚未标注语义`).toBe(true);
        }
      }
    }
  });

  it("已标注语义的路径都有推荐组件且路径目录覆盖内置上下文", () => {
    const curated = listCuratedStatePaths();
    expect(curated.length).toBeGreaterThan(0);
    for (const entry of curated) {
      expect(entry.recommended_components?.length, `${entry.path} 缺少推荐组件`).toBeGreaterThan(0);
      for (const [key, meaning] of Object.entries(entry.enum_meanings ?? {})) {
        expect(meaning.trim(), `${entry.path}.${key} 枚举含义为空`).not.toBe("");
      }
    }
    const contexts = new Set(curated.flatMap((entry) => entry.contexts ?? []));
    for (const context of [
      "menu_loading",
      "turret",
      "quantum_travel",
      "mining",
      "salvage",
      "ship_combat",
      "ship_flight",
      "on_foot",
    ]) {
      expect(contexts, `路径目录未覆盖上下文 ${context}`).toContain(context);
    }
  });
});
