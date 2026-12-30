import { computeButtonLayout, resolveButtonOrientation, type ButtonLayoutResult } from "../buttonLayout";
import { BUTTON_TIERS, resolveVerticalButtonTier, verticalButtonPadX } from "../sizing";

const TIER_ORDER = ["micro", "compact", "small", "standard", "large", "xlarge", "display"] as const;

function tierRank(tier: ButtonLayoutResult["tier"]): number {
  return TIER_ORDER.indexOf(tier);
}

function previousTier(tier: ButtonLayoutResult["tier"]): ButtonLayoutResult["tier"] | null {
  const index = TIER_ORDER.indexOf(tier);
  return index > 0 ? (TIER_ORDER[index - 1] ?? null) : null;
}

function charCount(text: string): number {
  return [...text.replace(/\n/g, "")].length;
}

export interface OrientationProbeCase {
  id: string;
  component?: string;
  label: string;
  sub?: string;
  kind?: "normal" | "switch";
  width: number;
  height: number;
}

export interface VerticalTextProbeResult {
  fontSize: number;
  tier: ButtonLayoutResult["tier"];
  iconVisible: boolean;
  subVisible: boolean;
  truncated: boolean;
  columns: number;
  charsPerColumn: number;
  iconSize: number;
  iconGap: number;
  subFont: number;
  padX: number;
}

export interface OrientationProbeResult {
  /** 当前 auto 结果；只有 orientation === "vertical" 的用例参与纵向布局试排评估。 */
  auto: ButtonLayoutResult;
  /** 当前纵向布局（横向文本换行）的显式计算结果。 */
  currentVertical: ButtonLayoutResult;
  /**
   * 测试模拟：同样为纵向按钮布局，但文本改为竖排（每个字竖向排列、按高度换列，
   * 字步进 = 字号，列宽 = 字号 × 1.1）。暂只针对纯文本标签（无副文本）评估。
   */
  verticalText: VerticalTextProbeResult;
  /** 竖排文本是否只有一列（不触发换列）。 */
  singleColumn: boolean;
  /** 仅在 auto 为 vertical 且竖排文本单列时评估：放得下且最终主字号比当前横向文本更大。 */
  verticalTextBetter: boolean;
  /** 仅在 auto 为 vertical 且竖排文本单列时评估：竖排不截断而当前横向文本截断（尺寸不一定更大）。 */
  fixesTruncation: boolean;
}

function simulateVerticalTextLayout(input: OrientationProbeCase): VerticalTextProbeResult {
  const width = Math.max(1, input.width);
  const height = Math.max(1, input.height);
  const kind = input.kind ?? "normal";
  const tier = resolveVerticalButtonTier(width);
  const base = BUTTON_TIERS[tier];
  const prevTier = previousTier(tier);
  const inset = 3;
  const padX = verticalButtonPadX(tier);
  const iconSize = base.mainFont;
  const iconGap = Math.round(base.mainFont * 0.5);
  const subFont = base.subFont;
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
  const innerHeight = Math.max(1, contentHeight - padX * 2);
  const totalChars = charCount(input.label);
  const hasIcon = true;

  const availHeight = (iconVisible: boolean): number =>
    Math.max(0, innerHeight - (iconVisible ? iconSize + iconGap : 0) - (subFont + 8));

  const metrics = (
    fontSize: number,
    iconVisible: boolean,
  ): { fits: boolean; columns: number; charsPerColumn: number } => {
    const available = availHeight(iconVisible);
    if (totalChars === 0 || available < fontSize) {
      return { fits: totalChars === 0, columns: 0, charsPerColumn: 0 };
    }
    const charsPerColumn = Math.max(1, Math.floor((available + 0.01) / fontSize));
    const columns = Math.max(1, Math.ceil(totalChars / charsPerColumn));
    const columnsWidth = columns * fontSize * 1.1;
    return {
      fits: columnsWidth <= innerWidth + 0.01,
      columns,
      charsPerColumn,
    };
  };

  let currentFont = base.mainFont;
  let currentMetrics = metrics(currentFont, hasIcon);
  if (currentMetrics.fits) {
    return {
      fontSize: currentFont,
      tier,
      iconVisible: hasIcon,
      subVisible: false,
      truncated: false,
      columns: currentMetrics.columns,
      charsPerColumn: currentMetrics.charsPerColumn,
      iconSize,
      iconGap,
      subFont,
      padX,
    };
  }
  if (prevTier) {
    currentFont = BUTTON_TIERS[prevTier].mainFont;
    currentMetrics = metrics(currentFont, hasIcon);
    if (currentMetrics.fits) {
      return {
        fontSize: currentFont,
        tier,
        iconVisible: hasIcon,
        subVisible: false,
        truncated: false,
        columns: currentMetrics.columns,
        charsPerColumn: currentMetrics.charsPerColumn,
        iconSize,
        iconGap,
        subFont,
        padX,
      };
    }
  }
  if (hasIcon) {
    currentMetrics = metrics(currentFont, false);
    if (currentMetrics.fits) {
      return {
        fontSize: currentFont,
        tier,
        iconVisible: false,
        subVisible: false,
        truncated: false,
        columns: currentMetrics.columns,
        charsPerColumn: currentMetrics.charsPerColumn,
        iconSize,
        iconGap,
        subFont,
        padX,
      };
    }
  }
  return {
    fontSize: currentFont,
    tier,
    iconVisible: hasIcon,
    subVisible: false,
    truncated: true,
    columns: currentMetrics.columns,
    charsPerColumn: currentMetrics.charsPerColumn,
    iconSize,
    iconGap,
    subFont,
    padX,
  };
}

/**
 * 测试用途：仅评估 auto 判定为纵向布局的按钮（两列均为纵向布局），
 * 尝试文本竖排是否能比当前横向文本换行放得下且匹配更大字号。
 */
export function analyzeButtonOrientations(input: OrientationProbeCase): OrientationProbeResult {
  const common = {
    label: input.label,
    sub: input.sub ?? "",
    width: input.width,
    height: input.height,
    kind: input.kind ?? "normal",
  };
  const auto = computeButtonLayout({ ...common, orientation: "auto" });
  const currentVertical = computeButtonLayout({ ...common, orientation: "vertical" });
  const verticalText = {
    ...simulateVerticalTextLayout(input),
    subVisible: currentVertical.subVisible,
  };
  const eligible = auto.orientation === "vertical";
  const verticalTextFits = !verticalText.truncated;
  const singleColumn = verticalText.columns === 1;
  const verticalTextBetter =
    eligible &&
    singleColumn &&
    verticalTextFits &&
    !currentVertical.truncated &&
    verticalText.fontSize > currentVertical.fontSize;
  const fixesTruncation =
    eligible && singleColumn && verticalTextFits && currentVertical.truncated;
  return {
    auto,
    currentVertical,
    verticalText,
    singleColumn,
    verticalTextBetter,
    fixesTruncation,
  };
}

export const ORIENTATION_PROBE_CASES: readonly OrientationProbeCase[] = [
  { id: "probe-tap-80x160-hold5", component: "tap", label: "投放干扰弹", width: 80, height: 160 },
  { id: "probe-tap-80x160-fuel6", component: "tap", label: "推进器燃料", width: 80, height: 160 },
  { id: "probe-tap-48x72-lock2", component: "tap", label: "锁定", width: 48, height: 72 },
  { id: "probe-tap-72x108-hold5", component: "tap", label: "投放干扰弹", width: 72, height: 108 },
  { id: "probe-tap-36x72-lights", component: "tap", label: "外部灯", width: 36, height: 72 },
  { id: "probe-tap-72x120-lock4", component: "tap", label: "锁定目标", width: 72, height: 120 },
  { id: "probe-tap-28x69-lights", component: "tap", label: "外部灯", width: 28, height: 69 },
  { id: "probe-tap-28x81-lock4", component: "tap", label: "锁定目标", width: 28, height: 81 },
  {
    id: "probe-hold-80x160-hold5",
    component: "hold",
    label: "投放干扰弹",
    sub: "HOLD",
    width: 80,
    height: 160,
  },
  {
    id: "probe-timed_hold-80x160-hold5",
    component: "timed_hold",
    label: "投放干扰弹",
    sub: "DELY",
    width: 80,
    height: 160,
  },
  {
    id: "probe-confirm-80x160-hold5",
    component: "confirm",
    label: "投放干扰弹",
    sub: "CONF",
    width: 80,
    height: 160,
  },
  {
    id: "probe-switch-120x200-hold5",
    component: "switch",
    label: "投放干扰弹",
    sub: "ON",
    kind: "switch",
    width: 120,
    height: 200,
  },
];

export { tierRank };
