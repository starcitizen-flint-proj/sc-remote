// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UiNotice, UiPlaceholder } from "../src/ui";

vi.mock("virtual:lucide-icons", async () => {
  const { h } = await import("vue");
  const make = (label: string) => () => h("svg", { "data-fake": label });
  return {
    iconEntries: {
      circle: make("circle"),
      x: make("x"),
      ban: make("ban"),
      "triangle-exclamation-point": make("triangle-exclamation-point"),
      "question-mark": make("question-mark"),
    },
  };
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("UiNotice", () => {
  it("四类场景文案、图标与主题色映射正确", async () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const rate = mount(UiNotice, { props: { scene: "rate_limit" } });
    await nextTick();
    expect(rate.text()).toContain("操作过于频繁，请稍后再试");
    expect(rate.attributes("data-scene")).toBe("rate_limit");
    expect(rate.find(".ui-icon").attributes("data-icon")).toBe("triangle-exclamation-point");
    expect((rate.element as HTMLElement).style.getPropertyValue("--ui-notice-theme")).toBe(
      "var(--sc-moderate)",
    );

    const unknown = mount(UiNotice, { props: { scene: "result_unknown" } });
    await nextTick();
    expect(unknown.text()).toContain("操作结果未知，请确认后再试");
    expect((unknown.element as HTMLElement).style.getPropertyValue("--ui-notice-theme")).toBe(
      "var(--sc-critical)",
    );

    const failed = mount(UiNotice, { props: { scene: "send_failed" } });
    await nextTick();
    expect(failed.text()).toContain("操作发送失败，请重试");

    const unavailable = mount(UiNotice, { props: { scene: "unavailable", reason: "permission" } });
    await nextTick();
    expect(unavailable.text()).toContain("需要控制权限");
    expect(unavailable.find(".ui-icon").attributes("data-icon")).toBe("ban");

    const override = mount(UiNotice, { props: { scene: "unavailable", text: "自定义原因" } });
    await nextTick();
    expect(override.text()).toContain("自定义原因");
  });

  it("5s 自动关闭并先淡出再发出 close，点击关闭图标可提前关闭", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const wrapper = mount(UiNotice, { props: { scene: "rate_limit" } });
    await nextTick();
    expect(wrapper.classes()).toContain("ui-notice--visible");
    vi.advanceTimersByTime(4999);
    expect(wrapper.emitted("close")).toBeUndefined();
    vi.advanceTimersByTime(1);
    await nextTick();
    expect(wrapper.classes()).toContain("ui-notice--closing");
    expect(wrapper.classes()).not.toContain("ui-notice--visible");
    expect(wrapper.emitted("close")).toBeUndefined();
    vi.advanceTimersByTime(120);
    expect(wrapper.emitted("close")).toHaveLength(1);

    const manual = mount(UiNotice, { props: { scene: "send_failed" } });
    await nextTick();
    await manual.find(".ui-notice__close").trigger("click");
    vi.advanceTimersByTime(120);
    expect(manual.emitted("close")).toHaveLength(1);
  });
});

describe("UiPlaceholder", () => {
  it("未注册组件与非法配置分别显示对应文案与强制外边框", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(190, 56);
    const unknown = mount(UiPlaceholder, {
      props: { kind: "unknown", identifier: "turret_heatmap" },
    });
    await nextTick();
    expect(unknown.text()).toBe("未知组件：turret_heatmap");
    expect(unknown.attributes("data-kind")).toBe("unknown");
    expect((unknown.element as HTMLElement).style.getPropertyValue("--ui-placeholder-border")).toContain(
      "25%",
    );

    const invalid = mount(UiPlaceholder, { props: { kind: "invalid", identifier: "color" } });
    await nextTick();
    expect(invalid.text()).toBe("配置无效：color");
  });
});
