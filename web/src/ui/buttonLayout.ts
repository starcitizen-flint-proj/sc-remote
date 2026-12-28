import {
  BUTTON_TIERS,
  resolveButtonTier,
  resolveVerticalButtonTier,
  verticalButtonPadX,
  type ButtonTier,
} from "./sizing";

export type ButtonOrientation = "auto" | "horizontal" | "vertical";

export interface ButtonLayoutInput {
  label: string;
  sub: string;
  width: number;
  height: number;
  orientation: ButtonOrientation;
  kind?: "normal" | "switch";
  outerBorder?: boolean;
  /** 是否允许显示图标（switch 固定有图标）。 */
  hasIcon?: boolean;
}

export interface ButtonLayoutResult {
  orientation: "horizontal" | "vertical";
  tier: ButtonTier;
  fontSize: number;
  iconVisible: boolean;
  subVisible: boolean;
  truncated: boolean;
  clampLines: number;
  innerWidth: number;
  innerHeight: number;
  iconSize: number;
  iconGap: number;
  subFont: number;
  bottomBorder: number;
  padX: number;
  corner: number;
}

const LINE_HEIGHT = 1.1;
const TIER_ORDER: ButtonTier[] = [
  "micro",
  "compact",
  "small",
  "standard",
  "large",
  "xlarge",
  "display",
];

let measureContext: CanvasRenderingContext2D | null | undefined;

function getContext(): CanvasRenderingContext2D | null {
  if (measureContext !== undefined) return measureContext;
  if (typeof document === "undefined") {
    measureContext = null;
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    measureContext = canvas.getContext("2d");
  } catch {
    measureContext = null;
  }
  return measureContext ?? null;
}

function charUnitWidth(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code > 0x2e7f) return 1;
  if (char === " ") return 0.32;
  if (/[.,:;!'|ilI]/.test(char)) return 0.3;
  if (/[A-Z]/.test(char)) return 0.68;
  if (/[0-9]/.test(char)) return 0.58;
  return 0.56;
}

function measureWidth(text: string, fontSize: number, letterSpacingEm = 0): number {
  if (text.length === 0) return 0;
  const ctx = getContext();
  let width = 0;
  if (ctx) {
    ctx.font = `700 ${fontSize}px "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
    width = ctx.measureText(text).width;
  }
  if (!(width > 0)) {
    width = [...text].reduce((sum, char) => sum + charUnitWidth(char) * fontSize, 0);
  }
  return width + letterSpacingEm * fontSize * text.length;
}

function wrappedHeight(text: string, fontSize: number, width: number): number {
  const maxWidth = Math.max(1, width);
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    if (paragraph.length === 0) {
      lines += 1;
      continue;
    }
    let current = 0;
    let count = 1;
    for (const char of paragraph) {
      const w = measureWidth(char, fontSize);
      if (current + w > maxWidth && current > 0) {
        count += 1;
        current = w;
      } else {
        current += w;
      }
    }
    lines += count;
  }
  return Math.max(1, lines) * fontSize * LINE_HEIGHT;
}

function previousTier(tier: ButtonTier): ButtonTier | null {
  const index = TIER_ORDER.indexOf(tier);
  return index > 0 ? (TIER_ORDER[index - 1] ?? null) : null;
}

export function resolveButtonOrientation(
  width: number,
  height: number,
  orientation: ButtonOrientation,
): "horizontal" | "vertical" {
  if (orientation === "horizontal" || orientation === "vertical") return orientation;
  return height >= width * 1.2 ? "vertical" : "horizontal";
}

/** 按按钮尺寸、方向与文本内容计算档位、字号与溢出处理（UI_STYLE 3.2.1）。 */
export function computeButtonLayout(input: ButtonLayoutInput): ButtonLayoutResult {
  const width = Math.max(1, input.width);
  const height = Math.max(1, input.height);
  const orientation = resolveButtonOrientation(width, height, input.orientation);
  const kind = input.kind ?? "normal";
  const inset = input.outerBorder ? 4 : 3;
  const tier =
    orientation === "horizontal" ? resolveButtonTier(height) : resolveVerticalButtonTier(width);
  const base = BUTTON_TIERS[tier];
  const prev = previousTier(tier);
  const padX = orientation === "horizontal" ? base.padX : verticalButtonPadX(tier);
  const iconSize = base.mainFont;
  const iconGap = Math.round(base.mainFont * 0.5);
  const bottomBorder = base.bottomBorder;
  const contentWidth =
    kind === "switch"
      ? width - (inset + bottomBorder) - (inset + 1)
      : width - 2 * (inset + 1);
  const contentHeight =
    kind === "switch"
      ? height - 2 * (inset + 1)
      : height - (inset + 1) - (inset + bottomBorder);
  const innerWidth = Math.max(1, contentWidth - padX * 2);
  const innerHeight = Math.max(
    1,
    orientation === "vertical" ? contentHeight - padX * 2 : contentHeight,
  );
  const hasSub = input.sub.trim().length > 0;
  const hasIcon = input.hasIcon !== false;
  const subFont = base.subFont;
  const lineHeight = (fs: number): number => fs * LINE_HEIGHT;
  const linesOf = (h: number, fs: number): number => Math.max(1, Math.round(h / lineHeight(fs)));

  const result: ButtonLayoutResult = {
    orientation,
    tier,
    fontSize: base.mainFont,
    iconVisible: hasIcon,
    subVisible: hasSub,
    truncated: false,
    clampLines: 1,
    innerWidth,
    innerHeight,
    iconSize,
    iconGap,
    subFont,
    bottomBorder,
    padX,
    corner: bottomBorder >= 4 ? 12 : 8,
  };

  if (orientation === "horizontal") {
    const tagWidth = hasSub ? measureWidth(input.sub, subFont, 0.06) : 0;
    const widthWithSub = Math.max(
      1,
      innerWidth - (hasIcon ? iconSize + iconGap : 0) - (hasSub ? tagWidth + 8 : 0),
    );
    const widthNoSub = Math.max(1, innerWidth - (hasIcon ? iconSize + iconGap : 0));
    const clampFor = (fs: number): number =>
      Math.max(1, Math.floor((innerHeight + 0.01) / lineHeight(fs)));

    let heightNeeded = wrappedHeight(input.label, base.mainFont, widthWithSub);
    if (heightNeeded <= innerHeight + 0.01) {
      result.fontSize = base.mainFont;
      result.clampLines = linesOf(heightNeeded, base.mainFont);
      return result;
    }
    let currentFont = base.mainFont;
    if (prev) {
      currentFont = BUTTON_TIERS[prev].mainFont;
      heightNeeded = wrappedHeight(input.label, currentFont, widthWithSub);
      if (heightNeeded <= innerHeight + 0.01) {
        result.fontSize = currentFont;
        result.clampLines = linesOf(heightNeeded, currentFont);
        return result;
      }
    }
    if (hasSub) {
      heightNeeded = wrappedHeight(input.label, currentFont, widthNoSub);
      if (heightNeeded <= innerHeight + 0.01) {
        result.fontSize = currentFont;
        result.subVisible = false;
        result.clampLines = linesOf(heightNeeded, currentFont);
        return result;
      }
    }
    result.fontSize = currentFont;
    result.subVisible = false;
    result.truncated = true;
    result.clampLines = clampFor(currentFont);
    return result;
  }

  const tagWidth = hasSub ? measureWidth(input.sub, subFont, 0.06) : 0;
  const tagHiddenByWidth = hasSub && tagWidth > innerWidth + 0.01;
  result.subVisible = hasSub && !tagHiddenByWidth;
  const availHeight = (iconVisible: boolean): number =>
    Math.max(
      0,
      innerHeight -
        (iconVisible ? iconSize + iconGap : 0) -
        (subFont + 8),
    );
  const clampFor = (fs: number, iconVisible: boolean): number =>
    Math.max(1, Math.floor((availHeight(iconVisible) + 0.01) / lineHeight(fs)));

  let heightNeeded = wrappedHeight(input.label, base.mainFont, innerWidth);
  if (heightNeeded <= availHeight(hasIcon) + 0.01) {
    result.fontSize = base.mainFont;
    result.iconVisible = hasIcon;
    result.clampLines = linesOf(heightNeeded, base.mainFont);
    return result;
  }
  let currentFont = base.mainFont;
  if (prev) {
    currentFont = BUTTON_TIERS[prev].mainFont;
    heightNeeded = wrappedHeight(input.label, currentFont, innerWidth);
    if (heightNeeded <= availHeight(hasIcon) + 0.01) {
      result.fontSize = currentFont;
      result.iconVisible = hasIcon;
      result.clampLines = linesOf(heightNeeded, currentFont);
      return result;
    }
  }
  if (hasIcon) {
    heightNeeded = wrappedHeight(input.label, currentFont, innerWidth);
    if (heightNeeded <= availHeight(false) + 0.01) {
      result.fontSize = currentFont;
      result.iconVisible = false;
      result.clampLines = linesOf(heightNeeded, currentFont);
      return result;
    }
  }
  result.fontSize = currentFont;
  result.iconVisible = false;
  result.truncated = true;
  result.clampLines = clampFor(currentFont, false);
  return result;
}
