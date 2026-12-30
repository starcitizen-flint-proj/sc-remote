import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from "vue";

import type {
  PackOrientation,
  PackTone,
  SwitchState,
  UnavailableReason,
} from "../packs/api/types";
import {
  InputController,
  normalizeConfirmWindowMs,
  normalizeHoldMs,
  type InputContext,
  type InputKind,
  type SendRequest,
} from "../packs/core/inputController";
import { buildInputEvents } from "../packs/core/inputEvents";
import {
  buildConfirmModel,
  buildHoldModel,
  buildSwitchModel,
  buildTapModel,
  buildTimedHoldModel,
  type InputModelByKind,
} from "../packs/core/inputModels";
import {
  useActionResultFeedback,
  type ActionFeedbackResult,
} from "./buttonFeedback";

export interface LegacyInputProps {
  label?: string;
  icon?: string;
  color?: PackTone | null;
  orientation?: PackOrientation;
  outerBorder?: boolean;
  disabled?: boolean;
  enabled?: boolean;
  disabledReason?: UnavailableReason;
  unavailableReason?: UnavailableReason;
  sending?: boolean;
  result?: ActionFeedbackResult;
  holdMs?: number;
  confirmWindowMs?: number;
  state?: SwitchState;
}

export interface LegacyInputOptions<K extends InputKind> {
  kind: K;
  props: () => LegacyInputProps;
  onTrigger: (request: SendRequest) => void;
  onUnavailable: (reason: UnavailableReason) => void;
}

/**
 * 旧 UiTap/UiHold/... 兼容层的唯一实现：状态机复用宿主 InputController，
 * 仅保留旧事件名、旧 props 与旧视觉输出，不再包含第二套手势逻辑。
 */
export function useLegacyInput<K extends InputKind>(options: LegacyInputOptions<K>): {
  model: ComputedRef<InputModelByKind[K]>;
} {
  const revision = ref(0);
  const shownResult = useActionResultFeedback(() => options.props().result);
  let controller: InputController;

  function buildContext(): InputContext {
    const p = options.props();
    const disabled = p.disabled === true || (options.kind === "switch" && p.enabled === false);
    const reason: UnavailableReason | null = disabled
      ? (p.unavailableReason ?? p.disabledReason ?? "state")
      : null;
    return {
      kind: options.kind,
      editing: false,
      disabledReason: reason,
      actionName: "legacy-action",
      switchOnAction: "legacy-on",
      switchOffAction: "legacy-off",
      switchState: p.state ?? "off",
      holdMs: normalizeHoldMs(p.holdMs),
      confirmWindowMs: normalizeConfirmWindowMs(p.confirmWindowMs),
      fixedHoldMs: undefined,
    };
  }

  controller = new InputController(
    {
      onSend: (request) => {
        options.onTrigger(request);
        controller.finishRequest("ok");
        return { ok: true };
      },
      onUnavailable: (reason) => options.onUnavailable(reason),
      onChange: () => {
        revision.value += 1;
      },
    },
    buildContext(),
  );

  watch(
    () =>
      [
        options.props().disabled,
        options.props().enabled,
        options.props().disabledReason,
        options.props().unavailableReason,
        options.props().holdMs,
        options.props().confirmWindowMs,
        options.props().state,
      ] as const,
    () => controller.updateContext(buildContext()),
    { flush: "sync" },
  );

  onBeforeUnmount(() => {
    controller.dispose();
  });

  const model = computed<InputModelByKind[K]>(() => {
    void revision.value;
    const p = options.props();
    const snapshot = {
      ...controller.snapshot(),
      sending: p.sending === true,
      result: shownResult.value ?? null,
    };
    const events = buildInputEvents(controller, options.kind, false);
    const base = {
      label: p.label ?? "",
      icon: p.icon ?? "circle",
      color: p.color ?? (options.kind === "switch" ? null : "Base"),
      orientation: p.orientation ?? "auto",
      outerBorder: p.outerBorder ?? false,
      disabled:
        p.disabled === true || (options.kind === "switch" && p.enabled === false),
      disabledReason:
        p.disabled === true || (options.kind === "switch" && p.enabled === false)
          ? (p.unavailableReason ?? p.disabledReason ?? ("state" as const))
          : null,
      events,
    };
    if (options.kind === "switch") {
      return buildSwitchModel({
        label: base.label,
        color: base.color,
        orientation: base.orientation,
        outerBorder: base.outerBorder,
        disabled: base.disabled,
        disabledReason: base.disabledReason,
        state: p.state ?? "off",
        events,
      }) as InputModelByKind[K];
    }
    const built: InputModelByKind[InputKind] =
      options.kind === "tap"
        ? buildTapModel(base, snapshot)
        : options.kind === "hold"
          ? buildHoldModel(base, snapshot)
          : options.kind === "timed_hold"
            ? buildTimedHoldModel(base, snapshot)
            : buildConfirmModel(base, snapshot);
    return built as InputModelByKind[K];
  });

  return { model };
}
