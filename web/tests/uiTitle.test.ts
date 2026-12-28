// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UiTitle } from "../src/ui";
import { resolveTitleTier, TITLE_TIERS } from "../src/ui/sizing";

function stubHeight(height: number): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 190,
    height,
    top: 0,
    left: 0,
    right: 190,
    bottom: height,
    toJSON: () => ({}),
  } as DOMRect);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function styleOf(element: Element): CSSStyleDeclaration {
  return (element as HTMLElement).style;
}

describe("title 档位与视觉规则", () => {
  it("按实际高度划分五档并保持区间边界", () => {
    expect(resolveTitleTier(0)).toBe("small");
    expect(resolveTitleTier(43)).toBe("small");
    expect(resolveTitleTier(44)).toBe("standard");
    expect(resolveTitleTier(59)).toBe("standard");
    expect(resolveTitleTier(60)).toBe("large");
    expect(resolveTitleTier(79)).toBe("large");
    expect(resolveTitleTier(80)).toBe("xlarge");
    expect(resolveTitleTier(119)).toBe("xlarge");
    expect(resolveTitleTier(120)).toBe("display");
    expect(TITLE_TIERS.display).toEqual({ fontSize: 32, paddingX: 16, lineGap: 16 });
  });

  it("按高度写入档位、字号、内边距与分界线间距变量", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubHeight(56);
    const wrapper = mount(UiTitle, {
      props: { text: "动力系统" },
      attrs: { style: "width: 190px; height: 56px" },
    });
    await nextTick();
    const root = wrapper.find(".ui-title");
    expect(root.attributes("data-tier")).toBe("standard");
    expect(root.attributes("data-align")).toBe("left");
    expect(styleOf(root.element).getPropertyValue("--ui-title-fs")).toBe("20px");
    expect(styleOf(root.element).getPropertyValue("--ui-title-pad")).toBe("10px");
    expect(styleOf(root.element).getPropertyValue("--ui-title-gap")).toBe("10px");
    expect(styleOf(root.element).getPropertyValue("--ui-title-color")).toBe("var(--sc-bright)");
    expect(wrapper.findAll(".ui-title__line")).toHaveLength(1);
    expect(wrapper.text()).toBe("动力系统");
  });

  it("左 / 中 / 右对齐分别使用 1 / 2 / 1 条分界线，且配色与背景开关生效", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubHeight(40);
    const left = mount(UiTitle, { props: { text: "武器", align: "left" } });
    expect(left.findAll(".ui-title__line")).toHaveLength(1);

    const center = mount(UiTitle, { props: { text: "武器", align: "center", color: "Base" } });
    expect(center.findAll(".ui-title__line")).toHaveLength(2);
    expect(styleOf(center.find(".ui-title").element).getPropertyValue("--ui-title-color")).toBe(
      "var(--sc-base)",
    );

    const right = mount(UiTitle, {
      props: { text: "护盾", align: "right", showBackground: false, outerBorder: true },
    });
    expect(right.findAll(".ui-title__line")).toHaveLength(1);
    const root = right.find(".ui-title");
    expect(root.classes()).toContain("ui-title--right");
    expect(root.classes()).toContain("ui-title--no-bg");
    expect(root.classes()).toContain("ui-title--outer-border");
  });
});
