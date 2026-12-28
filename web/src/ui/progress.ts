import { UI_TONES, uiToneCssValue, type UiTone } from "./tokens";

/** 数值进度 / 趋势组件共用的数值与配色工具。 */

export interface UiColorRangeEntry {
  color: UiTone;
  value: number;
}

export interface UiSegmentInfo {
  full: number;
  remainder: number;
  partialIndex: number | null;
  /** 余数格混合后的主题色占比（20% + 80% × 余数）。 */
  weight: number;
}

export function isValidNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function normalizePrecision(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return 0;
  return Math.min(6, Math.max(0, value));
}

export function normalizeMultiply(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
}

export function normalizeSegments(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return 10;
  return Math.min(32, Math.max(2, value));
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function formatPercent(ratio: number): string {
  return `${Number((ratio * 100).toFixed(4))}%`;
}

export function computeRatio(value: number, min: number, max: number): number {
  const span = max - min;
  if (!Number.isFinite(span) || span <= 0) return 0;
  return (value - min) / span;
}

export function formatNumber(value: number, precision: number): string {
  return value.toFixed(precision);
}

export function isUiTone(value: unknown): value is UiTone {
  return typeof value === "string" && (UI_TONES as readonly string[]).includes(value);
}

/**
 * 校验并返回严格递增的配色区间；空数组返回 null（视为无区间）；
 * 结构错误、非严格递增返回 null 并给出警告。
 */
export function normalizeColorRange(
  input: unknown,
  fieldName = "color_range",
): UiColorRangeEntry[] | null {
  if (!Array.isArray(input)) return null;
  if (input.length === 0) return null;
  const result: UiColorRangeEntry[] = [];
  let previous = -Infinity;
  for (const item of input) {
    if (typeof item !== "object" || item === null) {
      console.warn(`[ui] ${fieldName} 结构错误，回退静态颜色`);
      return null;
    }
    const record = item as Record<string, unknown>;
    if (!isUiTone(record.color) || !isValidNumber(record.value)) {
      console.warn(`[ui] ${fieldName} 结构错误，回退静态颜色`);
      return null;
    }
    if (record.value <= previous) {
      console.warn(`[ui] ${fieldName} 必须按 value 严格递增，回退静态颜色`);
      return null;
    }
    previous = record.value;
    result.push({ color: record.color, value: record.value });
  }
  return result;
}

/** 上界规则（<= 边界），x 超过最后一项时沿用最后一项颜色。 */
export function pickRangeColor(
  range: readonly UiColorRangeEntry[] | null,
  x: number,
): UiTone | null {
  if (range === null || range.length === 0 || !Number.isFinite(x)) return null;
  for (const entry of range) {
    if (x <= entry.value) return entry.color;
  }
  const last = range[range.length - 1];
  return last ? last.color : null;
}

export function resolveProgressColor(
  color: UiTone | undefined,
  range: readonly UiColorRangeEntry[] | null,
  ratio: number,
): UiTone {
  const fallback: UiTone = isUiTone(color) ? color : "Base";
  return pickRangeColor(range, ratio) ?? fallback;
}

/** 派生色：pct% tone + (100-pct)% 页面背景。 */
export function mixToneCss(tone: UiTone, pct: number): string {
  const weight = Math.max(0, Math.min(100, pct));
  return `color-mix(in srgb, ${uiToneCssValue(tone)} ${weight}%, var(--sc-background, #080808) ${100 - weight}%)`;
}

export function segmentInfo(progress: number, segments: number): UiSegmentInfo {
  const p = clamp01(progress);
  const exact = p * segments;
  let full = Math.floor(exact + 1e-9);
  let remainder = exact - full;
  if (remainder < 1e-9) remainder = 0;
  if (full >= segments) {
    full = segments;
    remainder = 0;
  }
  return {
    full,
    remainder,
    partialIndex: remainder > 0 ? full : null,
    weight: 20 + 80 * remainder,
  };
}

/** 分段组件每段的主题色占比：整格 100%、余数格混合、未点亮 20%。 */
export function segmentWeight(index: number, info: UiSegmentInfo): number {
  if (index < info.full) return 100;
  if (index === info.partialIndex) return info.weight;
  return 20;
}
