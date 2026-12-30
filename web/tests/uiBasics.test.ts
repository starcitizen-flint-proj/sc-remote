// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UiIconBlock, UiLamp, UiLine, UiText, UiValue } from "../src/ui";
import { LAMP_TIERS, resolveButtonTier, resolveDisplayTier, TEXT_TIERS, VALUE_TIERS } from "../src/ui/sizing";

vi.mock("virtual:lucide-icons", async () => {
  const { h } = await import("vue");
  const make = (label: string) => () => h("svg", { "data-fake": label });
  return { iconEntries: { circle: make("circle") } };
});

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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("显示档位补充", () => {
  it("text 四档与 icon 七档边界正确", () => {
    expect(resolveDisplayTier(43)).toBe("small");
    expect(resolveDisplayTier(44)).toBe("standard");
    expect(resolveDisplayTier(80)).toBe("xlarge");
    expect(TEXT_TIERS).toEqual({
      small: { fontSize: 14, padY: 3, padX: 8 },
      standard: { fontSize: 16, padY: 2, padX: 10 },
      large: { fontSize: 20, padY: 4, padX: 12 },
      xlarge: { fontSize: 24, padY: 6, padX: 14 },
    });
    expect(resolveButtonTier(23)).toBe("micro");
    expect(resolveButtonTier(24)).toBe("compact");
    expect(resolveButtonTier(32)).toBe("small");
    expect(resolveButtonTier(44)).toBe("standard");
    expect(resolveButtonTier(60)).toBe("large");
    expect(resolveButtonTier(80)).toBe("xlarge");
    expect(resolveButtonTier(120)).toBe("display");
  });
});

describe("UiText", () => {
  it("按高度判档并写入字号/内边距，空文本显示 <EMPTY>", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiText, { props: { text: "" } });
    await nextTick();
    const root = wrapper.find(".ui-text");
    expect(root.attributes("data-tier")).toBe("standard");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-text-fs")).toBe("16px");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-text-pad-x")).toBe("10px");
    expect(wrapper.find(".ui-text__empty").text()).toBe("<EMPTY>");

    const filled = mount(UiText, { props: { text: "第一行\n第二行" } });
    await nextTick();
    expect(filled.find(".ui-text__content").text()).toContain("第一行");
  });

  it("背景、外边框与配色开关生效", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 40);
    const wrapper = mount(UiText, {
      props: { text: "说明", color: "Base", showBackground: false, outerBorder: true },
    });
    await nextTick();
    const root = wrapper.find(".ui-text");
    expect(root.classes()).toContain("ui-text--no-bg");
    expect(root.classes()).toContain("ui-text--outer-border");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-text-color")).toBe(
      "var(--sc-base)",
    );
  });
});

describe("UiLine", () => {
  it("按高 ≥ 宽 × 1.2 判定方向并输出派生强度", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(10, 11);
    const horizontal = mount(UiLine, { props: { strength: 0.8 } });
    await nextTick();
    const hRoot = horizontal.find(".ui-line");
    expect(hRoot.attributes("data-orientation")).toBe("horizontal");
    expect((hRoot.element as HTMLElement).style.getPropertyValue("--ui-line-level")).toBe("80%");

    stubRect(10, 12);
    const vertical = mount(UiLine, { props: { color: "Critical", outerBorder: true } });
    await nextTick();
    const vRoot = vertical.find(".ui-line");
    expect(vRoot.attributes("data-orientation")).toBe("vertical");
    expect(vRoot.classes()).toContain("ui-line--outer-border");
    expect((vRoot.element as HTMLElement).style.getPropertyValue("--ui-line-color")).toBe(
      "var(--sc-critical)",
    );
  });
});

describe("UiIconBlock", () => {
  it("按高度套用七档图标边长并按配置着色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(56, 56);
    const wrapper = mount(UiIconBlock, { props: { icon: "bad-name", color: "Positive" } });
    await nextTick();
    expect(wrapper.find(".ui-icon-block").classes()).toContain("ui-icon-block--standard");
    expect(wrapper.find(".ui-icon").attributes("data-icon")).toBe("circle");
    expect(wrapper.find(".ui-icon").attributes("style")).toContain("width: 20px");
    expect(
      (wrapper.find(".ui-icon-block").element as HTMLElement).style.getPropertyValue(
        "--ui-icon-color",
      ),
    ).toBe("var(--sc-positive)");
  });
});

describe("UiLamp", () => {
  it("按高度判档并设置方块与提示颜色变量", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiLamp, { props: { text: "护盾", hint: "开", color: "Positive" } });
    await nextTick();
    const root = wrapper.find(".ui-lamp");
    expect(root.attributes("data-tier")).toBe("standard");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-lamp-fs")).toBe("18px");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-lamp-pad-right")).toBe("12px");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-lamp-color")).toBe(
      "var(--sc-positive)",
    );
    expect(wrapper.find(".ui-lamp__main").text()).toBe("护盾");
    expect(wrapper.find(".ui-lamp__hint").text()).toBe("开");
    expect(LAMP_TIERS.xlarge).toEqual({ fontSize: 26, padRight: 16 });
  });
});

describe("UiValue", () => {
  it("格式化数值、单位与 multiply，并展示警示灯", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const wrapper = mount(UiValue, {
      props: { label: "速度", unit: "m/s", precision: 1, multiply: 2, value: 3.14, lampColor: "Critical" },
    });
    await nextTick();
    const root = wrapper.find(".ui-value");
    expect(root.attributes("data-tier")).toBe("standard");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-value-num-fs")).toBe("26px");
    expect(wrapper.find(".ui-value__label").text()).toBe("速度");
    expect(wrapper.find(".ui-value__num").text()).toBe("6.3");
    expect(wrapper.find(".ui-value__unit").text()).toBe("m/s");
    expect(wrapper.find(".ui-value__lamp").exists()).toBe(true);
    expect(VALUE_TIERS.small.lampWidth).toBe(6);
  });

  it("缺失/非数值/STALE 时显示 -- 并隐藏单位与警示灯", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 40);
    const wrapper = mount(UiValue, {
      props: { label: "速度", unit: "m/s", value: null, lampColor: "Critical" },
    });
    await nextTick();
    expect(wrapper.find(".ui-value__num").text()).toBe("--");
    expect(wrapper.find(".ui-value__unit").exists()).toBe(false);
    expect(wrapper.find(".ui-value__lamp").exists()).toBe(false);
    expect(wrapper.find(".ui-value").classes()).toContain("ui-value--invalid");
  });

  function rectOf(width: number, height: number): DOMRect {
    return {
      x: 0,
      y: 0,
      width,
      height,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      toJSON: () => ({}),
    } as DOMRect;
  }

  function stubValueGeometry(contentWidth: number, contentHeight: number): void {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ): DOMRect {
      if (this.classList.contains("ui-value")) return rectOf(190, 56);
      if (this.classList.contains("ui-value__inner")) return rectOf(184, 50);
      if (
        this.classList.contains("ui-value__content") ||
        this.classList.contains("ui-value__label") ||
        this.classList.contains("ui-value__reading") ||
        this.classList.contains("ui-value__num") ||
        this.classList.contains("ui-value__unit")
      ) {
        return rectOf(contentWidth, contentHeight);
      }
      return rectOf(0, 0);
    });
  }

  it("按实际可用空间选择横排并保持最大可用字号档", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubValueGeometry(141, 26);
    const wrapper = mount(UiValue, {
      props: { label: "速度", unit: "m/s", precision: 1, value: 142.8 },
    });
    for (let index = 0; index < 20; index += 1) await nextTick();
    const root = wrapper.find(".ui-value");
    expect(root.attributes("data-tier")).toBe("standard");
    expect(root.attributes("data-layout")).toBe("row");
    expect(root.classes()).not.toContain("ui-value--overflow");
  });

  it("横向放不下时进入纵向可容纳的溢出兜底并标记溢出", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubValueGeometry(200, 28);
    const wrapper = mount(UiValue, {
      props: { label: "速度", unit: "m/s", precision: 1, value: 142.8 },
    });
    for (let index = 0; index < 20; index += 1) await nextTick();
    const root = wrapper.find(".ui-value");
    expect(root.attributes("data-tier")).toBe("small");
    expect(root.attributes("data-layout")).toBe("row");
    expect(root.classes()).toContain("ui-value--overflow");
  });
});
