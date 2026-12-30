// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  UiConfirm,
  UiHold,
  UiSwitch,
  UiTap,
  UiTimedHold,
  computeButtonLayout,
  unavailableMessage,
} from "../src/ui";

vi.mock("virtual:lucide-icons", async () => {
  const { h } = await import("vue");
  const make =
    (label: string) =>
    (props: { size?: number }) =>
      h("svg", { "data-fake": label, width: props.size, height: props.size });
  return {
    iconEntries: {
      circle: make("circle"),
      shield: make("shield"),
      "refresh-cw": make("refresh-cw"),
      "refresh-ccw": make("refresh-ccw"),
      pointer: make("pointer"),
      check: make("check"),
      x: make("x"),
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

function styleOf(element: Element): CSSStyleDeclaration {
  return (element as HTMLElement).style;
}

function trustedPointerUp(): void {
  const event = new Event("pointerup");
  Object.defineProperty(event, "isTrusted", { value: true });
  window.dispatchEvent(event);
}

function advanceBoth(ms: number, advanceNow: (delta: number) => void): void {
  let remaining = ms;
  while (remaining > 0) {
    const step = Math.min(16, remaining);
    advanceNow(step);
    vi.advanceTimersByTime(step);
    remaining -= step;
  }
}


const rafQueue: Array<{ id: number; cb: FrameRequestCallback; cancelled: boolean }> = [];
let rafId = 0;

function installRaf(): void {
  rafQueue.length = 0;
  rafId = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    rafId += 1;
    rafQueue.push({ id: rafId, cb, cancelled: false });
    return rafId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    const item = rafQueue.find((entry) => entry.id === id);
    if (item) item.cancelled = true;
  });
}

function flushRaf(now: number): void {
  const pending = rafQueue.splice(0);
  for (const item of pending) {
    if (!item.cancelled) item.cb(now);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rafQueue.length = 0;
});

describe("按钮布局与档位", () => {
  it("横向按高度、纵向按宽度判档并计算粗边与内边距", () => {
    const horizontal = computeButtonLayout({
      label: "锁定目标",
      sub: "HOLD",
      width: 220,
      height: 56,
      orientation: "auto",
    });
    expect(horizontal.orientation).toBe("horizontal");
    expect(horizontal.tier).toBe("standard");
    expect(horizontal.fontSize).toBe(20);
    expect(horizontal.subFont).toBe(14);
    expect(horizontal.bottomBorder).toBe(4);
    expect(horizontal.padX).toBe(12);
    expect(horizontal.iconSize).toBe(20);
    expect(horizontal.iconGap).toBe(10);
    expect(horizontal.corner).toBe(12);

    const vertical = computeButtonLayout({
      label: "护盾",
      sub: "ON",
      width: 60,
      height: 100,
      orientation: "auto",
      kind: "switch",
    });
    expect(vertical.orientation).toBe("vertical");
    expect(vertical.tier).toBe("small");
    expect(vertical.padX).toBe(4);
    expect(vertical.bottomBorder).toBe(3);
    expect(vertical.corner).toBe(8);
  });

  it("横向溢出按换行 → 降字号 → 隐藏副文本 → 截断处理，纵向再隐藏图标", () => {
    const longText = "投放干扰弹并保持按住以确认锁定目标同时维持护盾与能量分配稳定";
    const horizontal = computeButtonLayout({
      label: longText,
      sub: "HOLD",
      width: 90,
      height: 32,
      orientation: "horizontal",
    });
    expect(horizontal.truncated).toBe(true);
    expect(horizontal.subVisible).toBe(false);
    expect(horizontal.fontSize).toBe(14);
    expect(horizontal.clampLines).toBeGreaterThanOrEqual(1);

    const vertical = computeButtonLayout({
      label: longText,
      sub: "CONF",
      width: 48,
      height: 60,
      orientation: "vertical",
    });
    expect(vertical.truncated).toBe(true);
    expect(vertical.iconVisible).toBe(false);
    expect(vertical.subVisible).toBe(false);

    const micro = computeButtonLayout({
      label: "微",
      sub: "",
      width: 40,
      height: 20,
      orientation: "horizontal",
    });
    expect(micro.tier).toBe("micro");
    expect(micro.corner).toBe(8);
  });

  it("不可用原因固定文案", () => {
    expect(unavailableMessage("permission")).toBe("需要控制权限");
    expect(unavailableMessage("connection")).toBe("遥测连接未建立");
    expect(unavailableMessage(undefined)).toBe("当前状态不可操作");
  });
});

describe("UiTap", () => {
  it("可点击触发动作，展示档位、配色与副文本槽位", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiTap, { props: { label: "锁定目标", icon: "circle" } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.attributes("data-tier")).toBe("standard");
    expect(root.attributes("data-orientation")).toBe("horizontal");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-main-fs")).toBe("20px");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-theme")).toBe("var(--sc-base)");
    expect(wrapper.find(".ui-btn__sub").exists()).toBe(false);

    await root.trigger("click");
    expect(wrapper.emitted("trigger")).toHaveLength(1);
  });

  it("禁用时点击只提示不可用原因，不触发动作", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiTap, {
      props: { label: "锁定目标", disabled: true, disabledReason: "permission" },
    });
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).toContain("ui-btn--disabled");
    await wrapper.find(".ui-btn").trigger("click");
    expect(wrapper.emitted("trigger")).toBeUndefined();
    expect(wrapper.emitted("unavailable")).toEqual([["permission"]]);
  });

  it("发送中与结果图标反馈按 200ms 生效", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiTap, { props: { label: "锁定目标", sending: true } });
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).toContain("ui-btn--sending");
    expect(styleOf(wrapper.find(".ui-btn").element).getPropertyValue("--ui-btn-icon-sending")).toContain(
      "50%",
    );
    await wrapper.setProps({ sending: false, result: "success" });
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).toContain("ui-btn--result");
    expect(wrapper.find(".ui-btn__icon-result").exists()).toBe(true);
    vi.advanceTimersByTime(200);
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).not.toContain("ui-btn--result");
    expect(wrapper.find(".ui-btn__icon-result").exists()).toBe(false);
    expect(wrapper.emitted("trigger")).toBeUndefined();
  });

  it("纵向布局按宽度判档并在无副文本时保留槽位", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(60, 120);
    const wrapper = mount(UiTap, { props: { label: "护盾" } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.attributes("data-orientation")).toBe("vertical");
    expect(root.attributes("data-tier")).toBe("small");
    expect(wrapper.find(".ui-btn__sub").classes()).toContain("ui-btn__sub--hidden");
  });
});

describe("UiHold", () => {
  it("按住后松开发送实际时长并受 10000ms 上限约束", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiHold, { props: { label: "投放干扰弹" } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    await root.trigger("pointerdown", { button: 0 });
    expect(root.classes()).toContain("ui-btn--holding");
    now = 1350;
    trustedPointerUp();
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--holding");
    expect(wrapper.emitted("trigger")).toEqual([[{ holdMs: 350 }]]);

    await root.trigger("pointerdown", { button: 0 });
    now = 20000;
    trustedPointerUp();
    expect(wrapper.emitted("trigger")).toEqual([[{ holdMs: 350 }], [{ holdMs: 10000 }]]);
  });

  it("指针移出或取消仅恢复，不发送动作", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiHold, { props: { label: "投放干扰弹" } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    await root.trigger("pointerdown", { button: 0 });
    now = 1500;
    await root.trigger("pointerleave");
    trustedPointerUp();
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--holding");
    expect(wrapper.emitted("trigger")).toBeUndefined();
  });

  it("展示 HOLD 副文本与切角类型标记，禁用点击提示原因", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiHold, {
      props: { label: "投放干扰弹", disabled: true, unavailableReason: "connection" },
    });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.classes()).toContain("ui-btn--type-hold");
    expect(wrapper.find(".ui-btn__sub").text()).toBe("HOLD");
    await root.trigger("pointerdown", { button: 0 });
    expect(root.classes()).not.toContain("ui-btn--holding");
    await root.trigger("click");
    expect(wrapper.emitted("unavailable")).toEqual([["connection"]]);
  });
});

describe("UiTimedHold", () => {
  it("按下立即发送固定 holdMs，覆盖层推进到结束并淡回", async () => {
    vi.useFakeTimers();
    installRaf();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiTimedHold, { props: { label: "引擎预热", holdMs: 2000 } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.classes()).toContain("ui-btn--type-timed_hold");
    expect(wrapper.find(".ui-btn__sub").text()).toBe("DELY");

    await root.trigger("pointerdown");
    expect(wrapper.emitted("trigger")).toEqual([[{ holdMs: 2000 }]]);
    expect(root.classes()).toContain("ui-btn--running");
    expect(root.attributes("data-state")).toBe("running");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-stop")).toBe("0%");

    advanceBoth(1000, (delta) => {
      now += delta;
    });
    await nextTick();
    expect(
      Number.parseFloat(styleOf(root.element).getPropertyValue("--ui-btn-stop")),
    ).toBeCloseTo(50, 0);
    expect(root.classes()).toContain("ui-btn--running");

    now = 3000;
    vi.advanceTimersByTime(16);
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--running");
    expect(root.classes()).toContain("ui-btn--fade-back");
    expect(root.attributes("data-state")).toBe("fading");

    vi.advanceTimersByTime(160);
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--fade-back");
    expect(root.attributes("data-state")).toBe("idle");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-stop")).toBe("0%");
  });

  it("冷却期间忽略重复触发，禁用时点击只提示原因且不套用禁用外观", async () => {
    installRaf();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiTimedHold, { props: { label: "引擎预热", holdMs: 1000 } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    await root.trigger("pointerdown");
    await root.trigger("pointerdown");
    expect(wrapper.emitted("trigger")).toHaveLength(1);

    await wrapper.setProps({ disabled: true });
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--disabled");
    const idle = mount(UiTimedHold, {
      props: { label: "引擎预热", disabled: true, disabledReason: "state" },
    });
    await nextTick();
    expect(idle.find(".ui-btn").classes()).toContain("ui-btn--disabled");
    await idle.find(".ui-btn").trigger("click");
    expect(idle.emitted("unavailable")).toEqual([["state"]]);
    expect(idle.emitted("trigger")).toBeUndefined();
  });
});

describe("UiConfirm", () => {
  it("首次点击进入确认窗口不发送，窗口内再次点击才发送并瞬间恢复", async () => {
    vi.useFakeTimers();
    installRaf();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiConfirm, {
      props: { label: "紧急脱离", confirmWindowMs: 3000 },
    });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.classes()).toContain("ui-btn--type-confirm");
    expect(wrapper.find(".ui-btn__sub").text()).toBe("CONF");

    await root.trigger("click");
    expect(wrapper.emitted("trigger")).toBeUndefined();
    expect(root.classes()).toContain("ui-btn--armed");
    expect(root.attributes("data-state")).toBe("armed");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-stop")).toBe("100%");

    advanceBoth(1500, (delta) => {
      now += delta;
    });
    await nextTick();
    expect(
      Number.parseFloat(styleOf(root.element).getPropertyValue("--ui-btn-stop")),
    ).toBeCloseTo(50, 0);

    await root.trigger("click");
    expect(wrapper.emitted("trigger")).toHaveLength(1);
    expect(root.classes()).not.toContain("ui-btn--armed");
    expect(root.classes()).toContain("ui-btn--fade-back");
    expect(root.attributes("data-state")).toBe("locking");

    vi.advanceTimersByTime(160);
    await nextTick();
    expect(root.attributes("data-state")).toBe("idle");
  });

  it("确认窗口超时只取消不发送，淡出期间忽略点击", async () => {
    vi.useFakeTimers();
    installRaf();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const wrapper = mount(UiConfirm, { props: { label: "紧急脱离", confirmWindowMs: 1000 } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    await root.trigger("click");
    now = 1000;
    vi.advanceTimersByTime(16);
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--armed");
    expect(root.classes()).toContain("ui-btn--end-fade");
    expect(root.attributes("data-state")).toBe("locking");
    await root.trigger("click");
    expect(wrapper.emitted("trigger")).toBeUndefined();
    vi.advanceTimersByTime(160);
    await nextTick();
    expect(root.attributes("data-state")).toBe("idle");
  });

  it("权限降权取消已打开确认窗口且不发送动作", async () => {
    vi.useFakeTimers();
    installRaf();
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiConfirm, { props: { label: "紧急脱离", confirmWindowMs: 1000 } });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    await root.trigger("click");
    expect(root.classes()).toContain("ui-btn--armed");
    await wrapper.setProps({ disabled: true });
    await nextTick();
    expect(root.classes()).not.toContain("ui-btn--armed");
    expect(wrapper.emitted("trigger")).toBeUndefined();
    vi.advanceTimersByTime(160);
    await nextTick();
    await root.trigger("click");
    expect(wrapper.emitted("unavailable")).toEqual([["state"]]);
  });
});

describe("UiSwitch", () => {
  it("按状态映射颜色、图标与副文本，固定主题色只改变按钮面与文本", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiSwitch, { props: { label: "外部灯", state: "off" } });
    await nextTick();
    let root = wrapper.find(".ui-btn");
    expect(root.classes()).toContain("ui-btn--switch");
    expect(root.attributes("data-state")).toBe("off");
    expect(wrapper.find(".ui-btn__sub").text()).toBe("OFF");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-theme")).toBe("var(--sc-critical)");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-state")).toBe("var(--sc-critical)");

    await wrapper.setProps({ state: "on" });
    await nextTick();
    expect(wrapper.find(".ui-btn__sub").text()).toBe("ON");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-theme")).toBe("var(--sc-positive)");

    await wrapper.setProps({ state: "opening", color: "Base" });
    await nextTick();
    root = wrapper.find(".ui-btn");
    expect(wrapper.find(".ui-btn__sub").text()).toBe("BUSY");
    expect(root.classes()).toContain("ui-btn--spin-cw");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-theme")).toBe("var(--sc-base)");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-icon-color")).toBe("var(--sc-moderate)");
    expect(styleOf(root.element).getPropertyValue("--ui-btn-state")).toBe("var(--sc-moderate)");

    await wrapper.setProps({ state: "closing" });
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).toContain("ui-btn--spin-ccw");
  });

  it("关闭时发送 on、开启时发送 off；过渡态与禁用态不发动作", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    stubRect(220, 56);
    const wrapper = mount(UiSwitch, { props: { label: "外部灯", state: "off" } });
    await nextTick();
    await wrapper.find(".ui-btn").trigger("click");
    await wrapper.setProps({ state: "on" });
    await wrapper.find(".ui-btn").trigger("click");
    expect(wrapper.emitted("trigger")).toEqual([[{ direction: "on" }], [{ direction: "off" }]]);

    await wrapper.setProps({ state: "opening" });
    await nextTick();
    const root = wrapper.find(".ui-btn");
    expect(root.classes()).not.toContain("ui-btn--disabled");
    await root.trigger("click");
    expect(wrapper.emitted("trigger")).toHaveLength(2);
    expect(wrapper.emitted("unavailable")).toBeUndefined();

    await wrapper.setProps({ state: "off", enabled: false });
    await nextTick();
    expect(wrapper.find(".ui-btn").classes()).toContain("ui-btn--disabled");
    await wrapper.find(".ui-btn").trigger("click");
    expect(wrapper.emitted("trigger")).toHaveLength(2);
    expect(wrapper.emitted("unavailable")).toEqual([["state"]]);

    await wrapper.setProps({ enabled: true, disabled: true, disabledReason: "permission" });
    await nextTick();
    await wrapper.find(".ui-btn").trigger("click");
    expect(wrapper.emitted("unavailable")).toEqual([["state"], ["permission"]]);
  });
});
