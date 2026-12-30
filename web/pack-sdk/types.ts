import type { Component } from "vue";

/** 组件键：id@version，首版内置 17 个通用组件均为 @1。 */
export type ReadOnlyComponentKey =
  | "title@1"
  | "text@1"
  | "icon@1"
  | "line@1"
  | "value@1"
  | "lamp@1"
  | "progress_bar@1"
  | "progress_segmented@1"
  | "progress_fill@1"
  | "progress_circle@1"
  | "progress_circle_segmented@1"
  | "trace@1";

export type InputComponentKey =
  | "tap@1"
  | "hold@1"
  | "timed_hold@1"
  | "confirm@1"
  | "switch@1";

export type ComponentKey = ReadOnlyComponentKey | InputComponentKey;

export type PackTone =
  | "Bright"
  | "Base"
  | "Accent1"
  | "Accent2"
  | "Positive"
  | "Moderate"
  | "Critical"
  | "Disabled";

export type PackOrientation = "auto" | "horizontal" | "vertical";

export const READ_ONLY_COMPONENT_KEYS: readonly ReadOnlyComponentKey[] = [
  "title@1",
  "text@1",
  "icon@1",
  "line@1",
  "value@1",
  "lamp@1",
  "progress_bar@1",
  "progress_segmented@1",
  "progress_fill@1",
  "progress_circle@1",
  "progress_circle_segmented@1",
  "trace@1",
];

export const INPUT_COMPONENT_KEYS: readonly InputComponentKey[] = [
  "tap@1",
  "hold@1",
  "timed_hold@1",
  "confirm@1",
  "switch@1",
];

export const ALL_COMPONENT_KEYS: readonly ComponentKey[] = [
  ...READ_ONLY_COMPONENT_KEYS,
  ...INPUT_COMPONENT_KEYS,
];

export interface ViewStyle {
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
}

export interface TitleViewModel extends ViewStyle {
  readonly text: string;
  readonly align: "left" | "center" | "right";
  readonly color: PackTone;
}

export interface TextViewModel extends ViewStyle {
  readonly text: string;
  readonly color: PackTone;
  readonly scale: "auto" | "lock";
  readonly scroll: "manual" | "auto";
}

export interface IconViewModel extends ViewStyle {
  readonly icon: string;
  readonly color: PackTone;
}

export interface LineViewModel {
  readonly color: PackTone;
  readonly strength: 0.2 | 0.5 | 0.8 | 1;
  readonly outerBorder: boolean;
}

export interface ValueViewModel extends ViewStyle {
  readonly label: string;
  readonly unit: string;
  readonly valueText: string;
  readonly valid: boolean;
  readonly stale: boolean;
  readonly lampColor: PackTone | null;
}

export interface LampViewModel extends ViewStyle {
  readonly text: string;
  readonly hint: string;
  readonly color: PackTone;
}

export interface ProgressBaseModel extends ViewStyle {
  readonly label: string;
  readonly unit: string;
  readonly numberText: string;
  readonly valid: boolean;
  readonly stale: boolean;
  /** 未夹取的原始比例（用于配色区间判断）。 */
  readonly ratio: number;
  /** 夹取到 0..1 的填充比例。 */
  readonly progress: number;
  /** 当前主题色（含颜色区间结果）。 */
  readonly tone: PackTone;
  readonly showPercentage: boolean;
}

export interface ProgressSegmentCell {
  readonly tone: PackTone;
  /** 主题色占比：未点亮 20%、整格 100%、余数格 20% + 80% × 余数。 */
  readonly weight: number;
}

export interface ProgressBarViewModel extends ProgressBaseModel {}

export interface ProgressSegmentedViewModel extends ProgressBaseModel {
  readonly segments: number;
  readonly colorRangeSegmented: boolean;
  readonly cells: readonly ProgressSegmentCell[];
}

export interface ProgressFillViewModel extends ProgressBaseModel {
  readonly orientation: PackOrientation;
}

export interface ProgressCircleViewModel extends ProgressBaseModel {
  readonly reverse: boolean;
}

export interface ProgressCircleSegmentedViewModel extends ProgressCircleViewModel {
  readonly segments: number;
  readonly colorRangeSegmented: boolean;
  readonly cells: readonly ProgressSegmentCell[];
}

export interface TraceSample {
  readonly value: number | null;
  readonly timestamp: number;
}

export interface TraceViewModel extends ViewStyle {
  readonly label: string;
  readonly unit: string;
  readonly numberText: string;
  readonly valid: boolean;
  readonly stale: boolean;
  readonly min: number;
  readonly max: number;
  readonly windowS: number;
  readonly samples: readonly TraceSample[];
  readonly now: number;
  readonly tone: PackTone;
}

export type SwitchState = "off" | "on" | "opening" | "closing";
export type UnavailableReason = "permission" | "connection" | "state";
export type InputFeedbackResult = "success" | "error" | "unknown" | null;

/** 视图绑定到单个交互根元素的原生事件处理器；发送时机与参数全部由宿主决定。 */
export interface InputEventHandlers {
  readonly onClick?: (event: MouseEvent) => void;
  readonly onPointerdown?: (event: PointerEvent) => void;
  readonly onPointerleave?: (event: PointerEvent) => void;
  readonly onPointercancel?: (event: PointerEvent) => void;
  readonly onBlur?: (event: FocusEvent) => void;
}

export interface InputBaseModel {
  readonly label: string;
  readonly icon: string;
  readonly color: PackTone | null;
  readonly orientation: PackOrientation;
  readonly outerBorder: boolean;
  readonly disabled: boolean;
  readonly disabledReason: UnavailableReason | null;
  readonly sending: boolean;
  readonly result: InputFeedbackResult;
  readonly events: InputEventHandlers;
}

export interface TapViewModel extends InputBaseModel {
  readonly color: PackTone;
}

export interface HoldViewModel extends InputBaseModel {
  readonly color: PackTone;
  readonly holding: boolean;
}

export interface TimedHoldViewModel extends InputBaseModel {
  readonly color: PackTone;
  readonly running: boolean;
  readonly fadeBack: boolean;
  readonly progress: number;
}

export interface ConfirmViewModel extends InputBaseModel {
  readonly color: PackTone;
  readonly armed: boolean;
  readonly locking: boolean;
  readonly fadeBack: boolean;
  readonly endFade: boolean;
  readonly progress: number;
}

export interface SwitchStateInfo {
  readonly tone: PackTone;
  readonly icon: string;
  readonly sub: string;
  readonly spin: "" | "cw" | "ccw";
}

export interface SwitchViewModel {
  readonly label: string;
  readonly color: PackTone | null;
  readonly orientation: PackOrientation;
  readonly outerBorder: boolean;
  readonly disabled: boolean;
  readonly disabledReason: UnavailableReason | null;
  readonly state: SwitchState;
  readonly stateInfo: SwitchStateInfo;
  readonly events: InputEventHandlers;
}

export interface ComponentModelMap {
  "title@1": TitleViewModel;
  "text@1": TextViewModel;
  "icon@1": IconViewModel;
  "line@1": LineViewModel;
  "value@1": ValueViewModel;
  "lamp@1": LampViewModel;
  "progress_bar@1": ProgressBarViewModel;
  "progress_segmented@1": ProgressSegmentedViewModel;
  "progress_fill@1": ProgressFillViewModel;
  "progress_circle@1": ProgressCircleViewModel;
  "progress_circle_segmented@1": ProgressCircleSegmentedViewModel;
  "trace@1": TraceViewModel;
  "tap@1": TapViewModel;
  "hold@1": HoldViewModel;
  "timed_hold@1": TimedHoldViewModel;
  "confirm@1": ConfirmViewModel;
  "switch@1": SwitchViewModel;
}

export type ViewPropsMap = {
  [K in ComponentKey]: { readonly model: ComponentModelMap[K] };
};

export type ViewProps<K extends ComponentKey> = ViewPropsMap[K];

export interface ViewEntry<K extends ComponentKey = ComponentKey> {
  readonly key: K;
  readonly component: Component;
}
