import Ajv2020 from "ajv/dist/2020.js";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import { getStatePath } from "../catalog/pathCatalog";
import { type JsonObject, type JsonValue, isPlainObject } from "../contracts";
import type {
  ComponentInstance,
  Preset,
  PresetDiagnostic,
  PresetDiagnosticSeverity,
  PresetValidationResult,
} from "./types";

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

export const INPUT_COMPONENTS: ReadonlySet<string> = new Set([
  "tap",
  "hold",
  "timed_hold",
  "confirm",
  "switch",
]);

/** 输入组件（按钮 / 开关）最小实际高度（UI_STYLE 3.2.1）。 */
export const MIN_INPUT_HEIGHT_PX = 20;

export function isInputComponent(componentId: string): boolean {
  return INPUT_COMPONENTS.has(componentId);
}

export function minInputHeightCells(componentId: string, cellSize: number): number {
  if (!isInputComponent(componentId)) return 1;
  return Math.max(1, Math.ceil(MIN_INPUT_HEIGHT_PX / Math.max(1, cellSize)));
}

function containsNonFinite(value: unknown): boolean {
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(containsNonFinite);
  if (isPlainObject(value)) return Object.values(value).some(containsNonFinite);
  return false;
}

function jsonPathFromPointer(pointer: string): string {
  if (!pointer) return "$";
  let path = "$";
  for (const raw of pointer.split("/").slice(1)) {
    const segment = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (/^\d+$/.test(segment)) {
      path += `[${segment}]`;
    } else if (/^[A-Za-z_$][\w$]*$/.test(segment)) {
      path += `.${segment}`;
    } else {
      path += `[${JSON.stringify(segment)}]`;
    }
  }
  return path;
}

function schemaDiagnostics(): PresetDiagnostic[] {
  return (validateSchema.errors ?? []).map((error) => ({
    severity: "error" as const,
    code: "E_SCHEMA",
    path: jsonPathFromPointer(error.instancePath ?? ""),
    message: error.message ?? error.keyword,
  }));
}

function numberOf(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function configOf(instance: ComponentInstance): JsonObject {
  return isPlainObject(instance.config) ? instance.config : {};
}

function isStrictlyIncreasing(ranges: unknown[]): boolean {
  for (let index = 1; index < ranges.length; index += 1) {
    const previous = ranges[index - 1];
    const current = ranges[index];
    if (!isPlainObject(previous) || !isPlainObject(current)) continue;
    const prevValue = previous.value;
    const currValue = current.value;
    if (typeof prevValue !== "number" || typeof currValue !== "number") continue;
    if (!(currValue > prevValue)) return false;
  }
  return true;
}

function semanticDiagnostics(input: Preset): PresetDiagnostic[] {
  const diagnostics: PresetDiagnostic[] = [];
  const push = (
    severity: PresetDiagnosticSeverity,
    code: string,
    path: string,
    message: string,
  ): void => {
    diagnostics.push({ severity, code, path, message });
  };

  const columns = input.layout.columns ?? DEFAULT_COLUMNS;
  const rows = input.layout.rows ?? DEFAULT_ROWS;
  const cellSize = numberOf(input.layout.cell_size, DEFAULT_CELL_SIZE);
  const seen = new Set<string>();
  input.components.forEach((instance, index) => {
    const base = `$.components[${index}]`;
    if (seen.has(instance.id)) {
      push("error", "E_DUPLICATE_INSTANCE_ID", `${base}.id`, `组件实例 id 重复：${instance.id}`);
    }
    seen.add(instance.id);
    const { placement } = instance;
    if (placement.x + placement.w > columns) {
      push(
        "error",
        "E_PLACEMENT_OUT_OF_BOUNDS",
        `${base}.placement`,
        `组件 ${instance.id} 超出网格列范围：x + w > ${columns}`,
      );
    }
    if (placement.y + placement.h > rows) {
      push(
        "error",
        "E_PLACEMENT_OUT_OF_BOUNDS",
        `${base}.placement`,
        `组件 ${instance.id} 超出网格行范围：y + h > ${rows}`,
      );
    }
    if (isInputComponent(instance.component)) {
      const heightPx = placement.h * cellSize;
      if (heightPx < MIN_INPUT_HEIGHT_PX) {
        push(
          "error",
          "E_INPUT_MIN_HEIGHT",
          `${base}.placement.h`,
          `输入组件 ${instance.id} 高度不得小于 ${MIN_INPUT_HEIGHT_PX}px（当前 ${heightPx}px）`,
        );
      }
    }
    const config = configOf(instance);
    if (PROGRESS_COMPONENTS.has(instance.component) || instance.component === "trace") {
      const min = numberOf(config.min, 0);
      const max = numberOf(config.max, 1);
      if (!(max > min)) {
        push(
          "error",
          "E_MAX_NOT_GREATER_THAN_MIN",
          `${base}.config`,
          `组件 ${instance.id} 的 max 必须大于 min`,
        );
      }
    }
    if (PROGRESS_COMPONENTS.has(instance.component)) {
      if (config.show_percentage === true && config.multiply !== undefined) {
        push(
          "error",
          "E_MULTIPLY_SHOW_PERCENTAGE_CONFLICT",
          `${base}.config`,
          `组件 ${instance.id} 的 multiply 与 show_percentage 不能同时配置`,
        );
      }
    }
    if (Array.isArray(config.color_range) && !isStrictlyIncreasing(config.color_range)) {
      push(
        "warning",
        "W_RANGE_NOT_INCREASING",
        `${base}.config.color_range`,
        `组件 ${instance.id} 的 color_range 必须按 value 严格递增，当前不会生效并回退静态 color`,
      );
    }
    if (isPlainObject(config.warning_lamp) && Array.isArray(config.warning_lamp.ranges)) {
      const ranges = config.warning_lamp.ranges;
      if (!isStrictlyIncreasing(ranges)) {
        push(
          "warning",
          "W_RANGE_NOT_INCREASING",
          `${base}.config.warning_lamp.ranges`,
          `组件 ${instance.id} 的 warning_lamp.ranges 必须按 value 严格递增，当前不会显示警示灯`,
        );
      }
    }
    if (isPlainObject(instance.binding)) {
      const path = instance.binding.path;
      if (typeof path === "string" && getStatePath(path) === undefined) {
        push(
          "warning",
          "W_UNKNOWN_STATE_PATH",
          `${base}.binding.path`,
          `组件 ${instance.id} 的绑定路径不在状态路径目录中：${path}`,
        );
      }
      const enabledPath = instance.binding.enabled_path;
      if (
        typeof enabledPath === "string" &&
        enabledPath.length > 0 &&
        getStatePath(enabledPath) === undefined
      ) {
        push(
          "warning",
          "W_UNKNOWN_STATE_PATH",
          `${base}.binding.enabled_path`,
          `组件 ${instance.id} 的可用性绑定路径不在状态路径目录中：${enabledPath}`,
        );
      }
    }
  });
  return diagnostics;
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

function errorMessages(diagnostics: PresetDiagnostic[]): string[] {
  return diagnostics
    .filter((item) => item.severity === "error")
    .map((item) => (item.path === "$" ? item.message : `${item.path}: ${item.message}`));
}

function failure(diagnostics: PresetDiagnostic[]): PresetValidationResult {
  return {
    ok: false,
    errors: errorMessages(diagnostics),
    diagnostics,
  };
}

export function validatePreset(input: unknown): PresetValidationResult {
  if (containsNonFinite(input)) {
    const diagnostic: PresetDiagnostic = {
      severity: "error",
      code: "E_NON_FINITE",
      path: "$",
      message: "预设包含非有限数字",
    };
    return failure([diagnostic]);
  }
  if (!validateSchema(input)) {
    return failure(schemaDiagnostics());
  }
  const diagnostics = semanticDiagnostics(input);
  if (diagnostics.some((item) => item.severity === "error")) {
    return failure(diagnostics);
  }
  return { ok: true, preset: normalizePreset(input), diagnostics };
}

/** 跨预设校验：同一设备预设集合内 context_id 必须唯一。 */
export function validatePresetCollection(presets: readonly Preset[]): PresetDiagnostic[] {
  const diagnostics: PresetDiagnostic[] = [];
  const firstIndex = new Map<string, number>();
  presets.forEach((preset, index) => {
    const contextId = preset.context_id;
    if (!contextId) return;
    const previous = firstIndex.get(contextId);
    if (previous !== undefined) {
      diagnostics.push({
        severity: "error",
        code: "E_DUPLICATE_CONTEXT_ID",
        path: `$[${index}].context_id`,
        message: `context_id "${contextId}" 与第 ${previous} 个预设重复`,
      });
      return;
    }
    firstIndex.set(contextId, index);
  });
  return diagnostics;
}

export const CURRENT_PRESET_SCHEMA_VERSION = 1;

export type PresetMigration = (preset: JsonObject) => JsonObject;

/**
 * 历史版本迁移表：键为旧版本号，函数把该版本迁移到下一版本（并更新 schema_version）。
 * 当前 v1 是首版，因此没有内置迁移步骤；后续升版时按版本逐级登记。
 */
const PRESET_MIGRATIONS: ReadonlyMap<number, PresetMigration> = new Map();

/**
 * 把预设 JSON 逐级迁移到目标版本（默认当前版本）。
 * 版本缺失或非整数原样返回，交给 schema 校验报结构错误；
 * 高于目标版本或缺少某一步迁移时抛出明确错误（parsePresetJson 转为 E_MIGRATION）。
 */
export function migratePreset(
  raw: unknown,
  migrations: ReadonlyMap<number, PresetMigration> = PRESET_MIGRATIONS,
  targetVersion: number = CURRENT_PRESET_SCHEMA_VERSION,
): unknown {
  if (!isPlainObject(raw)) return raw;
  const version = raw.schema_version;
  if (typeof version !== "number" || !Number.isInteger(version)) return raw;
  if (version === targetVersion) return raw;
  if (version > targetVersion) {
    throw new Error(`不支持的预设版本：${String(version)}`);
  }
  let current: JsonObject = raw;
  let cursor = version;
  while (cursor < targetVersion) {
    const migration = migrations.get(cursor);
    if (!migration) {
      throw new Error(
        `不支持的预设版本：${String(version)}（缺少 v${cursor} → v${cursor + 1} 迁移）`,
      );
    }
    const next = migration(current);
    if (!isPlainObject(next)) {
      throw new Error(`预设 v${cursor} → v${cursor + 1} 迁移结果必须是对象`);
    }
    if (next.schema_version !== cursor + 1) {
      throw new Error(`预设 v${cursor} → v${cursor + 1} 迁移必须把 schema_version 更新为 ${cursor + 1}`);
    }
    current = next;
    cursor += 1;
  }
  return current;
}

export function parsePresetJson(text: string): PresetValidationResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as JsonValue;
  } catch {
    return failure([
      { severity: "error", code: "E_JSON", path: "$", message: "预设文件不是合法 JSON" },
    ]);
  }
  try {
    return validatePreset(migratePreset(raw));
  } catch (error) {
    return failure([
      {
        severity: "error",
        code: "E_MIGRATION",
        path: "$",
        message: error instanceof Error ? error.message : "预设迁移失败",
      },
    ]);
  }
}

export function serializePreset(preset: Preset): string {
  return `${JSON.stringify(preset, null, 2)}\n`;
}
