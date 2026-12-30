import { type JsonObject, type JsonValue, isPlainObject } from "../contracts";
import { UI_TONES } from "../ui/tokens";
import { resolvePath } from "./path";
import type { PresetColor, PresetOrientation } from "./types";

export type SwitchState = "off" | "on" | "opening" | "closing";

export interface ResolvedInputBinding {
  label: string;
  icon: string;
  color: PresetColor;
  orientation: PresetOrientation;
  available: boolean;
}

export interface ResolvedSwitchBinding {
  state: SwitchState;
  enabled: boolean;
}

export interface ResolvedLampBinding {
  hint: string;
  color: PresetColor;
}

const SWITCH_STATES: readonly SwitchState[] = ["off", "on", "opening", "closing"];
const ORIENTATIONS: readonly PresetOrientation[] = ["auto", "horizontal", "vertical"];

function isScalar(value: JsonValue | undefined): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

export function isPresetColor(value: unknown): value is PresetColor {
  return typeof value === "string" && (UI_TONES as readonly string[]).includes(value);
}

export function isPresetOrientation(value: unknown): value is PresetOrientation {
  return typeof value === "string" && (ORIENTATIONS as readonly string[]).includes(value);
}

export function isObjectState(value: JsonValue | null | undefined): JsonObject | null {
  return isPlainObject(value) ? value : null;
}

export function isStaleState(state: JsonValue | null | undefined): boolean {
  const root = isObjectState(state);
  const frame = isObjectState(root?.frame);
  return frame?.stale === true;
}

export function matchCondition(value: JsonValue | undefined, match: unknown): boolean {
  if (!isPlainObject(match) || value === undefined) return false;
  for (const [key, expected] of Object.entries(match)) {
    if (key === "eq") {
      if (!isScalar(value) || !isScalar(expected as JsonValue) || value !== expected) return false;
    } else if (key === "in") {
      if (!Array.isArray(expected) || !isScalar(value) || !expected.includes(value)) return false;
    } else if (key === "gte") {
      if (typeof value !== "number" || typeof expected !== "number" || !(value >= expected)) {
        return false;
      }
    } else if (key === "lte") {
      if (typeof value !== "number" || typeof expected !== "number" || !(value <= expected)) {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

function matchesFirst(value: JsonValue | undefined, cases: unknown): JsonObject | null {
  if (!Array.isArray(cases)) return null;
  for (const item of cases) {
    if (!isPlainObject(item)) continue;
    if (matchCondition(value, item.match)) return item;
  }
  return null;
}

export function resolveNumberBinding(
  state: JsonValue | null | undefined,
  path: string,
): { value: number | null; stale: boolean } {
  const raw = resolvePath(state, path);
  return {
    value: typeof raw === "number" && Number.isFinite(raw) ? raw : null,
    stale: isStaleState(state),
  };
}

export function resolveStringBinding(
  state: JsonValue | null | undefined,
  binding: unknown,
  fallback: string,
): string {
  if (!isPlainObject(binding) || typeof binding.path !== "string") return fallback;
  const raw = resolvePath(state, binding.path);
  return typeof raw === "string" ? raw : fallback;
}

export function resolveLampBinding(
  state: JsonValue | null | undefined,
  config: JsonObject,
  binding: unknown,
): ResolvedLampBinding {
  const configColor: PresetColor = isPresetColor(config.color) ? config.color : "Base";
  if (!isPlainObject(binding) || typeof binding.path !== "string") {
    return {
      hint: typeof config.hint === "string" ? config.hint : "",
      color: configColor,
    };
  }
  const fallback = resolveLampDefault(binding.default);
  const raw = resolvePath(state, binding.path);
  if (raw === undefined || isStaleState(state) || !isScalar(raw)) return fallback;
  const matched = matchesFirst(raw, binding.cases);
  if (matched === null) return fallback;
  const hint = typeof matched.hint === "string" ? matched.hint : "";
  const color = isPresetColor(matched.color) ? matched.color : fallback.color;
  return { hint, color };
}

function resolveLampDefault(source: unknown): ResolvedLampBinding {
  if (!isPlainObject(source)) return { hint: "", color: "Base" };
  return {
    hint: typeof source.hint === "string" ? source.hint : "",
    color: isPresetColor(source.color) ? source.color : "Base",
  };
}

function evalEnabledCases(
  state: JsonValue | null | undefined,
  path: unknown,
  cases: unknown,
): boolean {
  if (typeof path !== "string" || isStaleState(state)) return false;
  const raw = resolvePath(state, path);
  if (raw === undefined || !isScalar(raw)) return false;
  if (!Array.isArray(cases)) return false;
  for (const item of cases) {
    if (!isPlainObject(item)) continue;
    if (matchCondition(raw, item.match)) {
      return item.enabled === undefined ? true : item.enabled === true;
    }
  }
  return false;
}

function configColor(config: JsonObject): PresetColor {
  return isPresetColor(config.color) ? config.color : "Base";
}

function configIcon(config: JsonObject): string {
  return typeof config.icon === "string" && config.icon.length > 0 ? config.icon : "circle";
}

function configOrientation(config: JsonObject): PresetOrientation {
  return isPresetOrientation(config.orientation) ? config.orientation : "auto";
}

function defaultLabel(config: JsonObject): string {
  return typeof config.label === "string" ? config.label : "";
}

export function resolveInputBinding(
  state: JsonValue | null | undefined,
  config: JsonObject,
  binding: unknown,
): ResolvedInputBinding {
  const base: ResolvedInputBinding = {
    label: defaultLabel(config),
    icon: configIcon(config),
    color: configColor(config),
    orientation: configOrientation(config),
    available: true,
  };
  if (!isPlainObject(binding) || typeof binding.path !== "string") return base;
  const raw = resolvePath(state, binding.path);
  const stale = isStaleState(state);
  const stateValid = raw !== undefined && !stale && isScalar(raw);
  const split = typeof binding.enabled_path === "string";
  const fallback = isPlainObject(binding.default) ? binding.default : {};
  const applyFields = (source: JsonObject): ResolvedInputBinding => ({
    label: typeof source.label === "string" ? source.label : base.label,
    icon: typeof source.icon === "string" && source.icon.length > 0 ? source.icon : base.icon,
    color: isPresetColor(source.color) ? source.color : base.color,
    orientation: base.orientation,
    available: base.available,
  });
  if (!stateValid) {
    const resolved = applyFields(fallback);
    resolved.available = false;
    return resolved;
  }
  const matched = matchesFirst(raw, binding.cases);
  const resolved = matched !== null ? applyFields(matched) : applyFields(fallback);
  if (split) {
    resolved.available =
      binding.enabled_path === ""
        ? true
        : evalEnabledCases(state, binding.enabled_path, binding.enabled_cases);
  } else if (matched !== null) {
    resolved.available = matched.available === undefined ? true : matched.available === true;
  } else {
    resolved.available = fallback.available === undefined ? false : fallback.available === true;
  }
  return resolved;
}

function normalizeSwitchState(value: unknown, fallback: SwitchState): SwitchState {
  return typeof value === "string" && (SWITCH_STATES as readonly string[]).includes(value)
    ? (value as SwitchState)
    : fallback;
}

export function resolveSwitchBinding(
  state: JsonValue | null | undefined,
  binding: unknown,
): ResolvedSwitchBinding {
  if (!isPlainObject(binding) || typeof binding.path !== "string") {
    return { state: "off", enabled: false };
  }
  const split = typeof binding.enabled_path === "string";
  const fallback = isPlainObject(binding.default) ? binding.default : {};
  const fallbackState = normalizeSwitchState(fallback.state, "off");
  const raw = resolvePath(state, binding.path);
  const stale = isStaleState(state);
  const stateValid = raw !== undefined && !stale && isScalar(raw);
  if (!stateValid) {
    return { state: fallbackState, enabled: false };
  }
  const matched = matchesFirst(raw, binding.cases);
  const switchState = matched === null ? fallbackState : normalizeSwitchState(matched.state, "off");
  if (split) {
    return {
      state: switchState,
      enabled:
        binding.enabled_path === ""
          ? true
          : evalEnabledCases(state, binding.enabled_path, binding.enabled_cases),
    };
  }
  if (matched === null) {
    return {
      state: fallbackState,
      enabled: fallback.enabled === undefined ? false : fallback.enabled === true,
    };
  }
  return {
    state: switchState,
    enabled: matched.enabled === undefined ? true : matched.enabled === true,
  };
}
