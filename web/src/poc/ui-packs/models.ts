import { type JsonObject, isPlainObject } from "../../contracts";
import { isPresetColor, resolveNumberBinding } from "../../presets/binding";
import { normalizeColorRange, pickRangeColor } from "../../ui/progress";
import type { JsonValue } from "../../contracts";
import type { ValueViewModel } from "./protocol";

export function numberConfig(config: JsonObject, key: string, fallback: number): number {
  const value = config[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function stringConfig(config: JsonObject, key: string, fallback = ""): string {
  const value = config[key];
  return typeof value === "string" ? value : fallback;
}

export function buildValueViewModel(
  config: JsonObject,
  binding: JsonObject | undefined,
  state: JsonValue | null,
  style: { background: boolean; border: boolean },
): ValueViewModel {
  const path = typeof binding?.path === "string" ? binding.path : "";
  const numeric = path.length > 0 ? resolveNumberBinding(state, path) : { value: null, stale: false };
  const precisionRaw = numberConfig(config, "precision", 0);
  const precision = Math.min(6, Math.max(0, Number.isInteger(precisionRaw) ? precisionRaw : 0));
  const multiply = numberConfig(config, "multiply", 1);
  const effectiveMultiply = multiply > 0 ? multiply : 1;
  const valid =
    !numeric.stale && typeof numeric.value === "number" && Number.isFinite(numeric.value);
  const valueText = valid ? (numeric.value! * effectiveMultiply).toFixed(precision) : "--";

  let lampColor: string | null = null;
  if (valid) {
    const warningLamp = isPlainObject(config.warning_lamp) ? config.warning_lamp : null;
    if (warningLamp !== null && warningLamp.enabled === true && Array.isArray(warningLamp.ranges)) {
      const range = normalizeColorRange(warningLamp.ranges, "warning_lamp.ranges");
      lampColor = pickRangeColor(range, numeric.value!);
    }
  }

  return Object.freeze({
    label: stringConfig(config, "label"),
    unit: stringConfig(config, "unit"),
    valueText,
    valid,
    stale: numeric.stale,
    lampColor,
    showBackground: style.background,
    outerBorder: style.border,
  });
}

export function normalizeTone(raw: unknown): string {
  return isPresetColor(raw) ? raw : "Base";
}
