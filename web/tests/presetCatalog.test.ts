import { describe, expect, it } from "vitest";

import presetSchema from "../../contracts/presets/v1/preset.schema.json";
import {
  getPresetConcepts,
  listComponentCatalogs,
  type ComponentCatalogEntry,
} from "../src/catalog/presetCatalog";
import { listComponents } from "../src/components/registry";
import { validatePreset } from "../src/presets/schema";

interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  enum?: unknown[];
  const?: unknown;
}

const schema = presetSchema as unknown as {
  $defs: Record<string, SchemaNode>;
  properties: Record<string, SchemaNode>;
};
const COLOR_SLOTS = schema.$defs.color?.enum ?? [];

function resolveNode(node: SchemaNode): SchemaNode {
  let current = node;
  const seen = new Set<string>();
  while (current.$ref) {
    const name = current.$ref.replace("#/$defs/", "");
    if (seen.has(name)) throw new Error(`schema 引用循环：${name}`);
    seen.add(name);
    const target = schema.$defs[name];
    if (!target) throw new Error(`schema 缺少定义：${name}`);
    current = target;
  }
  return current;
}

/** 收集组件 config 定义里所有可配置字段（对象点路径，数组项以 [] 表示）。 */
function collectConfigFieldPaths(defName: string): Set<string> {
  const paths = new Set<string>();
  const def = schema.$defs[defName];
  if (!def) throw new Error(`schema 缺少定义：${defName}`);

  const walk = (node: SchemaNode, prefix: string, included: boolean): void => {
    const resolved = resolveNode(node);
    if (resolved.properties) {
      for (const [key, child] of Object.entries(resolved.properties)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (included) paths.add(path);
        walk(child, path, true);
      }
      return;
    }
    if (resolved.items) {
      walk(resolved.items, `${prefix}[]`, true);
    }
  };

  const root = resolveNode(def);
  for (const [key, child] of Object.entries(root.properties ?? {})) {
    paths.add(key);
    walk(child, key, true);
  }
  return paths;
}

function assertConfigCoverage(entry: ComponentCatalogEntry, configDef: string): void {
  const schemaFields = collectConfigFieldPaths(configDef);
  const catalogFields = new Set(Object.keys(entry.config));
  const missing = [...schemaFields].filter((field) => !catalogFields.has(field));
  const extra = [...catalogFields].filter((field) => !schemaFields.has(field));
  expect(missing, `${entry.component} 缺少字段说明`).toEqual([]);
  expect(extra, `${entry.component} 存在 schema 中不存在的字段说明`).toEqual([]);
  for (const [field, help] of Object.entries(entry.config)) {
    expect(help.title.trim(), `${entry.component}.${field} 缺少 title`).not.toBe("");
    expect(help.help.trim(), `${entry.component}.${field} 缺少 help`).not.toBe("");
  }
}

describe("预设语义目录", () => {
  it("覆盖注册表与 schema 中的全部通用组件", () => {
    const catalogs = listComponentCatalogs();
    const manifests = listComponents();
    const catalogIds = catalogs.map((entry) => entry.component).sort();
    const manifestIds = manifests.map((manifest) => manifest.id).sort();
    expect(catalogIds).toEqual(manifestIds);
    expect(new Set(catalogIds).size).toBe(catalogIds.length);

    for (const manifest of manifests) {
      const entry = catalogs.find((item) => item.component === manifest.id);
      expect(entry, `缺少组件 ${manifest.id}`).toBeDefined();
      if (!entry) continue;
      expect(entry.component_version).toBe(manifest.version);
      expect(entry.title).toBe(manifest.title);
      expect(entry.kind).toBe(manifest.kind);
      expect(entry.summary.trim()).not.toBe("");
      expect(entry.use_when.length).toBeGreaterThan(0);
      expect(entry.avoid_when.length).toBeGreaterThan(0);
      expect(entry.action !== undefined).toBe(manifest.supports_action);
      assertConfigCoverage(entry, manifest.configDef);

      // 组件必须确实以该 component 存在于预设 schema 的实例定义中。
      const instanceDef = schema.$defs[manifest.instanceDef];
      expect(instanceDef, `缺少实例定义 ${manifest.instanceDef}`).toBeDefined();
      expect(instanceDef?.properties?.component?.const).toBe(manifest.id);
    }
  });

  it("示例组件实例全部通过预设校验且与所属组件一致", () => {
    for (const entry of listComponentCatalogs()) {
      expect(entry.examples, `${entry.component} 缺少示例`).toBeDefined();
      const examples = entry.examples ?? [];
      expect(examples.length, `${entry.component} 缺少示例`).toBeGreaterThan(0);
      for (const example of examples) {
        expect(example.component).toBe(entry.component);
        expect(example.component_version).toBe(entry.component_version);
        const preset = {
          schema_version: 1,
          name: `catalog-${entry.component}`,
          layout: { type: "grid" },
          components: [example],
        };
        const result = validatePreset(preset);
        expect(
          result.ok,
          `${entry.component}/${example.id} 示例无效：${result.ok ? "" : result.errors.join("; ")}`,
        ).toBe(true);
      }
    }
  });

  it("概念条目结构完整并覆盖全部配色槽位含义", () => {
    const concepts = getPresetConcepts();
    expect(concepts.version).toBe(1);
    expect(concepts.topics.length).toBeGreaterThan(0);
    const ids = concepts.topics.map((topic) => topic.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const topic of concepts.topics) {
      expect(topic.title.trim()).not.toBe("");
      expect(topic.summary.trim()).not.toBe("");
      expect(topic.rules.length).toBeGreaterThan(0);
      for (const [field, help] of Object.entries(topic.fields ?? {})) {
        expect(help.help.trim(), `${topic.id}.${field} 缺少 help`).not.toBe("");
      }
    }
    for (const required of ["preset", "layout", "color", "match", "binding", "availability", "action"]) {
      expect(ids, `缺少概念 ${required}`).toContain(required);
    }
    const colorTopic = concepts.topics.find((topic) => topic.id === "color");
    const colorRules = (colorTopic?.rules ?? []).join("\n");
    for (const slot of COLOR_SLOTS) {
      expect(colorRules, `配色概念缺少 ${String(slot)}`).toContain(String(slot));
    }
  });
});
