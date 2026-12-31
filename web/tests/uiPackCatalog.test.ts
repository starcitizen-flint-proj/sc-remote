import { describe, expect, it } from "vitest";

import development from "../../catalog/ui-packs/v1/development.json";
import intro from "../../catalog/ui-packs/v1/intro.json";
import recommendations from "../../catalog/ui-packs/v1/recommendations.json";
import usage from "../../catalog/ui-packs/v1/usage.json";
import { MIN_INPUT_HEIGHT_PX } from "../src/presets/schema";
import {
  BUTTON_TIERS,
  BUTTON_TIER_MAIN_FONT,
  CIRCLE_STROKE,
  LAMP_TIERS,
  PROGRESS_BAR_HEIGHT,
  PROGRESS_SEGMENTED_HEIGHT,
  TEXT_TIERS,
  TITLE_TIERS,
  VALUE_TIERS,
  resolveButtonTier,
  resolveDisplayTier,
  resolveTitleTier,
  resolveVerticalButtonTier,
  verticalButtonPadX,
  type ButtonTier,
  type DisplayTier,
  type ExtendedTier,
} from "../src/ui/sizing";

interface ThresholdItem {
  tier?: string;
  min_height_px?: number;
  max_height_px_exclusive?: number | null;
  min_width_px?: number;
  max_width_px_exclusive?: number | null;
}

function expectThresholds(
  items: Record<string, ThresholdItem>,
  resolve: (size: number) => string,
  minKey: "min_height_px" | "min_width_px",
  maxKey: "max_height_px_exclusive" | "max_width_px_exclusive",
): void {
  for (const [tier, item] of Object.entries(items)) {
    if (item.tier !== undefined) {
      expect(item.tier, `${tier} 缺少 tier`).toBe(tier);
    }
    const min = item[minKey];
    expect(min, `${tier} 缺少 ${minKey}`).toBeTypeOf("number");
    expect(resolve(min ?? 0), `${tier} 下界判档不一致`).toBe(tier);
    const max = item[maxKey];
    if (max !== null && max !== undefined) {
      expect(resolve(max), `${tier} 上界判档不一致`).not.toBe(tier);
    }
  }
}

describe("外观包语义目录", () => {
  it("四个文件结构完整且带版本与摘要", () => {
    const files = [intro, usage, development, recommendations];
    for (const file of files) {
      expect(file.version).toBe(1);
      expect(file.api_version).toBe(1);
      expect(file.title.trim()).not.toBe("");
      expect(file.summary.trim()).not.toBe("");
    }
    expect(intro.topics.length).toBeGreaterThan(0);
    expect(usage.sections.length).toBeGreaterThan(0);
    expect(development.sections.length).toBeGreaterThan(0);
    for (const topic of intro.topics) {
      expect(topic.title.trim()).not.toBe("");
      expect(topic.summary.trim()).not.toBe("");
      expect(topic.rules.length).toBeGreaterThan(0);
    }
    for (const section of [...usage.sections, ...development.sections]) {
      expect(section.title.trim()).not.toBe("");
      expect(section.summary.trim()).not.toBe("");
    }
    const commands = development.sections.find((section) => section.id === "sdk")?.commands;
    expect(commands?.length).toBeGreaterThan(0);
  });

  it("字号排版推荐明确标注为推荐而非硬性要求", () => {
    expect(recommendations.recommendation_only).toBe(true);
    expect(recommendations.disclaimer).toContain("推荐");
    expect(recommendations.disclaimer).toContain("不是硬性要求");
    expect(JSON.stringify(recommendations)).not.toContain("必须");
  });

  it("显示组件与标题档位阈值与默认包一致", () => {
    const displayItems = Object.fromEntries(
      recommendations.display_tiers.items.map((item) => [item.tier, item]),
    );
    expectThresholds(
      displayItems,
      resolveDisplayTier,
      "min_height_px",
      "max_height_px_exclusive",
    );

    const titleItems = recommendations.title_tiers.items;
    expectThresholds(titleItems, resolveTitleTier, "min_height_px", "max_height_px_exclusive");
    for (const [tier, tokens] of Object.entries(titleItems)) {
      expect(tokens.font_size_px).toBe(TITLE_TIERS[tier as ExtendedTier].fontSize);
      expect(tokens.padding_x_px).toBe(TITLE_TIERS[tier as ExtendedTier].paddingX);
      expect(tokens.line_gap_px).toBe(TITLE_TIERS[tier as ExtendedTier].lineGap);
    }
  });

  it("value / lamp / text 字号与内边距推荐与默认包一致", () => {
    for (const [tier, tokens] of Object.entries(recommendations.value_tiers.tiers)) {
      const actual = VALUE_TIERS[tier as DisplayTier];
      expect(tokens.main_font_px).toBe(actual.mainFont);
      expect(tokens.value_font_px).toBe(actual.valueFont);
      expect(tokens.label_font_px).toBe(actual.labelFont);
      expect(tokens.unit_font_px).toBe(actual.unitFont);
      expect(tokens.pad_y_px).toBe(actual.padY);
      expect(tokens.pad_x_px).toBe(actual.padX);
      expect(tokens.lamp_width_px).toBe(actual.lampWidth);
    }
    for (const [tier, tokens] of Object.entries(recommendations.lamp_tiers.tiers)) {
      const actual = LAMP_TIERS[tier as DisplayTier];
      expect(tokens.font_size_px).toBe(actual.fontSize);
      expect(tokens.pad_right_px).toBe(actual.padRight);
    }
    for (const [tier, tokens] of Object.entries(recommendations.text_tiers.tiers)) {
      const actual = TEXT_TIERS[tier as DisplayTier];
      expect(tokens.font_size_px).toBe(actual.fontSize);
      expect(tokens.pad_y_px).toBe(actual.padY);
      expect(tokens.pad_x_px).toBe(actual.padX);
    }
  });

  it("输入组件七档与纵向档位推荐与默认包一致", () => {
    const buttonItems = recommendations.button_tiers.items;
    expectThresholds(buttonItems, resolveButtonTier, "min_height_px", "max_height_px_exclusive");
    for (const [tier, tokens] of Object.entries(buttonItems)) {
      const actual = BUTTON_TIERS[tier as ButtonTier];
      expect(tokens.main_font_px).toBe(actual.mainFont);
      expect(tokens.main_font_px).toBe(BUTTON_TIER_MAIN_FONT[tier as ButtonTier]);
      expect(tokens.sub_font_px).toBe(actual.subFont);
      expect(tokens.bottom_border_px).toBe(actual.bottomBorder);
      expect(tokens.pad_x_px).toBe(actual.padX);
    }

    const verticalItems = recommendations.button_vertical_tiers.items;
    expectThresholds(
      verticalItems,
      resolveVerticalButtonTier,
      "min_width_px",
      "max_width_px_exclusive",
    );
    for (const [tier, tokens] of Object.entries(verticalItems)) {
      expect(tokens.pad_x_px).toBe(verticalButtonPadX(tier as ButtonTier));
    }
    expect(recommendations.button_layout_guidelines.min_input_height_px).toBe(
      MIN_INPUT_HEIGHT_PX,
    );
  });

  it("进度条高度与环形描边推荐与默认包一致", () => {
    for (const [tier, value] of Object.entries(
      recommendations.progress_guidelines.progress_bar_height_px,
    )) {
      expect(value).toBe(PROGRESS_BAR_HEIGHT[tier as DisplayTier]);
    }
    for (const [tier, value] of Object.entries(
      recommendations.progress_guidelines.progress_segmented_height_px,
    )) {
      expect(value).toBe(PROGRESS_SEGMENTED_HEIGHT[tier as DisplayTier]);
    }
    for (const [tier, value] of Object.entries(
      recommendations.progress_guidelines.circle_stroke_px,
    )) {
      expect(value).toBe(CIRCLE_STROKE[tier as DisplayTier]);
    }
  });
});
