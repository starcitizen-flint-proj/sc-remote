import Ajv2020 from "ajv/dist/2020.js";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import { type JsonValue, isPlainObject } from "../contracts";
import type { Preset, PresetValidationResult } from "./types";

const ajv = new Ajv2020({ strict: true, ownProperties: true });
const validateSchema = ajv.compile<Preset>(presetSchema);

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

export function validatePreset(input: unknown): PresetValidationResult {
  if (containsNonFinite(input)) {
    return { ok: false, errors: ["预设包含非有限数字"] };
  }
  if (!validateSchema(input)) {
    return { ok: false, errors: schemaErrors() };
  }
  const seen = new Set<string>();
  for (const instance of input.components) {
    if (seen.has(instance.id)) {
      return { ok: false, errors: [`组件实例 id 重复：${instance.id}`] };
    }
    seen.add(instance.id);
  }
  // 使用 JSON 深拷贝：兼容传入 Vue/Pinia 响应式代理，且预设只包含 JSON 值。
  return { ok: true, preset: JSON.parse(JSON.stringify(input)) as Preset };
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
