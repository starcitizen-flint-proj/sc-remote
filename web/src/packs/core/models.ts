import { type JsonObject, isPlainObject } from "../../contracts";
import type { JsonValue } from "../../contracts";
import {
  isPresetColor,
  isPresetOrientation,
  resolveLampBinding,
  resolveNumberBinding,
  resolveStringBinding,
} from "../../presets/binding";
import {
  clamp01,
  computeRatio,
  formatNumber,
  isValidNumber,
  normalizeColorRange,
  normalizeMultiply,
  normalizePrecision,
  normalizeSegments,
  pickRangeColor,
  resolveProgressColor,
  segmentInfo,
  segmentWeight,
  type UiColorRangeEntry,
} from "../../ui/progress";
import type {
  IconViewModel,
  LampViewModel,
  LineViewModel,
  PackOrientation,
  PackTone,
  ProgressBarViewModel,
  ProgressCircleSegmentedViewModel,
  ProgressCircleViewModel,
  ProgressFillViewModel,
  ProgressSegmentCell,
  ProgressSegmentedViewModel,
  ReadOnlyComponentKey,
  TextViewModel,
  TitleViewModel,
  TraceSample,
  TraceViewModel,
  ValueViewModel,
} from "../api/types";

export interface ModelBuildInput {
  readonly config: JsonObject;
  readonly binding?: JsonObject;
  readonly state?: JsonValue | null;
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
}

function stringValue(raw: unknown, fallback = ""): string {
  return typeof raw === "string" ? raw : fallback;
}

function numberValue(raw: unknown, fallback: number): number {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
}

function booleanValue(raw: unknown, fallback: boolean): boolean {
  return typeof raw === "boolean" ? raw : fallback;
}

function toneValue(raw: unknown, fallback: PackTone): PackTone {
  return isPresetColor(raw) ? raw : fallback;
}

function orientationValue(raw: unknown): PackOrientation {
  return isPresetOrientation(raw) ? raw : "auto";
}

export interface TitleModelInput {
  readonly text?: unknown;
  readonly align?: unknown;
  readonly color?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

export function makeTitleModel(input: TitleModelInput = {}): TitleViewModel {
  return {
    text: stringValue(input.text),
    align:
      input.align === "center" || input.align === "right" ? input.align : "left",
    color: toneValue(input.color, "Bright"),
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildTitleModel(input: ModelBuildInput): TitleViewModel {
  const { config, binding, state } = input;
  return makeTitleModel({
    text: resolveStringBinding(state ?? null, binding ?? {}, stringValue(config.content)),
    align: config.align,
    color: config.color,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export interface TextModelInput {
  readonly text?: unknown;
  readonly color?: unknown;
  readonly scale?: unknown;
  readonly scroll?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

export function makeTextModel(input: TextModelInput = {}): TextViewModel {
  return {
    text: stringValue(input.text),
    color: toneValue(input.color, "Bright"),
    scale: input.scale === "lock" ? "lock" : "auto",
    scroll: input.scroll === "manual" ? "manual" : "auto",
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildTextModel(input: ModelBuildInput): TextViewModel {
  const { config, binding, state } = input;
  return makeTextModel({
    text: resolveStringBinding(state ?? null, binding ?? {}, stringValue(config.content)),
    color: config.color,
    scale: config.scale,
    scroll: config.scroll,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export interface IconModelInput {
  readonly icon?: unknown;
  readonly color?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

export function makeIconModel(input: IconModelInput = {}): IconViewModel {
  const icon = stringValue(input.icon, "circle");
  return {
    icon: icon.length > 0 ? icon : "circle",
    color: toneValue(input.color, "Bright"),
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildIconModel(input: ModelBuildInput): IconViewModel {
  return makeIconModel({
    icon: input.config.icon,
    color: input.config.color,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export interface LineModelInput {
  readonly color?: unknown;
  readonly strength?: unknown;
  readonly outerBorder?: unknown;
}

export function makeLineModel(input: LineModelInput = {}): LineViewModel {
  const raw = input.strength;
  const strength: 0.2 | 0.5 | 0.8 | 1 =
    raw === 0.2 || raw === 0.8 || raw === 1 ? raw : 0.5;
  return {
    color: toneValue(input.color, "Base"),
    strength,
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildLineModel(input: ModelBuildInput): LineViewModel {
  return makeLineModel({
    color: input.config.color,
    strength: input.config.strength,
    outerBorder: input.outerBorder,
  });
}

export interface ValueModelInput {
  readonly label?: unknown;
  readonly unit?: unknown;
  readonly precision?: unknown;
  readonly multiply?: unknown;
  readonly value?: unknown;
  readonly stale?: unknown;
  readonly lampColor?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

export function makeValueModel(input: ValueModelInput = {}): ValueViewModel {
  const precision = normalizePrecision(input.precision);
  const multiply = normalizeMultiply(input.multiply);
  const stale = booleanValue(input.stale, false);
  const value = isValidNumber(input.value) ? input.value : null;
  const valid = !stale && value !== null;
  const lampColor = valid && isPresetColor(input.lampColor) ? input.lampColor : null;
  return {
    label: stringValue(input.label),
    unit: stringValue(input.unit),
    valueText: valid ? formatNumber(value * multiply, precision) : "--",
    valid,
    stale,
    lampColor,
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildValueModel(input: ModelBuildInput): ValueViewModel {
  const { config, binding, state } = input;
  const path = typeof binding?.path === "string" ? binding.path : "";
  const numeric =
    path.length > 0 ? resolveNumberBinding(state ?? null, path) : { value: null, stale: false };
  let lampColor: string | null = null;
  if (numeric.value !== null && !numeric.stale) {
    const warningLamp = isPlainObject(config.warning_lamp) ? config.warning_lamp : null;
    if (warningLamp !== null && warningLamp.enabled === true && Array.isArray(warningLamp.ranges)) {
      if (warningLamp.ranges.length > 0) {
        const range = normalizeColorRange(warningLamp.ranges, "warning_lamp.ranges");
        lampColor = pickRangeColor(range, numeric.value);
      }
    }
  }
  return makeValueModel({
    label: config.label,
    unit: config.unit,
    precision: config.precision,
    multiply: config.multiply,
    value: numeric.value,
    stale: numeric.stale,
    lampColor,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export interface LampModelInput {
  readonly text?: unknown;
  readonly hint?: unknown;
  readonly color?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

export function makeLampModel(input: LampModelInput = {}): LampViewModel {
  return {
    text: stringValue(input.text),
    hint: stringValue(input.hint),
    color: toneValue(input.color, "Base"),
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export function buildLampModel(input: ModelBuildInput): LampViewModel {
  const resolved = resolveLampBinding(input.state ?? null, input.config, input.binding);
  return makeLampModel({
    text: input.config.content,
    hint: resolved.hint,
    color: resolved.color,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export interface ProgressModelInput {
  readonly label?: unknown;
  readonly unit?: unknown;
  readonly precision?: unknown;
  readonly multiply?: unknown;
  readonly min?: unknown;
  readonly max?: unknown;
  readonly showPercentage?: unknown;
  readonly color?: unknown;
  readonly colorRange?: unknown;
  readonly value?: unknown;
  readonly stale?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

function progressColorRange(raw: unknown): UiColorRangeEntry[] | null {
  return Array.isArray(raw) ? normalizeColorRange(raw) : null;
}

function makeProgressBase(input: ProgressModelInput): ProgressBarViewModel {
  const value = isValidNumber(input.value) ? input.value : null;
  const stale = booleanValue(input.stale, false);
  const valid = !stale && value !== null;
  const min = numberValue(input.min, 0);
  const max = numberValue(input.max, 1);
  const precision = normalizePrecision(input.precision);
  const multiply = normalizeMultiply(input.multiply);
  const showPercentage = booleanValue(input.showPercentage, false);
  const rawColor = input.color;
  const fallbackTone: PackTone = isPresetColor(rawColor) ? rawColor : "Base";
  const ratio = valid ? computeRatio(value, min, max) : 0;
  const range = progressColorRange(input.colorRange);
  const tone = valid
    ? resolveProgressColor(fallbackTone, range, ratio)
    : fallbackTone;
  const numberText = !valid
    ? "--"
    : showPercentage
      ? `${formatNumber(ratio * 100, precision)}%`
      : formatNumber(value * multiply, precision);
  return {
    label: stringValue(input.label),
    unit: stringValue(input.unit),
    numberText,
    valid,
    stale,
    ratio,
    progress: valid ? clamp01(ratio) : 0,
    tone,
    showPercentage,
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

function makeSegmentCells(
  base: ProgressBarViewModel,
  input: ProgressModelInput,
  segments: number,
  colorRangeSegmented: boolean,
): readonly ProgressSegmentCell[] {
  const range = progressColorRange(input.colorRange);
  const fallbackTone: PackTone = isPresetColor(input.color) ? input.color : "Base";
  const info = segmentInfo(base.progress, segments);
  const cells: ProgressSegmentCell[] = [];
  for (let index = 0; index < segments; index += 1) {
    const tone = colorRangeSegmented
      ? base.valid
        ? (pickRangeColor(range, (index + 0.5) / segments) ?? fallbackTone)
        : fallbackTone
      : base.tone;
    const weight = base.valid ? segmentWeight(index, info) : 20;
    cells.push({ tone, weight });
  }
  return cells;
}

export function makeProgressBarModel(input: ProgressModelInput = {}): ProgressBarViewModel {
  return makeProgressBase(input);
}

export interface ProgressSegmentedModelInput extends ProgressModelInput {
  readonly segments?: unknown;
  readonly colorRangeSegmented?: unknown;
}

export function makeProgressSegmentedModel(
  input: ProgressSegmentedModelInput = {},
): ProgressSegmentedViewModel {
  const base = makeProgressBase(input);
  const segments = normalizeSegments(input.segments);
  const colorRangeSegmented = booleanValue(input.colorRangeSegmented, true);
  return {
    ...base,
    segments,
    colorRangeSegmented,
    cells: makeSegmentCells(base, input, segments, colorRangeSegmented),
  };
}

export interface ProgressFillModelInput extends ProgressModelInput {
  readonly orientation?: unknown;
}

export function makeProgressFillModel(input: ProgressFillModelInput = {}): ProgressFillViewModel {
  return {
    ...makeProgressBase(input),
    orientation: orientationValue(input.orientation),
  };
}

export interface ProgressCircleModelInput extends ProgressModelInput {
  readonly reverse?: unknown;
}

export function makeProgressCircleModel(
  input: ProgressCircleModelInput = {},
): ProgressCircleViewModel {
  return {
    ...makeProgressBase(input),
    reverse: booleanValue(input.reverse, false),
  };
}

export interface ProgressCircleSegmentedModelInput extends ProgressCircleModelInput {
  readonly segments?: unknown;
  readonly colorRangeSegmented?: unknown;
}

export function makeProgressCircleSegmentedModel(
  input: ProgressCircleSegmentedModelInput = {},
): ProgressCircleSegmentedViewModel {
  const base = makeProgressBase(input);
  const segments = normalizeSegments(input.segments);
  const colorRangeSegmented = booleanValue(input.colorRangeSegmented, true);
  return {
    ...base,
    reverse: booleanValue(input.reverse, false),
    segments,
    colorRangeSegmented,
    cells: makeSegmentCells(base, input, segments, colorRangeSegmented),
  };
}

function progressInputFromBuild(input: ModelBuildInput): {
  base: ProgressModelInput;
  numeric: { value: number | null; stale: boolean };
} {
  const { config, binding, state } = input;
  const path = typeof binding?.path === "string" ? binding.path : "";
  const numeric =
    path.length > 0 ? resolveNumberBinding(state ?? null, path) : { value: null, stale: false };
  return {
    numeric,
    base: {
      label: config.label,
      unit: config.unit,
      precision: config.precision,
      multiply: config.multiply,
      min: numberValue(config.min, 0),
      max: numberValue(config.max, 1),
      showPercentage: config.show_percentage === true,
      color: config.color,
      colorRange: Array.isArray(config.color_range) ? config.color_range : undefined,
      value: numeric.value,
      stale: numeric.stale,
      showBackground: input.showBackground,
      outerBorder: input.outerBorder,
    },
  };
}

export function buildProgressBarModel(input: ModelBuildInput): ProgressBarViewModel {
  const { base } = progressInputFromBuild(input);
  return makeProgressBarModel(base);
}

export function buildProgressSegmentedModel(input: ModelBuildInput): ProgressSegmentedViewModel {
  const { base } = progressInputFromBuild(input);
  return makeProgressSegmentedModel({
    ...base,
    segments: numberValue(input.config.segments, 10),
    colorRangeSegmented: input.config.color_range_segmented !== false,
  });
}

export function buildProgressFillModel(input: ModelBuildInput): ProgressFillViewModel {
  const { base } = progressInputFromBuild(input);
  return makeProgressFillModel({
    ...base,
    orientation: orientationValue(input.config.orientation),
  });
}

export function buildProgressCircleModel(input: ModelBuildInput): ProgressCircleViewModel {
  const { base } = progressInputFromBuild(input);
  return makeProgressCircleModel({
    ...base,
    reverse: input.config.reverse === true,
  });
}

export function buildProgressCircleSegmentedModel(
  input: ModelBuildInput,
): ProgressCircleSegmentedViewModel {
  const { base } = progressInputFromBuild(input);
  return makeProgressCircleSegmentedModel({
    ...base,
    reverse: input.config.reverse === true,
    segments: numberValue(input.config.segments, 10),
    colorRangeSegmented: input.config.color_range_segmented !== false,
  });
}

export interface TraceModelInput {
  readonly label?: unknown;
  readonly unit?: unknown;
  readonly precision?: unknown;
  readonly multiply?: unknown;
  readonly min?: unknown;
  readonly max?: unknown;
  readonly windowS?: unknown;
  readonly color?: unknown;
  readonly colorRange?: unknown;
  readonly value?: unknown;
  readonly stale?: unknown;
  readonly samples?: unknown;
  readonly now?: unknown;
  readonly showBackground?: unknown;
  readonly outerBorder?: unknown;
}

function normalizeTraceSamples(
  raw: unknown,
  now: number,
  windowS: number,
): readonly TraceSample[] {
  if (!Array.isArray(raw)) return [];
  const windowMs = windowS * 1000;
  const result: TraceSample[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const timestamp = item.timestamp;
    if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) continue;
    if (timestamp < now - windowMs || timestamp > now) continue;
    const value = item.value;
    result.push({
      value: typeof value === "number" && Number.isFinite(value) ? value : null,
      timestamp,
    });
  }
  return result;
}

export function makeTraceModel(input: TraceModelInput = {}): TraceViewModel {
  const value = isValidNumber(input.value) ? input.value : null;
  const stale = booleanValue(input.stale, false);
  const valid = !stale && value !== null;
  const min = numberValue(input.min, 0);
  const max = numberValue(input.max, 1);
  const precision = normalizePrecision(input.precision);
  const multiply = normalizeMultiply(input.multiply);
  const now = numberValue(input.now, Date.now());
  const windowS = numberValue(input.windowS, 30);
  const range = progressColorRange(input.colorRange);
  const fallbackTone: PackTone = isPresetColor(input.color) ? input.color : "Base";
  const ratio = valid ? computeRatio(value, min, max) : 0;
  const tone = valid ? resolveProgressColor(fallbackTone, range, ratio) : fallbackTone;
  return {
    label: stringValue(input.label),
    unit: stringValue(input.unit),
    numberText: valid ? formatNumber(value * multiply, precision) : "--",
    valid,
    stale,
    min,
    max,
    windowS,
    samples: normalizeTraceSamples(input.samples, now, windowS),
    now,
    tone,
    showBackground: booleanValue(input.showBackground, true),
    outerBorder: booleanValue(input.outerBorder, false),
  };
}

export interface TraceBuildContext {
  readonly samples: readonly TraceSample[];
  readonly now: number;
}

export function buildTraceModel(
  input: ModelBuildInput,
  context: TraceBuildContext,
): TraceViewModel {
  const { config, binding, state } = input;
  const path = typeof binding?.path === "string" ? binding.path : "";
  const numeric =
    path.length > 0 ? resolveNumberBinding(state ?? null, path) : { value: null, stale: false };
  return makeTraceModel({
    label: config.label,
    unit: config.unit,
    precision: config.precision,
    multiply: config.multiply,
    min: config.min,
    max: config.max,
    windowS: numberValue(config.window_s, 30),
    color: config.color,
    colorRange: Array.isArray(config.color_range) ? config.color_range : undefined,
    value: numeric.value,
    stale: numeric.stale,
    samples: context.samples,
    now: context.now,
    showBackground: input.showBackground,
    outerBorder: input.outerBorder,
  });
}

export type ReadOnlyModel =
  | TitleViewModel
  | TextViewModel
  | IconViewModel
  | LineViewModel
  | ValueViewModel
  | LampViewModel
  | ProgressBarViewModel
  | ProgressSegmentedViewModel
  | ProgressFillViewModel
  | ProgressCircleViewModel
  | ProgressCircleSegmentedViewModel
  | TraceViewModel;

export function buildReadOnlyModel(
  key: ReadOnlyComponentKey,
  input: ModelBuildInput,
  trace?: TraceBuildContext,
): ReadOnlyModel {
  switch (key) {
    case "title@1":
      return buildTitleModel(input);
    case "text@1":
      return buildTextModel(input);
    case "icon@1":
      return buildIconModel(input);
    case "line@1":
      return buildLineModel(input);
    case "value@1":
      return buildValueModel(input);
    case "lamp@1":
      return buildLampModel(input);
    case "progress_bar@1":
      return buildProgressBarModel(input);
    case "progress_segmented@1":
      return buildProgressSegmentedModel(input);
    case "progress_fill@1":
      return buildProgressFillModel(input);
    case "progress_circle@1":
      return buildProgressCircleModel(input);
    case "progress_circle_segmented@1":
      return buildProgressCircleSegmentedModel(input);
    case "trace@1":
      return buildTraceModel(
        input,
        trace ?? { samples: [], now: Date.now() },
      );
  }
}

export function buildProgressConfigInput(
  config: JsonObject,
  binding: JsonObject | undefined,
  state: JsonValue | null | undefined,
  showBackground: boolean,
  outerBorder: boolean,
): ProgressModelInput & Record<string, unknown> {
  const path = typeof binding?.path === "string" ? binding.path : "";
  const numeric =
    path.length > 0 ? resolveNumberBinding(state ?? null, path) : { value: null, stale: false };
  return {
    label: config.label,
    unit: config.unit,
    precision: config.precision,
    multiply: config.multiply,
    min: config.min,
    max: config.max,
    showPercentage: config.show_percentage === true,
    color: config.color,
    colorRange: Array.isArray(config.color_range) ? config.color_range : undefined,
    value: numeric.value,
    stale: numeric.stale,
    segments: config.segments,
    colorRangeSegmented: config.color_range_segmented !== false,
    reverse: config.reverse === true,
    orientation: config.orientation,
    showBackground,
    outerBorder,
  };
}

