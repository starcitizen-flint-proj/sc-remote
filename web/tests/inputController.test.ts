// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UnavailableReason } from "../src/packs/api/types";
import {
  InputController,
  normalizeConfirmWindowMs,
  normalizeHoldMs,
  type InputContext,
  type InputKind,
  type SendDecision,
  type SendRequest,
} from "../src/packs/core/inputController";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Harness {
  controller: InputController;
  requests: SendRequest[];
  unavailable: UnavailableReason[];
  clock: { now: number };
  advance(ms: number): void;
  setDecision(decision: SendDecision): void;
  update(patch: Partial<InputContext>): void;
}

function createHarness(kind: InputKind, overrides: Partial<InputContext> = {}): Harness {
  const requests: SendRequest[] = [];
  const unavailable: UnavailableReason[] = [];
  const clock = { now: 1000 };
  let decision: SendDecision = { ok: true };
  let context: InputContext = {
    kind,
    editing: false,
    disabledReason: null,
    actionName: "v_test",
    switchOnAction: "v_on",
    switchOffAction: "v_off",
    switchState: "off",
    holdMs: 1000,
    confirmWindowMs: 300,
    fixedHoldMs: undefined,
    ...overrides,
  };
  const controller = new InputController(
    {
      now: () => clock.now,
      onSend: (request) => {
        requests.push(request);
        return decision;
      },
      onUnavailable: (reason) => unavailable.push(reason),
    },
    context,
  );
  return {
    controller,
    requests,
    unavailable,
    clock,
    advance(ms: number) {
      let remaining = ms;
      while (remaining > 0) {
        const step = Math.min(16, remaining);
        clock.now += step;
        vi.advanceTimersByTime(step);
        remaining -= step;
      }
    },
    setDecision(next) {
      decision = next;
    },
    update(patch) {
      context = { ...context, ...patch };
      controller.updateContext(context);
    },
  };
}

describe("P2 InputController · tap", () => {
  it("单击只发一次，发送中重复点击忽略，结果反馈 200ms 后清理", () => {
    vi.useFakeTimers();
    const h = createHarness("tap");
    h.controller.click();
    expect(h.requests).toEqual([{ kind: "tap", actionName: "v_test" }]);
    expect(h.controller.snapshot().sending).toBe(true);
    h.controller.click();
    expect(h.requests).toHaveLength(1);

    h.controller.finishRequest("ok");
    expect(h.controller.snapshot().sending).toBe(false);
    expect(h.controller.snapshot().result).toBe("success");
    vi.advanceTimersByTime(199);
    expect(h.controller.snapshot().result).toBe("success");
    vi.advanceTimersByTime(1);
    expect(h.controller.snapshot().result).toBeNull();

    h.advance(50);
    h.clock.now = 1200;
    h.controller.click();
    expect(h.requests).toHaveLength(2);
  });

  it("holdable 规格带 50ms 固定时长；禁用/编辑不发且点击禁用提示原因", () => {
    const h = createHarness("tap", { fixedHoldMs: 50 });
    h.controller.click();
    expect(h.requests).toEqual([{ kind: "tap", actionName: "v_test", holdMs: 50 }]);

    const disabled = createHarness("tap", { disabledReason: "permission" });
    disabled.controller.click();
    expect(disabled.requests).toEqual([]);
    expect(disabled.unavailable).toEqual(["permission"]);

    const editing = createHarness("tap", { editing: true });
    editing.controller.click();
    expect(editing.requests).toEqual([]);
    expect(editing.unavailable).toEqual([]);
  });

  it("发送失败显示 error 结果，被守卫拦截时不发送", () => {
    const failed = createHarness("tap");
    failed.setDecision({ ok: false, failed: true });
    failed.controller.click();
    expect(failed.requests).toHaveLength(1);
    expect(failed.controller.snapshot().sending).toBe(false);
    expect(failed.controller.snapshot().result).toBe("error");

    const blocked = createHarness("tap");
    blocked.setDecision({ ok: false });
    blocked.controller.click();
    expect(blocked.controller.snapshot().sending).toBe(false);
    expect(blocked.controller.snapshot().result).toBeNull();
  });
});

describe("P2 InputController · hold", () => {
  it("按下计时、同一指针松开取整并夹取 1..10000ms，第二根手指不能结束第一根", () => {
    vi.useFakeTimers();
    const h = createHarness("hold");
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    h.controller.pointerDown(1, 0);
    expect(h.controller.snapshot().holding).toBe(true);
    expect(addSpy).toHaveBeenCalledWith("pointerup", expect.any(Function));
    h.controller.pointerDown(2, 0);
    h.advance(100);
    h.controller.pointerUp(2);
    expect(h.controller.snapshot().holding).toBe(true);
    expect(h.requests).toEqual([]);

    h.advance(250);
    h.controller.pointerUp(1);
    expect(h.controller.snapshot().holding).toBe(false);
    expect(h.requests).toEqual([{ kind: "hold", actionName: "v_test", holdMs: 350 }]);
    expect(removeSpy).toHaveBeenCalledTimes(2);

    h.controller.finishRequest("ok");
    h.advance(10);
    h.controller.pointerDown(3, 0);
    h.clock.now -= 20;
    h.controller.pointerUp(3);
    expect(h.requests[1]?.holdMs).toBe(1);

    h.controller.finishRequest("ok");
    h.controller.pointerDown(4, 0);
    h.advance(20_000);
    h.controller.pointerUp(4);
    expect(h.requests[2]?.holdMs).toBe(10000);
  });

  it("移出/取消/失焦/禁用/编辑会取消按压且清理窗口监听，松开发送 0 次", () => {
    vi.useFakeTimers();
    const h = createHarness("hold");
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    h.controller.pointerDown(1, 0);
    h.controller.cancelPress();
    expect(h.controller.snapshot().holding).toBe(false);
    h.controller.pointerUp(1);
    expect(h.requests).toEqual([]);
    expect(removeSpy).toHaveBeenCalledTimes(2);

    h.controller.pointerDown(1, 0);
    h.update({ editing: true });
    expect(h.controller.snapshot().holding).toBe(false);
    h.controller.pointerUp(1);
    expect(h.requests).toEqual([]);

    h.update({ editing: false });
    h.controller.pointerDown(1, 0);
    h.update({ disabledReason: "permission" });
    expect(h.controller.snapshot().holding).toBe(false);
    h.controller.pointerUp(1);
    expect(h.requests).toEqual([]);
    expect(addSpy.mock.calls.length).toBe(removeSpy.mock.calls.length);

    // 禁用时按下忽略，普通点击提示不可用原因
    h.controller.pointerDown(1, 0);
    expect(h.controller.snapshot().holding).toBe(false);
    h.controller.click();
    expect(h.unavailable).toEqual(["permission"]);
    expect(h.requests).toEqual([]);
  });

  it("非主指针忽略；释放监听只响应可信 pointerup", () => {
    vi.useFakeTimers();
    const h = createHarness("hold");
    h.controller.pointerDown(1, 2);
    expect(h.controller.snapshot().holding).toBe(false);

    h.controller.pointerDown(7, 0);
    const fakeUp = new MouseEvent("pointerup");
    window.dispatchEvent(fakeUp);
    expect(h.controller.snapshot().holding).toBe(true);

    const trustedUp = new MouseEvent("pointerup");
    Object.defineProperty(trustedUp, "isTrusted", { value: true });
    Object.defineProperty(trustedUp, "pointerId", { value: 7 });
    h.advance(120);
    window.dispatchEvent(trustedUp);
    expect(h.controller.snapshot().holding).toBe(false);
    expect(h.requests).toEqual([{ kind: "hold", actionName: "v_test", holdMs: 120 }]);
  });
});

describe("P2 InputController · timed_hold", () => {
  it("按下立即发送固定时长，冷却期间忽略重复输入，淡回期间可再次按下", () => {
    vi.useFakeTimers();
    const h = createHarness("timed_hold", { holdMs: 800 });
    h.controller.pointerDown(1, 0);
    expect(h.requests).toEqual([{ kind: "timed_hold", actionName: "v_test", holdMs: 800 }]);
    expect(h.controller.snapshot().running).toBe(true);
    expect(h.controller.snapshot().progress).toBe(0);

    h.advance(400);
    expect(h.controller.snapshot().progress).toBeCloseTo(50, 0);
    h.controller.pointerDown(1, 0);
    h.controller.click();
    expect(h.requests).toHaveLength(1);

    h.controller.finishRequest("ok");
    expect(h.controller.snapshot().result).toBe("success");
    expect(h.controller.snapshot().running).toBe(true);

    h.advance(400);
    expect(h.controller.snapshot().running).toBe(false);
    expect(h.controller.snapshot().fadeBack).toBe(true);
    expect(h.controller.snapshot().progress).toBe(100);
    h.controller.click();
    expect(h.unavailable).toEqual([]);
    expect(h.requests).toHaveLength(1);

    // 淡回期间再次按下立即发送并开始新冷却
    h.controller.pointerDown(1, 0);
    expect(h.requests).toHaveLength(2);
    expect(h.controller.snapshot().running).toBe(true);
    expect(h.controller.snapshot().fadeBack).toBe(false);
    expect(h.controller.snapshot().progress).toBe(0);

    // 冷却结束后 160ms 淡回完成
    h.advance(800);
    expect(h.controller.snapshot().running).toBe(false);
    expect(h.controller.snapshot().fadeBack).toBe(true);
    vi.advanceTimersByTime(160);
    expect(h.controller.snapshot().fadeBack).toBe(false);
    expect(h.controller.snapshot().progress).toBe(0);
  });

  it("冷却期间禁用仍保持运行，空闲禁用点击只提示原因；发送失败不开始冷却", () => {
    vi.useFakeTimers();
    const h = createHarness("timed_hold", { holdMs: 1000 });
    h.controller.pointerDown(1, 0);
    h.update({ disabledReason: "state" });
    expect(h.controller.snapshot().running).toBe(true);
    h.controller.pointerDown(1, 0);
    h.controller.click();
    expect(h.requests).toHaveLength(1);
    expect(h.unavailable).toEqual([]);

    h.advance(1000);
    vi.advanceTimersByTime(160);
    h.controller.click();
    expect(h.unavailable).toEqual(["state"]);

    const failed = createHarness("timed_hold");
    failed.setDecision({ ok: false, failed: true });
    failed.controller.pointerDown(1, 0);
    expect(failed.controller.snapshot().running).toBe(false);
    expect(failed.controller.snapshot().result).toBe("error");
  });
});

describe("P2 InputController · confirm", () => {
  it("首次点击进入确认态，窗口内二次点击才发送并进入 160ms 锁定", () => {
    vi.useFakeTimers();
    const h = createHarness("confirm", { confirmWindowMs: 300 });
    h.controller.click();
    expect(h.requests).toEqual([]);
    expect(h.controller.snapshot().armed).toBe(true);
    expect(h.controller.snapshot().progress).toBe(100);

    h.advance(150);
    expect(h.controller.snapshot().progress).toBeGreaterThan(45);
    expect(h.controller.snapshot().progress).toBeLessThan(55);
    h.controller.click();
    expect(h.requests).toEqual([{ kind: "confirm", actionName: "v_test" }]);
    expect(h.controller.snapshot().armed).toBe(false);
    expect(h.controller.snapshot().locking).toBe(true);
    expect(h.controller.snapshot().fadeBack).toBe(true);
    expect(h.controller.snapshot().progress).toBe(100);

    h.controller.click();
    expect(h.requests).toHaveLength(1);
    vi.advanceTimersByTime(159);
    expect(h.controller.snapshot().locking).toBe(true);
    vi.advanceTimersByTime(1);
    expect(h.controller.snapshot().locking).toBe(false);
    expect(h.controller.snapshot().fadeBack).toBe(false);
    expect(h.controller.snapshot().progress).toBe(0);
  });

  it("超时、恰好截止与后台帧暂停时都不能确认发送", () => {
    vi.useFakeTimers();
    const timeout = createHarness("confirm", { confirmWindowMs: 300 });
    timeout.controller.click();
    timeout.advance(300);
    expect(timeout.controller.snapshot().armed).toBe(false);
    expect(timeout.controller.snapshot().endFade).toBe(true);
    expect(timeout.requests).toEqual([]);
    vi.advanceTimersByTime(160);
    expect(timeout.controller.snapshot().locking).toBe(false);

    const exact = createHarness("confirm", { confirmWindowMs: 300 });
    exact.controller.click();
    exact.clock.now += 300;
    exact.controller.click();
    expect(exact.requests).toEqual([]);
    expect(exact.controller.snapshot().armed).toBe(false);

    const paused = createHarness("confirm", { confirmWindowMs: 300 });
    paused.controller.click();
    paused.clock.now += 900;
    paused.controller.click();
    expect(paused.requests).toEqual([]);
  });

  it("holdable 规格发送 50ms；锁定期点击忽略；结果反馈仍按 200ms", () => {
    vi.useFakeTimers();
    const h = createHarness("confirm", { confirmWindowMs: 1000, fixedHoldMs: 50 });
    h.controller.click();
    h.controller.click();
    expect(h.requests).toEqual([{ kind: "confirm", actionName: "v_test", holdMs: 50 }]);
    h.controller.finishRequest("ok");
    expect(h.controller.snapshot().result).toBe("success");
    vi.advanceTimersByTime(200);
    expect(h.controller.snapshot().result).toBeNull();
  });

  it("外部取消（禁用/编辑/绑定目标变化）取消确认，清理计时器并进入 160ms 结束淡出", () => {
    vi.useFakeTimers();
    const disabled = createHarness("confirm");
    disabled.controller.click();
    disabled.update({ disabledReason: "permission" });
    expect(disabled.controller.snapshot().armed).toBe(false);
    expect(disabled.controller.snapshot().endFade).toBe(true);
    expect(disabled.controller.snapshot().progress).toBe(0);
    vi.advanceTimersByTime(160);
    disabled.controller.click();
    expect(disabled.unavailable).toEqual(["permission"]);
    expect(disabled.requests).toEqual([]);

    const editing = createHarness("confirm");
    editing.controller.click();
    editing.update({ editing: true });
    expect(editing.controller.snapshot().armed).toBe(false);
    expect(editing.controller.snapshot().locking).toBe(true);
    vi.advanceTimersByTime(160);
    editing.controller.click();
    expect(editing.unavailable).toEqual([]);
    expect(editing.requests).toEqual([]);

    const binding = createHarness("confirm", { confirmWindowMs: 5000 });
    binding.controller.click();
    binding.update({ actionName: "v_other" });
    expect(binding.controller.snapshot().armed).toBe(false);
    vi.advanceTimersByTime(160);
    expect(binding.controller.snapshot().locking).toBe(false);
    expect(binding.requests).toEqual([]);
  });

  it("切换预设/卸载时 dispose 清空所有计时器", () => {
    vi.useFakeTimers();
    const h = createHarness("confirm");
    h.controller.click();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    h.controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
    h.controller.click();
    expect(h.requests).toEqual([]);
  });
});

describe("P2 InputController · switch 与生命周期", () => {
  it("按当前状态选择方向，过渡态与发送中忽略，成功不乐观翻转", () => {
    const h = createHarness("switch", { switchState: "off" });
    h.controller.click();
    expect(h.requests).toEqual([
      { kind: "switch", actionName: "v_on", direction: "on" },
    ]);
    expect(h.controller.snapshot().sending).toBe(true);
    h.controller.click();
    expect(h.requests).toHaveLength(1);
    h.controller.finishRequest("ok");
    expect(h.controller.snapshot().sending).toBe(false);
    expect(h.controller.snapshot().result).toBeNull();

    h.update({ switchState: "on" });
    h.controller.click();
    expect(h.requests[1]).toEqual({
      kind: "switch",
      actionName: "v_off",
      direction: "off",
    });
    h.controller.finishRequest("ok");

    for (const state of ["opening", "closing"] as const) {
      h.update({ switchState: state });
      h.controller.click();
    }
    expect(h.requests).toHaveLength(2);

    h.update({ switchState: "off", disabledReason: "state" });
    h.controller.click();
    expect(h.unavailable).toEqual(["state"]);
    h.controller.click();
    expect(h.unavailable).toEqual(["state", "state"]);
  });

  it("viewLost 取消按压/确认但保留已发请求与冷却", () => {
    vi.useFakeTimers();
    const hold = createHarness("hold");
    hold.controller.pointerDown(1, 0);
    hold.controller.viewLost();
    expect(hold.controller.snapshot().holding).toBe(false);
    hold.controller.pointerUp(1);
    expect(hold.requests).toEqual([]);

    const confirm = createHarness("confirm");
    confirm.controller.pointerDown(1, 0);
    confirm.controller.click();
    confirm.controller.viewLost();
    expect(confirm.controller.snapshot().armed).toBe(false);
    expect(confirm.controller.snapshot().locking).toBe(false);

    const timed = createHarness("timed_hold", { holdMs: 1000 });
    timed.controller.pointerDown(1, 0);
    timed.controller.viewLost();
    expect(timed.controller.snapshot().sending).toBe(true);
    expect(timed.controller.snapshot().running).toBe(true);
    timed.advance(1000);
    vi.advanceTimersByTime(160);
    expect(timed.controller.snapshot().running).toBe(false);
  });

  it("发送失败/未知/限流映射为 error/unknown 结果", () => {
    vi.useFakeTimers();
    for (const [outcome, expected] of [
      ["result_unknown", "unknown"],
      ["rate_limited", "error"],
      ["failed", "error"],
      ["rejected", "error"],
    ] as const) {
      const h = createHarness("tap");
      h.controller.click();
      h.controller.finishRequest(outcome);
      expect(h.controller.snapshot().result).toBe(expected);
    }
  });
});

describe("P2 输入参数夹取", () => {
  it("holdMs 与 confirmWindowMs 取整并限制 1..10000", () => {
    expect(normalizeHoldMs(undefined)).toBe(1000);
    expect(normalizeHoldMs(0)).toBe(1);
    expect(normalizeHoldMs(999999)).toBe(10000);
    expect(normalizeHoldMs(12.6)).toBe(13);
    expect(normalizeConfirmWindowMs(undefined)).toBe(3000);
    expect(normalizeConfirmWindowMs(-5)).toBe(1);
    expect(normalizeConfirmWindowMs(123456)).toBe(10000);
  });
});
