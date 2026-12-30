// @vitest-environment happy-dom
import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h, nextTick, ref, type Component } from "vue";

import type { UnavailableReason } from "../src/packs/api/types";
import {
  InputController,
  type InputContext,
  type InputKind,
  type SendRequest,
} from "../src/packs/core/inputController";
import { buildInputEvents } from "../src/packs/core/inputEvents";
import {
  buildConfirmModel,
  buildHoldModel,
  buildSwitchModel,
  buildTapModel,
  buildTimedHoldModel,
  type InputBaseParams,
  type InputViewModel,
} from "../src/packs/core/inputModels";
import ConfirmView from "../src/packs/default/views/ConfirmView.vue";
import HoldView from "../src/packs/default/views/HoldView.vue";
import SwitchView from "../src/packs/default/views/SwitchView.vue";
import TapView from "../src/packs/default/views/TapView.vue";
import TimedHoldView from "../src/packs/default/views/TimedHoldView.vue";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const DEFAULT_VIEWS: Record<InputKind, Component> = {
  tap: TapView,
  hold: HoldView,
  timed_hold: TimedHoldView,
  confirm: ConfirmView,
  switch: SwitchView,
};

function pureVisualView(kind: InputKind): Component {
  return defineComponent({
    props: { model: { type: Object, required: true } },
    setup(props) {
      return () => {
        const model = props.model as Record<string, unknown>;
        const events = model.events as Record<string, ((event: Event) => void) | undefined>;
        return h(
          "div",
          {
            class: "pure-visual",
            role: "button",
            tabIndex: 0,
            "data-kind": kind,
            "data-disabled": String(model.disabled ?? false),
            onClick: events.onClick,
            onPointerdown: events.onPointerdown,
            onPointerleave: events.onPointerleave,
            onPointercancel: events.onPointercancel,
            onBlur: events.onBlur,
          },
          String(model.label ?? ""),
        );
      };
    },
  });
}

interface Harness {
  wrapper: VueWrapper;
  requests: SendRequest[];
  unavailable: UnavailableReason[];
  clock: { now: number };
}

function createHarness(
  kind: InputKind,
  view: Component,
  overrides: Partial<InputContext> = {},
): Harness {
  const requests: SendRequest[] = [];
  const unavailable: UnavailableReason[] = [];
  const clock = { now: 1000 };
  let context: InputContext = {
    kind,
    editing: false,
    disabledReason: null,
    actionName: "v_test",
    switchOnAction: "v_on",
    switchOffAction: "v_off",
    switchState: "off",
    holdMs: 500,
    confirmWindowMs: 300,
    fixedHoldMs: undefined,
    ...overrides,
  };
  let controller: InputController | null = null;

  const Host = defineComponent({
    setup() {
      const revision = ref(0);
      controller = new InputController(
        {
          now: () => clock.now,
          onSend: (request) => {
            requests.push(request);
            return { ok: true };
          },
          onUnavailable: (reason) => unavailable.push(reason),
          onChange: () => {
            revision.value += 1;
          },
        },
        context,
      );
      const model = computed<InputViewModel>(() => {
        void revision.value;
        const events = buildInputEvents(controller as InputController, kind);
        const base: InputBaseParams = {
          label: "测试按钮",
          icon: "circle",
          color: "Base",
          orientation: "auto",
          outerBorder: false,
          disabled: context.disabledReason !== null,
          disabledReason: context.disabledReason,
          events,
        };
        const snapshot = (controller as InputController).snapshot();
        if (kind === "switch") {
          return buildSwitchModel({
            label: base.label,
            color: base.color,
            orientation: base.orientation,
            outerBorder: base.outerBorder,
            disabled: base.disabled,
            disabledReason: base.disabledReason,
            state: context.switchState,
            events,
          });
        }
        if (kind === "tap") return buildTapModel(base, snapshot);
        if (kind === "hold") return buildHoldModel(base, snapshot);
        if (kind === "timed_hold") return buildTimedHoldModel(base, snapshot);
        return buildConfirmModel(base, snapshot);
      });
      return { model };
    },
    render() {
      return h(view, { model: this.model });
    },
  });
  const wrapper = mount(Host);
  return { wrapper, requests, unavailable, clock };
}

async function fireTrusted(
  target: EventTarget,
  type: "click" | "pointerdown" | "pointerup" | "pointerleave" | "pointercancel" | "blur",
  options: { pointerId?: number; button?: number } = {},
): Promise<void> {
  let event: Event;
  if (type === "click") {
    event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  } else if (type === "blur") {
    event = new FocusEvent("blur");
  } else {
    const Ctor = (globalThis as unknown as { PointerEvent?: typeof MouseEvent }).PointerEvent;
    event = new (Ctor ?? MouseEvent)(type, {
      bubbles: true,
      cancelable: true,
      button: options.button ?? 0,
      pointerId: options.pointerId ?? 1,
    } as MouseEventInit);
    Object.defineProperty(event, "pointerId", { value: options.pointerId ?? 1 });
  }
  Object.defineProperty(event, "isTrusted", { value: true });
  target.dispatchEvent(event);
  await nextTick();
}

function rootElement(harness: Harness): Element {
  return harness.wrapper.element.querySelector("button, .pure-visual") ?? harness.wrapper.element;
}

describe("P2 默认包视图与纯视觉输入包等价", () => {
  it.each(["tap", "hold", "timed_hold", "confirm", "switch"] as const)(
    "%s：相同可信事件序列产生完全一致的请求序列",
    async (kind) => {
      vi.useFakeTimers();
      vi.stubGlobal("ResizeObserver", undefined);
      const results: Array<{ requests: SendRequest[]; unavailable: UnavailableReason[] }> = [];
      for (const view of [DEFAULT_VIEWS[kind], pureVisualView(kind)]) {
        const h = createHarness(kind, view);
        const root = rootElement(h);
        if (kind === "tap") {
          await fireTrusted(root, "click");
          await fireTrusted(root, "click");
          await fireTrusted(root, "pointerdown", { pointerId: 1 });
          await fireTrusted(root, "pointerup", { pointerId: 1 });
        } else if (kind === "hold") {
          await fireTrusted(root, "pointerdown", { pointerId: 1 });
          h.clock.now += 250;
          await fireTrusted(window, "pointerup", { pointerId: 1 });
          await fireTrusted(root, "pointerdown", { pointerId: 2 });
          await fireTrusted(root, "pointerleave", { pointerId: 2 });
          await fireTrusted(root, "pointercancel", { pointerId: 2 });
          await fireTrusted(root, "blur");
          await fireTrusted(window, "pointerup", { pointerId: 2 });
        } else if (kind === "timed_hold") {
          await fireTrusted(root, "pointerdown", { pointerId: 1 });
          await fireTrusted(root, "pointerdown", { pointerId: 1 });
          await fireTrusted(root, "click");
          await fireTrusted(root, "click");
        } else if (kind === "confirm") {
          await fireTrusted(root, "click");
          h.clock.now += 100;
          await fireTrusted(root, "click");
          await fireTrusted(root, "click");
        } else {
          await fireTrusted(root, "click");
          await fireTrusted(root, "click");
        }
        // 不可信合成点击不产生任何请求
        root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        results.push({ requests: h.requests, unavailable: h.unavailable });
        h.wrapper.unmount();
      }
      expect(results[0]?.requests.length).toBeGreaterThan(0);
      expect(results[1]).toEqual(results[0]);
    },
  );

  it("禁用点击两套外观都只提示不可用原因，不发请求", async () => {
    for (const kind of ["tap", "hold", "confirm", "switch"] as const) {
      const results: Array<{ requests: SendRequest[]; unavailable: UnavailableReason[] }> = [];
      for (const view of [DEFAULT_VIEWS[kind], pureVisualView(kind)]) {
        const h = createHarness(kind, view, { disabledReason: "state" });
        await fireTrusted(rootElement(h), "click");
        results.push({ requests: h.requests, unavailable: h.unavailable });
        h.wrapper.unmount();
      }
      expect(results[0]).toEqual({ requests: [], unavailable: ["state"] });
      expect(results[1]).toEqual(results[0]);
    }
  });
});
