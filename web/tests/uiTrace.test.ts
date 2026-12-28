// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UiTrace } from "../src/ui";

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

describe("UiTrace", () => {
  it("按高度判档，标题格式化并绘制面积折线与折线", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(240, 56);
    const wrapper = mount(UiTrace, {
      props: {
        label: "速度",
        unit: "m/s",
        precision: 0,
        multiply: 1,
        min: 0,
        max: 500,
        windowS: 30,
        value: 421,
        now: 10000,
        samples: [
          { value: 100, timestamp: 5000 },
          { value: 250, timestamp: 7000 },
          { value: 421, timestamp: 10000 },
        ],
      },
    });
    await nextTick();
    const root = wrapper.find(".ui-trace");
    expect(root.attributes("data-tier")).toBe("standard");
    expect(wrapper.find(".ui-trace__label").text()).toBe("速度");
    expect(wrapper.find(".ui-trace__num").text()).toBe("421");
    expect(wrapper.find(".ui-trace__unit").text()).toBe("m/s");
    expect(wrapper.findAll("path")).toHaveLength(2);
    const line = wrapper.findAll("path")[1]!;
    expect(line.attributes("d")).toContain("M 0.000");
    expect(line.attributes("d")).toContain("L 100.000");
    expect(line.attributes("fill")).toBe("none");
    expect(line.attributes("stroke-width")).toBe("2");
  });

  it("按窗口淘汰旧点，并在无效区间断开曲线", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(240, 56);
    const wrapper = mount(UiTrace, {
      props: {
        label: "速度",
        min: 0,
        max: 100,
        windowS: 10,
        value: 50,
        now: 20000,
        samples: [
          { value: 10, timestamp: 1000 },
          { value: 20, timestamp: 12000 },
          { value: 30, timestamp: 13000 },
          { value: null, timestamp: 14000 },
          { value: 40, timestamp: 15000 },
          { value: 50, timestamp: 16000 },
        ],
      },
    });
    await nextTick();
    expect(wrapper.findAll("path")).toHaveLength(4);
    const linePaths = wrapper.findAll("path").filter((path) => path.attributes("fill") === "none");
    expect(linePaths).toHaveLength(2);
    expect(linePaths[0]!.attributes("d")).toContain("L 25.000");
    expect(linePaths[1]!.attributes("d")).toContain("L 100.000");
  });

  it("无有效数据 / STALE 时显示占位且不绘制曲线", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(240, 56);
    const wrapper = mount(UiTrace, {
      props: {
        label: "速度",
        unit: "m/s",
        value: 10,
        stale: true,
        now: 1000,
        samples: [
          { value: 10, timestamp: 900 },
          { value: 20, timestamp: 1000 },
        ],
      },
    });
    await nextTick();
    expect(wrapper.find(".ui-trace__num").text()).toBe("--");
    expect(wrapper.find(".ui-trace__unit").exists()).toBe(false);
    expect(wrapper.find("svg").exists()).toBe(false);
    expect(wrapper.find(".ui-trace").classes()).toContain("ui-trace--invalid");
  });

  it("关闭背景时数值描边改用页面背景色", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(240, 56);
    const wrapper = mount(UiTrace, {
      props: { label: "速度", value: 1, showBackground: false, outerBorder: true },
    });
    await nextTick();
    const root = wrapper.find(".ui-trace");
    expect(root.classes()).toContain("ui-trace--no-bg");
    expect(root.classes()).toContain("ui-trace--outer-border");
    expect((root.element as HTMLElement).style.getPropertyValue("--ui-trace-num-stroke")).toBe(
      "var(--sc-background, #080808)",
    );
  });
});
