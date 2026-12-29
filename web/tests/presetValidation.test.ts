import { describe, expect, it } from "vitest";

import validationCases from "../../tests/fixtures/preset-validation-cases.json";
import rules from "../../catalog/presets/v1/validation-rules.json";
import {
  parsePresetJson,
  validatePreset,
  validatePresetCollection,
} from "../src/presets/schema";
import type { Preset, PresetDiagnostic } from "../src/presets/types";

interface ExpectedDiagnostic {
  severity: string;
  code: string;
  path?: string;
}

interface PresetCase {
  id: string;
  description: string;
  preset: unknown;
  expect: { valid: boolean; diagnostics: ExpectedDiagnostic[] };
}

interface CollectionCase {
  id: string;
  description: string;
  presets: unknown[];
  expect: { diagnostics: ExpectedDiagnostic[] };
}

const cases = (validationCases as unknown as { cases: PresetCase[] }).cases;
const collectionCases = (validationCases as unknown as { collection_cases: CollectionCase[] })
  .collection_cases;
const ruleCodes = new Set(
  Object.keys((rules as unknown as { diagnostics: Record<string, unknown> }).diagnostics),
);

function verifyDiagnostics(actual: PresetDiagnostic[], expected: ExpectedDiagnostic[]): void {
  // 不同 JSON Schema 实现产生的结构错误条数不同，向量只要求至少存在一条 E_SCHEMA；
  // 语义诊断（错误与告警）必须精确匹配。
  const expectsSchemaError = expected.some((item) => item.code === "E_SCHEMA");
  let remaining = [...actual];
  if (expectsSchemaError) {
    expect(remaining.some((item) => item.severity === "error" && item.code === "E_SCHEMA")).toBe(
      true,
    );
    remaining = remaining.filter((item) => item.code !== "E_SCHEMA");
  }
  const semanticExpected = expected.filter((item) => item.code !== "E_SCHEMA");
  expect(remaining.length).toBe(semanticExpected.length);
  for (const want of semanticExpected) {
    const index = remaining.findIndex(
      (item) =>
        item.severity === want.severity &&
        item.code === want.code &&
        (want.path === undefined || item.path === want.path),
    );
    expect(
      index,
      `缺少诊断 ${JSON.stringify(want)}；实际为 ${JSON.stringify(actual)}`,
    ).toBeGreaterThanOrEqual(0);
    remaining.splice(index, 1);
  }
}

describe("预设校验诊断与共享向量", () => {
  it("单预设共享向量产出一致的 valid 与诊断集合", () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const item of cases) {
      const result = validatePreset(item.preset);
      expect(result.ok, `${item.id}: ${item.description}`).toBe(item.expect.valid);
      verifyDiagnostics(result.diagnostics, item.expect.diagnostics);
      if (!result.ok) {
        expect(result.errors.length).toBeGreaterThan(0);
      }
    }
  });

  it("跨预设 context_id 冲突向量一致", () => {
    for (const item of collectionCases) {
      const diagnostics = validatePresetCollection(item.presets as Preset[]);
      verifyDiagnostics(diagnostics, item.expect.diagnostics);
    }
  });

  it("向量引用的诊断代码都在规则目录中，且核心规则有定义", () => {
    for (const item of cases) {
      for (const diagnostic of item.expect.diagnostics) {
        expect(ruleCodes, `${item.id} 使用了未登记代码 ${diagnostic.code}`).toContain(
          diagnostic.code,
        );
      }
    }
    for (const item of collectionCases) {
      for (const diagnostic of item.expect.diagnostics) {
        expect(ruleCodes, `${item.id} 使用了未登记代码 ${diagnostic.code}`).toContain(
          diagnostic.code,
        );
      }
    }
    for (const code of [
      "E_SCHEMA",
      "E_JSON",
      "E_MIGRATION",
      "E_NON_FINITE",
      "E_DUPLICATE_INSTANCE_ID",
      "E_PLACEMENT_OUT_OF_BOUNDS",
      "E_MAX_NOT_GREATER_THAN_MIN",
      "E_MULTIPLY_SHOW_PERCENTAGE_CONFLICT",
      "E_DUPLICATE_CONTEXT_ID",
      "W_RANGE_NOT_INCREASING",
      "W_UNKNOWN_STATE_PATH",
    ]) {
      expect(ruleCodes, `规则目录缺少 ${code}`).toContain(code);
    }
  });

  it("解析非 JSON 文本与不支持的版本返回稳定诊断代码", () => {
    const badJson = parsePresetJson("{bad");
    expect(badJson.ok).toBe(false);
    expect(badJson.diagnostics[0]?.code).toBe("E_JSON");
    const badVersion = parsePresetJson(JSON.stringify({ schema_version: 9 }));
    expect(badVersion.ok).toBe(false);
    expect(badVersion.diagnostics[0]?.code).toBe("E_MIGRATION");
    const nonFinite = validatePreset({ schema_version: 1, value: Number.NaN });
    expect(nonFinite.ok).toBe(false);
    expect(nonFinite.diagnostics[0]?.code).toBe("E_NON_FINITE");
  });
});
