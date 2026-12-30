import type {
  ConfirmViewModel,
  HoldViewModel,
  InputEventHandlers,
  InputFeedbackResult,
  PackOrientation,
  PackTone,
  SwitchState,
  SwitchStateInfo,
  SwitchViewModel,
  TapViewModel,
  TimedHoldViewModel,
  UnavailableReason,
} from "../api/types";
import type { InputControllerSnapshot } from "./inputController";

export interface InputBaseParams {
  readonly label: string;
  readonly icon: string;
  readonly color: PackTone | null;
  readonly orientation: PackOrientation;
  readonly outerBorder: boolean;
  readonly disabled: boolean;
  readonly disabledReason: UnavailableReason | null;
  readonly events: InputEventHandlers;
}

export function buildTapModel(
  base: InputBaseParams,
  snapshot: InputControllerSnapshot,
): TapViewModel {
  return {
    label: base.label,
    icon: base.icon,
    color: base.color ?? "Base",
    orientation: base.orientation,
    outerBorder: base.outerBorder,
    disabled: base.disabled,
    disabledReason: base.disabledReason,
    sending: snapshot.sending,
    result: snapshot.result,
    events: base.events,
  };
}

export function buildHoldModel(
  base: InputBaseParams,
  snapshot: InputControllerSnapshot,
): HoldViewModel {
  return {
    label: base.label,
    icon: base.icon,
    color: base.color ?? "Base",
    orientation: base.orientation,
    outerBorder: base.outerBorder,
    disabled: base.disabled,
    disabledReason: base.disabledReason,
    sending: snapshot.sending,
    result: snapshot.result,
    holding: snapshot.holding,
    events: base.events,
  };
}

export function buildTimedHoldModel(
  base: InputBaseParams,
  snapshot: InputControllerSnapshot,
): TimedHoldViewModel {
  return {
    label: base.label,
    icon: base.icon,
    color: base.color ?? "Base",
    orientation: base.orientation,
    outerBorder: base.outerBorder,
    disabled: base.disabled,
    disabledReason: base.disabledReason,
    sending: snapshot.sending,
    result: snapshot.result,
    running: snapshot.running,
    fadeBack: snapshot.fadeBack,
    progress: snapshot.progress,
    events: base.events,
  };
}

export function buildConfirmModel(
  base: InputBaseParams,
  snapshot: InputControllerSnapshot,
): ConfirmViewModel {
  return {
    label: base.label,
    icon: base.icon,
    color: base.color ?? "Base",
    orientation: base.orientation,
    outerBorder: base.outerBorder,
    disabled: base.disabled,
    disabledReason: base.disabledReason,
    sending: snapshot.sending,
    result: snapshot.result,
    armed: snapshot.armed,
    locking: snapshot.locking,
    fadeBack: snapshot.fadeBack,
    endFade: snapshot.endFade,
    progress: snapshot.progress,
    events: base.events,
  };
}

export function switchStateInfo(state: SwitchState): SwitchStateInfo {
  switch (state) {
    case "on":
      return { tone: "Positive", icon: "shield", sub: "ON", spin: "" };
    case "opening":
      return { tone: "Moderate", icon: "refresh-cw", sub: "BUSY", spin: "cw" };
    case "closing":
      return { tone: "Moderate", icon: "refresh-ccw", sub: "BUSY", spin: "ccw" };
    default:
      return { tone: "Critical", icon: "shield", sub: "OFF", spin: "" };
  }
}

export interface SwitchModelParams {
  readonly label: string;
  readonly color: PackTone | null;
  readonly orientation: PackOrientation;
  readonly outerBorder: boolean;
  readonly disabled: boolean;
  readonly disabledReason: UnavailableReason | null;
  readonly state: SwitchState;
  readonly events: InputEventHandlers;
}

export function buildSwitchModel(params: SwitchModelParams): SwitchViewModel {
  return {
    label: params.label,
    color: params.color,
    orientation: params.orientation,
    outerBorder: params.outerBorder,
    disabled: params.disabled,
    disabledReason: params.disabledReason,
    state: params.state,
    stateInfo: switchStateInfo(params.state),
    events: params.events,
  };
}

export type InputViewModel =
  | TapViewModel
  | HoldViewModel
  | TimedHoldViewModel
  | ConfirmViewModel
  | SwitchViewModel;

export function isInputFeedbackResult(value: unknown): value is InputFeedbackResult {
  return (
    value === null ||
    value === undefined ||
    value === "success" ||
    value === "error" ||
    value === "unknown"
  );
}

export interface InputModelByKind {
  tap: TapViewModel;
  hold: HoldViewModel;
  timed_hold: TimedHoldViewModel;
  confirm: ConfirmViewModel;
  switch: SwitchViewModel;
}
