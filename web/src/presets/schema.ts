import Ajv2020 from "ajv/dist/2020.js";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import { type JsonObject, type JsonValue, isPlainObject } from "../contracts";
import type { ComponentInstance, Preset, PresetValidationResult } from "./types";

const DEFAULT_COLUMNS = 24;
const DEFAULT_ROWS = 12;
const DEFAULT_CELL_SIZE = 32;

const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, ownProperties: true });
const validateSchema = ajv.compile<Preset>(presetSchema);

const PROGRESS_COMPONENTS = new Set([
  "progress_bar",
  "progress_segmented",
  "progress_fill",
  "progress_circle",
  "progress_circle_segmented",
]);

function containsNonFinite(value: unknown): boolean {
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(containsNonFinite);
  if (isPlainObject(value)) return Object.values(value).some(containsNonFinite);
  return false;
}

function schemaErrors(): string[] {
  return (validateSchema.errors ?? []).map((error) => {
    const path = error.instancePath || "<root>";
    return `${path}: ${error.message ?? error.keyword}`;
  });
}

function numberOf(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function configOf(instance: ComponentInstance): JsonObject {
  return isPlainObject(instance.config) ? instance.config : {};
}

function semanticErrors(input: Preset): string[] {
  const errors: string[] = [];
  const columns = input.layout.columns ?? DEFAULT_COLUMNS;
  const rows = input.layout.rows ?? DEFAULT_ROWS;
  const seen = new Set<string>();
  for (const instance of input.components) {
    if (seen.has(instance.id)) {
      errors.push(`组件实例 id 重复：${instance.id}`);
    }
    seen.add(instance.id);
    const { placement } = instance;
    if (placement.x + placement.w > columns) {
      errors.push(`组件 ${instance.id} 超出网格列范围：x + w > ${columns}`);
    }
    if (placement.y + placement.h > rows) {
      errors.push(`组件 ${instance.id} 超出网格行范围：y + h > ${rows}`);
    }
    const config = configOf(instance);
    if (PROGRESS_COMPONENTS.has(instance.component) || instance.component === "trace") {
      const min = numberOf(config.min, 0);
      const max = numberOf(config.max, 1);
      if (!(max > min)) {
        errors.push(`组件 ${instance.id} 的 max 必须大于 min`);
      }
    }
    if (PROGRESS_COMPONENTS.has(instance.component)) {
      if (config.show_percentage === true && config.multiply !== undefined) {
        errors.push(`组件 ${instance.id} 的 multiply 与 show_percentage 不能同时配置`);
      }
    }
  }
  return errors;
}

function normalizePreset(input: Preset): Preset {
  // 使用 JSON 深拷贝：兼容传入 Vue/Pinia 响应式代理，且预设只包含 JSON 值。
  const preset = JSON.parse(JSON.stringify(input)) as Preset;
  const layout = preset.layout;
  layout.columns = layout.columns ?? DEFAULT_COLUMNS;
  layout.rows = layout.rows ?? DEFAULT_ROWS;
  layout.cell_size = layout.cell_size ?? DEFAULT_CELL_SIZE;
  preset.style = {
    border: preset.style?.border ?? false,
    background: preset.style?.background ?? true,
  };
  return preset;
}

export function validatePreset(input: unknown): PresetValidationResult {
  if (containsNonFinite(input)) {
    return { ok: false, errors: ["预设包含非有限数字"] };
  }
  if (!validateSchema(input)) {
    return { ok: false, errors: schemaErrors() };
  }
  const errors = semanticErrors(input);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, preset: normalizePreset(input) };
}

export function migratePreset(raw: unknown): unknown {
  if (!isPlainObject(raw)) return raw;
  const version = raw.schema_version;
  if (version === 1) return raw;
  throw new Error(`不支持的预设版本：${String(version)}`);
}

export function parsePresetJson(text: string): PresetValidationResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as JsonValue;
  } catch {
    return { ok: false, errors: ["预设文件不是合法 JSON"] };
  }
  try {
    return validatePreset(migratePreset(raw));
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : "预设迁移失败"] };
  }
}

export function serializePreset(preset: Preset): string {
  return `${JSON.stringify(preset, null, 2)}\n`;
}
