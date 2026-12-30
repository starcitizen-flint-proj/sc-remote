import type { Component } from "vue";

import type { ComponentKey } from "../api/types";
import IconView from "./views/IconView.vue";
import ConfirmView from "./views/ConfirmView.vue";
import HoldView from "./views/HoldView.vue";
import LampView from "./views/LampView.vue";
import LineView from "./views/LineView.vue";
import ProgressBarView from "./views/ProgressBarView.vue";
import ProgressCircleSegmentedView from "./views/ProgressCircleSegmentedView.vue";
import ProgressCircleView from "./views/ProgressCircleView.vue";
import ProgressFillView from "./views/ProgressFillView.vue";
import ProgressSegmentedView from "./views/ProgressSegmentedView.vue";
import SwitchView from "./views/SwitchView.vue";
import TapView from "./views/TapView.vue";
import TimedHoldView from "./views/TimedHoldView.vue";
import TextView from "./views/TextView.vue";
import TitleView from "./views/TitleView.vue";
import TraceView from "./views/TraceView.vue";
import ValueView from "./views/ValueView.vue";

/** 静态内置默认包的只读视图映射；输入视图在 P2 接入。 */
export const DEFAULT_VIEWS: Readonly<Record<ComponentKey, Component>> = {
  "title@1": TitleView,
  "text@1": TextView,
  "icon@1": IconView,
  "line@1": LineView,
  "value@1": ValueView,
  "lamp@1": LampView,
  "progress_bar@1": ProgressBarView,
  "progress_segmented@1": ProgressSegmentedView,
  "progress_fill@1": ProgressFillView,
  "progress_circle@1": ProgressCircleView,
  "progress_circle_segmented@1": ProgressCircleSegmentedView,
  "trace@1": TraceView,
  "tap@1": TapView,
  "hold@1": HoldView,
  "timed_hold@1": TimedHoldView,
  "confirm@1": ConfirmView,
  "switch@1": SwitchView,
};
