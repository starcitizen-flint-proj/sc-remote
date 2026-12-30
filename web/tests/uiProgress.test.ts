// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  UiProgressBar,
  UiProgressCircle,
  UiProgressCircleSegmented,
  UiProgressFill,
  UiProgressSegmented,
  normalizeColorRange,
  normalizeSegments,
  segmentInfo,
  segmentWeight,
} from "../src/ui";

function stubRect(width: number, height: number): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    toJSON: () => ({}),
  } as DOMRect);
}

function styleOf(element: Element): CSSStyleDeclaration {
  return (element as HTMLElement).style;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("进度条数值与配色工具", () => {
  it("校验配色区间严格递增并回退静态颜色", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(
      normalizeColorRange([
        { color: "Critical", value: 0.2 },
        { color: "Positive", value: 0.8 },
      ]),
    ).toEqual([
      { color: "Critical", value: 0.2 },
      { color: "Positive", value: 0.8 },
    ]);
    expect(normalizeColorRange([])).toBeNull();
    expect(normalizeColorRange([{ color: "Bad", value: 0.5 }])).toBeNull();
    expect(
      normalizeColorRange([
        { color: "Critical", value: 0.8 },
        { color: "Positive", value: 0.2 },
      ]),
    ).toBeNull();
    expect(warn).toHaveBeenCalled();
    expect(normalizeSegments(1)).toBe(2);
    expect(normalizeSegments(100)).toBe(32);
    expect(normalizeSegments(15)).toBe(15);
  });

  it("分段余数按 20% + 80% × 余数计算", () => {
    const info = segmentInfo(0.65, 10);
    expect(info.full).toBe(6);
    expect(info.partialIndex).toBe(6);
    expect(info.weight).toBeCloseTo(60);
    expect(segmentWeight(0, info)).toBe(100);
    expect(segmentWeight(6, info)).toBeCloseTo(60);
    expect(segmentWeight(7, info)).toBe(20);
    const full = segmentInfo(1, 10);
    expect(full.full).toBe(10);
    expect(full.partialIndex).toBeNull();
  });
});

describe("UiProgressBar", () => {
  it("按高度判档、格式化数值并写入条体高度与填充比例", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiProgressBar, {
      props: {
        label: "氢燃料",
        unit: "%",
        precision: 0,
        min: 0,
        max: 100,
        value: 72,
      },
    });
    await nextTick();
    const root = wrapper.find(".ui-progress");
    expect(root.attributes("data-tier")).toBe("standard");
    const style = styleOf(root.element);
    expect(style.getPropertyValue("--ui-progress-track-h")).toBe("8px");
    expect(style.getPropertyValue("--ui-progress-fill-w")).toBe("72%");
    expect(wrapper.find(".ui-progress__num").text()).toBe("72");
    expect(wrapper.find(".ui-progress__unit").text()).toBe("%");
  });

  it("支持 show_percentage、multiply 与 color_range 取色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 40);
    const percent = mount(UiProgressBar, {
      props: {
        label: "进度",
        unit: "%",
        precision: 1,
        min: 0,
        max: 200,
        showPercentage: true,
        value: 65,
        colorRange: [
          { color: "Critical", value: 0.2 },
          { color: "Positive", value: 0.8 },
        ],
      },
    });
    await nextTick();
    expect(percent.find(".ui-progress__num").text()).toBe("32.5%");
    expect(percent.find(".ui-progress__unit").exists()).toBe(false);
    expect(styleOf(percent.find(".ui-progress").element).getPropertyValue("--ui-progress-tone")).toBe(
      "var(--sc-positive)",
    );

    const scaled = mount(UiProgressBar, {
      props: { label: "氧气", unit: "%", multiply: 100, precision: 0, value: 0.98 },
    });
    await nextTick();
    expect(scaled.find(".ui-progress__num").text()).toBe("98");
  });

  it("缺失 / 非数值 / STALE 显示 --、隐藏单位且不绘制填充", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiProgressBar, {
      props: { label: "氢燃料", unit: "%", value: null, stale: true },
    });
    await nextTick();
    expect(wrapper.find(".ui-progress__num").text()).toBe("--");
    expect(wrapper.find(".ui-progress__unit").exists()).toBe(false);
    expect(wrapper.find(".ui-progress__fill").exists()).toBe(false);
    expect(wrapper.find(".ui-progress").classes()).toContain("ui-progress--invalid");
    expect(styleOf(wrapper.find(".ui-progress").element).getPropertyValue("--ui-progress-placeholder")).toContain(
      "50%",
    );
  });
});

describe("UiProgressSegmented", () => {
  it("按段数渲染格子、整段点亮与余数混色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiProgressSegmented, {
      props: {
        label: "量子燃料",
        unit: "%",
        min: 0,
        max: 100,
        segments: 10,
        value: 65,
      },
    });
    await nextTick();
    const cells = wrapper.findAll(".ui-progress__cell");
    expect(cells).toHaveLength(10);
    expect(styleOf(cells[0]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("100%");
    expect(styleOf(cells[5]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("100%");
    expect(styleOf(cells[6]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("60%");
    expect(styleOf(cells[7]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("20%");
  });

  it("color_range_segmented 按每段中点取色，关闭时统一取色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const ranged = mount(UiProgressSegmented, {
      props: {
        label: "电量",
        min: 0,
        max: 1,
        segments: 4,
        value: 0.5,
        colorRangeSegmented: true,
        colorRange: [
          { color: "Critical", value: 0.25 },
          { color: "Positive", value: 1 },
        ],
      },
    });
    await nextTick();
    const cells = ranged.findAll(".ui-progress__cell");
    expect(cells).toHaveLength(4);
    expect(styleOf(cells[0]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("--sc-critical");
    expect(styleOf(cells[3]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("--sc-positive");

    const unified = mount(UiProgressSegmented, {
      props: {
        label: "电量",
        min: 0,
        max: 1,
        segments: 4,
        value: 0.5,
        colorRangeSegmented: false,
        colorRange: [
          { color: "Critical", value: 0.25 },
          { color: "Positive", value: 1 },
        ],
      },
    });
    await nextTick();
    const unifiedCells = unified.findAll(".ui-progress__cell");
    expect(styleOf(unifiedCells[0]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("--sc-positive");
    expect(styleOf(unifiedCells[3]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("--sc-positive");
  });

  it("无有效数据时所有格保持未点亮 20%", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiProgressSegmented, {
      props: { label: "量子燃料", segments: 10, value: Number.NaN },
    });
    await nextTick();
    const cells = wrapper.findAll(".ui-progress__cell");
    expect(cells).toHaveLength(10);
    expect(styleOf(cells[0]!.element).getPropertyValue("--ui-progress-cell-bg")).toContain("20%");
    expect(wrapper.find(".ui-progress__num").text()).toBe("--");
  });
});

describe("UiProgressFill", () => {
  it("按方向绘制填充层与前沿描边", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const horizontal = mount(UiProgressFill, {
      props: { label: "推进器燃料", unit: "%", min: 0, max: 100, value: 58 },
    });
    await nextTick();
    const hRoot = horizontal.find(".ui-progress-fill");
    expect(hRoot.attributes("data-orientation")).toBe("horizontal");
    expect(styleOf(hRoot.element).getPropertyValue("--ui-progress-fill-size")).toBe("58%");
    expect(horizontal.find(".ui-progress-fill__layer").exists()).toBe(true);

    stubRect(56, 190);
    const vertical = mount(UiProgressFill, {
      props: { label: "推进器燃料", min: 0, max: 100, value: 58 },
    });
    await nextTick();
    expect(vertical.find(".ui-progress-fill").attributes("data-orientation")).toBe("vertical");

    const forced = mount(UiProgressFill, {
      props: { label: "强制横向", orientation: "horizontal", value: 0.5 },
    });
    await nextTick();
    expect(forced.find(".ui-progress-fill").attributes("data-orientation")).toBe("horizontal");
  });

  it("无有效数据时不显示填充层", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiProgressFill, { props: { label: "推进器燃料", value: null } });
    await nextTick();
    expect(wrapper.find(".ui-progress-fill__layer").exists()).toBe(false);
    expect(wrapper.find(".ui-progress-fill__num").text()).toBe("--");
  });
});

describe("环形进度条", () => {
  it("按短边判档、按档位设置环边框粗细并绘制弧段与前沿描边", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(56, 56);
    const wrapper = mount(UiProgressCircle, {
      props: { label: "量子燃料", unit: "%", min: 0, max: 100, value: 62 },
    });
    await nextTick();
    const root = wrapper.find(".ui-progress-circle");
    expect(root.attributes("data-tier")).toBe("standard");
    expect(wrapper.find("path").exists()).toBe(true);
    expect(wrapper.find("line").exists()).toBe(true);
    expect(styleOf(root.element).getPropertyValue("--ui-circle-side")).toBe("50px");
    expect(wrapper.findAll("circle")).toHaveLength(1);

    const empty = mount(UiProgressCircle, {
      props: { label: "量子燃料", value: 0 },
    });
    await nextTick();
    expect(empty.find("path").exists()).toBe(false);
    expect(empty.find("line").exists()).toBe(true);

    const full = mount(UiProgressCircle, {
      props: { label: "量子燃料", value: 1 },
    });
    await nextTick();
    expect(full.find("path").exists()).toBe(false);
    expect(full.find("line").exists()).toBe(true);
    expect(full.findAll("circle")).toHaveLength(2);
  });

  it("支持逆向填充，前沿 Bright 指示条在两端与逆向时同步显示", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(56, 56);
    const forward = mount(UiProgressCircle, {
      props: { label: "量子燃料", value: 0.25 },
    });
    await nextTick();
    const reverse = mount(UiProgressCircle, {
      props: { label: "量子燃料", value: 0.25, reverse: true },
    });
    await nextTick();
    const forwardLine = forward.find("line");
    const reverseLine = reverse.find("line");
    expect(forwardLine.exists()).toBe(true);
    expect(reverseLine.exists()).toBe(true);
    expect(Number(forwardLine.attributes("x1"))).toBeGreaterThan(100);
    expect(Number(reverseLine.attributes("x1"))).toBeLessThan(100);
    expect(reverse.find("path").attributes("d")).not.toBe(
      forward.find("path").attributes("d"),
    );

    const segmentedForward = mount(UiProgressCircleSegmented, {
      props: { label: "护盾", segments: 10, value: 0.25 },
    });
    await nextTick();
    const segmentedReverse = mount(UiProgressCircleSegmented, {
      props: { label: "护盾", segments: 10, value: 0.25, reverse: true },
    });
    await nextTick();
    expect(segmentedForward.find("line").exists()).toBe(true);
    expect(segmentedReverse.find("line").exists()).toBe(true);
    expect(Number(segmentedForward.find("line").attributes("x1"))).toBeGreaterThan(100);
    expect(Number(segmentedReverse.find("line").attributes("x1"))).toBeLessThan(100);
    expect(segmentedReverse.findAll("path")[0]?.attributes("d")).not.toBe(
      segmentedForward.findAll("path")[0]?.attributes("d"),
    );
    const segmentedEmpty = mount(UiProgressCircleSegmented, {
      props: { label: "护盾", segments: 10, value: 0 },
    });
    await nextTick();
    expect(segmentedEmpty.find("line").exists()).toBe(true);
  });

  it("非正方形按短边居中并支持配色区间；无有效数据仅显示空轨道", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(135, 150);
    const wrapper = mount(UiProgressCircle, {
      props: {
        label: "量子燃料",
        unit: "%",
        value: 62,
        colorRange: [
          { color: "Critical", value: 0.3 },
          { color: "Positive", value: 1 },
        ],
      },
    });
    await nextTick();
    const root = wrapper.find(".ui-progress-circle");
    expect(root.attributes("data-tier")).toBe("xlarge");
    expect(styleOf(root.element).getPropertyValue("--ui-circle-side")).toBe("129px");
    expect(styleOf(root.element).getPropertyValue("--ui-circle-tone")).toBe("var(--sc-positive)");

    const invalid = mount(UiProgressCircle, {
      props: { label: "量子燃料", unit: "%", value: null, stale: true },
    });
    await nextTick();
    expect(invalid.find(".ui-progress-circle__num").text()).toBe("--");
    expect(invalid.find(".ui-progress-circle__unit").exists()).toBe(false);
    expect(invalid.find("path").exists()).toBe(false);
    expect(invalid.find("line").exists()).toBe(false);
  });

  it("分段环形按段数绘制弧段并应用余数混色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(56, 56);
    const wrapper = mount(UiProgressCircleSegmented, {
      props: {
        label: "护盾",
        unit: "%",
        min: 0,
        max: 100,
        segments: 10,
        value: 65,
      },
    });
    await nextTick();
    const paths = wrapper.findAll("path");
    expect(paths).toHaveLength(10);
    const strokes = paths.map((path) => path.attributes("stroke") ?? "");
    expect(strokes[0]).toContain("100%");
    expect(strokes[6]).toContain("60%");
    expect(strokes[7]).toContain("20%");
  });
});
