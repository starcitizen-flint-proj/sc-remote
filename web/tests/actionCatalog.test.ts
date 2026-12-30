import { describe, expect, it } from "vitest";

import {
  getActionCatalog,
  listActionCatalog,
  type ActionCatalogEntry,
} from "../src/catalog/actionCatalog";
import { getComponentCatalog, listComponentCatalogs } from "../src/catalog/presetCatalog";
import { getStatePath } from "../src/catalog/pathCatalog";
import type { ComponentInstance } from "../src/presets/types";

const ACTION_NAME_PATTERN = /^[A-Za-z0-9_]{1,80}$/;

function collectActionNames(instance: ComponentInstance): string[] {
  const action = instance.action;
  if (!action) return [];
  const names: string[] = [];
  for (const key of ["action_name", "on", "off"]) {
    const value = action[key];
    if (typeof value === "string") names.push(value);
    if (typeof value === "object" && value !== null) {
      const nested = (value as Record<string, unknown>).action_name;
      if (typeof nested === "string") names.push(nested);
    }
  }
  return names;
}

describe("静态动作目录", () => {
  it("结构完整、动作名唯一且符合预设 schema 的 actionName 约束", () => {
    const catalog = getActionCatalog();
    expect(catalog.version).toBe(1);
    expect(catalog.notes.length).toBeGreaterThan(0);
    const entries = listActionCatalog();
    expect(entries.length).toBeGreaterThan(0);
    const names = entries.map((entry) => entry.action_name);
    expect(new Set(names).size).toBe(names.length);
    for (const entry of entries) {
      expect(ACTION_NAME_PATTERN.test(entry.action_name), `${entry.action_name} 名称非法`).toBe(
        true,
      );
      expect(entry.category.trim()).not.toBe("");
      expect(entry.label.trim()).not.toBe("");
      expect(entry.summary.trim()).not.toBe("");
    }
  });

  it("related_paths 必须都指向已标注语义的路径目录条目", () => {
    for (const entry of listActionCatalog()) {
      for (const path of entry.related_paths ?? []) {
        const found = getStatePath(path);
        expect(found, `${entry.action_name} 关联了未知路径 ${path}`).toBeDefined();
        expect(found?.curated, `${entry.action_name} 关联路径 ${path} 尚未标注语义`).toBe(true);
      }
    }
  });

  it("组件语义目录示例用到的动作都在静态动作目录中", () => {
    const known = new Set(listActionCatalog().map((entry) => entry.action_name));
    for (const component of listComponentCatalogs()) {
      if (!getComponentCatalog(component.component, component.component_version)) {
        throw new Error(`缺少组件 ${component.component}`);
      }
      for (const example of component.examples ?? []) {
        for (const actionName of collectActionNames(example)) {
          expect(
            known,
            `${component.component}/${example.id} 引用了未登记动作 ${actionName}`,
          ).toContain(actionName);
        }
      }
    }
  });

  it("示例动作与关键常用动作已收录", () => {
    const names = new Set(listActionCatalog().map((entry: ActionCatalogEntry) => entry.action_name));
    for (const required of [
      "v_lights",
      "v_ifcs_vector_decoupling_toggle",
      "v_toggle_landing_system",
      "v_deploy_landing_system",
      "v_retract_landing_system",
      "v_invoke_ping",
      "v_scan",
      "v_quantum_jump",
      "toggleEquipHelmet",
    ]) {
      expect(names, `缺少动作 ${required}`).toContain(required);
    }
  });
});
