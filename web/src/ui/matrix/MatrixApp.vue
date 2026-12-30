<script setup lang="ts">
import { computed, ref, type Component } from "vue";

import { BASELINE_THEME } from "../../themes/baseline";
import { themeCssVariables } from "../../themes/resolve";
import {
  UiConfirm,
  UiHold,
  UiNotice,
  UiPlaceholder,
  UiSwitch,
  UiTap,
  UiTimedHold,
  UiIcon,
  type TraceSample,
} from "../index";
import type { ComponentKey } from "../../packs/api/types";
import { DEFAULT_VIEWS } from "../../packs/default";
import {
  makeIconModel,
  makeLampModel,
  makeLineModel,
  makeProgressBarModel,
  makeProgressCircleModel,
  makeProgressCircleSegmentedModel,
  makeProgressFillModel,
  makeProgressSegmentedModel,
  makeTextModel,
  makeTitleModel,
  makeTraceModel,
  makeValueModel,
} from "../../packs/core/models";
import { ORIENTATION_PROBE_CASES, analyzeButtonOrientations } from "./orientationProbe";

interface MatrixCase {
  id: string;
  component: string;
  w: number;
  h: number;
  props: Record<string, unknown>;
  note?: string;
  expectTier?: string;
}

const themeStyle = themeCssVariables(BASELINE_THEME);

const samples: TraceSample[] = [
  { value: 12, timestamp: 0 },
  { value: 34, timestamp: 1 },
  { value: 22, timestamp: 2 },
  { value: 58, timestamp: 3 },
  { value: 46, timestamp: 4 },
  { value: 81, timestamp: 5 },
  { value: 64, timestamp: 6 },
];

const SUITES: Record<string, MatrixCase[]> = {
  titleText: [
    { id: "title-s-40", component: "title", w: 190, h: 40, props: { text: "动力系统 Power gjyqp" } },
    { id: "title-m-56", component: "title", w: 190, h: 56, props: { text: "武器中心" } },
    { id: "title-l-72", component: "title", w: 210, h: 72, props: { text: "护盾" } },
    { id: "title-xl-100", component: "title", w: 240, h: 100, props: { text: "系统总览" } },
    { id: "title-d-128", component: "title", w: 280, h: 128, props: { text: "总览 gjy" } },
    {
      id: "title-long",
      component: "title",
      w: 120,
      h: 56,
      props: { text: "这是一个非常长的标题会被省略号截断" },
    },
    { id: "title-center", component: "title", w: 190, h: 56, props: { text: "居中", align: "center" } },
    { id: "title-right", component: "title", w: 190, h: 56, props: { text: "右对齐", align: "right" } },
    {
      id: "title-nobg-border",
      component: "title",
      w: 190,
      h: 56,
      props: { text: "无背景", showBackground: false, outerBorder: true },
    },
    { id: "text-s", component: "text", w: 150, h: 40, props: { text: "等待配对并连接遥测源。" } },
    { id: "text-m", component: "text", w: 190, h: 56, props: { text: "常规状态文本 gjyqp" } },
    { id: "text-l", component: "text", w: 210, h: 72, props: { text: "大号文本行一\n第二行 gjy" } },
    { id: "text-xl", component: "text", w: 240, h: 100, props: { text: "超大文本" } },
    { id: "text-empty", component: "text", w: 190, h: 56, props: { text: "" } },
    {
      id: "text-long-word",
      component: "text",
      w: 150,
      h: 56,
      props: { text: "https://example.invalid/very-long-path-segment-without-break" },
    },
    {
      id: "text-overflow-manual",
      component: "text",
      w: 150,
      h: 48,
      props: { text: "第一行\n第二行\n第三行\n第四行\n第五行", scale: "lock", scroll: "manual" },
    },
    {
      id: "text-overflow-auto",
      component: "text",
      w: 150,
      h: 48,
      props: { text: "自动滚动文本较长需要滚动才能看到全部内容", scale: "lock", scroll: "auto" },
    },
  ],
  valueLamp: [
    {
      id: "value-s",
      component: "value",
      w: 150,
      h: 40,
      props: { label: "速度", unit: "m/s", precision: 1, value: 142.8 },
    },
    {
      id: "value-m",
      component: "value",
      w: 190,
      h: 56,
      props: { label: "速度 gjy", unit: "m/s", precision: 1, value: 142.8 },
    },
    {
      id: "value-l",
      component: "value",
      w: 210,
      h: 72,
      props: { label: "量子燃料", unit: "%", precision: 0, multiply: 100, value: 0.82 },
    },
    {
      id: "value-xl",
      component: "value",
      w: 240,
      h: 96,
      props: { label: "高度", unit: "m", precision: 0, value: 12000, lampColor: "Moderate" },
    },
    {
      id: "value-narrow",
      component: "value",
      w: 96,
      h: 56,
      props: { label: "生命值", unit: "HP", value: 100, lampColor: "Positive" },
    },
    {
      id: "value-narrow-three",
      component: "value",
      w: 56,
      h: 56,
      props: { label: "氧气", unit: "%", value: 98 },
    },
    {
      id: "value-stale",
      component: "value",
      w: 190,
      h: 56,
      props: { label: "速度", unit: "m/s", value: 12, stale: true, lampColor: "Positive" },
    },
    {
      id: "value-null",
      component: "value",
      w: 190,
      h: 56,
      props: { label: "速度", unit: "m/s", value: null },
    },
    { id: "value-nobg", component: "value", w: 190, h: 56, props: { label: "无背景", value: 1, showBackground: false, outerBorder: true } },
    { id: "lamp-s", component: "lamp", w: 150, h: 40, props: { text: "护盾 gjy", hint: "开", color: "Positive" } },
    { id: "lamp-m", component: "lamp", w: 190, h: 56, props: { text: "外部灯", hint: "关", color: "Critical" } },
    { id: "lamp-l", component: "lamp", w: 210, h: 72, props: { text: "起落架", hint: "开 gjy", color: "Base" } },
    { id: "lamp-xl", component: "lamp", w: 240, h: 88, props: { text: "量子驱动", hint: "开", color: "Accent1" } },
    { id: "lamp-wrap", component: "lamp", w: 120, h: 56, props: { text: "外部灯", hint: "未知状态 gjy", color: "Moderate" } },
    { id: "lamp-narrow", component: "lamp", w: 96, h: 40, props: { text: "灯", hint: "关", color: "Disabled" } },
    { id: "lamp-overflow", component: "lamp", w: 88, h: 40, props: { text: "外部灯", hint: "未知状态", color: "Moderate" } },
    { id: "lamp-nobg", component: "lamp", w: 190, h: 56, props: { text: "无背景", hint: "开", showBackground: false, outerBorder: true } },
  ],
  progress: [
    { id: "bar-s", component: "progress_bar", w: 190, h: 40, props: { label: "氢燃料", unit: "%", value: 72, min: 0, max: 100 } },
    { id: "bar-m", component: "progress_bar", w: 190, h: 56, props: { label: "氢燃料 gjy", unit: "%", value: 72, min: 0, max: 100 } },
    { id: "bar-l", component: "progress_bar", w: 210, h: 72, props: { label: "量子燃料", unit: "%", value: 65, min: 0, max: 100 } },
    { id: "bar-xl", component: "progress_bar", w: 240, h: 88, props: { label: "高度", unit: "m", value: 420, min: 0, max: 500 } },
    { id: "bar-narrow", component: "progress_bar", w: 96, h: 56, props: { label: "氢燃料", unit: "%", value: 72, min: 0, max: 100 } },
    { id: "bar-zero", component: "progress_bar", w: 190, h: 56, props: { label: "零值", unit: "%", value: 0, min: 0, max: 100 } },
    { id: "bar-null", component: "progress_bar", w: 190, h: 56, props: { label: "无数据", unit: "%", value: null } },
    { id: "bar-stale", component: "progress_bar", w: 190, h: 56, props: { label: "过期", unit: "%", value: 50, stale: true } },
    { id: "seg-m", component: "progress_segmented", w: 190, h: 56, props: { label: "量子燃料", unit: "%", value: 65, min: 0, max: 100, segments: 10 } },
    { id: "seg-l", component: "progress_segmented", w: 210, h: 72, props: { label: "分段", unit: "%", value: 100, min: 0, max: 100, segments: 10 } },
    { id: "seg-narrow", component: "progress_segmented", w: 96, h: 40, props: { label: "分段", unit: "%", value: 35, min: 0, max: 100, segments: 10 } },
    { id: "seg-null", component: "progress_segmented", w: 190, h: 56, props: { label: "无数据", unit: "%", value: null, segments: 10 } },
    { id: "fill-h", component: "progress_fill", w: 190, h: 56, props: { label: "推进器", unit: "%", value: 58, min: 0, max: 100 } },
    { id: "fill-v", component: "progress_fill", w: 100, h: 180, props: { label: "纵向", unit: "%", value: 58, min: 0, max: 100 } },
    { id: "fill-auto-v", component: "progress_fill", w: 100, h: 124, props: { label: "自动纵向", unit: "%", value: 40, min: 0, max: 100 } },
    { id: "fill-narrow", component: "progress_fill", w: 96, h: 56, props: { label: "推进器", unit: "%", value: 58, min: 0, max: 100 } },
    { id: "fill-null", component: "progress_fill", w: 190, h: 56, props: { label: "无数据", unit: "%", value: null } },
  ],
  circleTrace: [
    { id: "circle-s", component: "progress_circle", w: 40, h: 40, props: { label: "", unit: "%", value: 62, min: 0, max: 100 } },
    { id: "circle-m", component: "progress_circle", w: 56, h: 56, props: { label: "燃料", unit: "%", value: 62, min: 0, max: 100 } },
    { id: "circle-l", component: "progress_circle", w: 72, h: 72, props: { label: "量子", unit: "%", value: 62, min: 0, max: 100 } },
    { id: "circle-xl", component: "progress_circle", w: 135, h: 150, props: { label: "量子燃料", unit: "%", value: 62, min: 0, max: 100 } },
    { id: "circle-reverse", component: "progress_circle", w: 96, h: 96, props: { label: "逆向", unit: "%", value: 62, min: 0, max: 100, reverse: true } },
    { id: "circle-null", component: "progress_circle", w: 96, h: 96, props: { label: "无数据", unit: "%", value: null } },
    { id: "circle-zero", component: "progress_circle", w: 96, h: 96, props: { label: "零", unit: "%", value: 0, min: 0, max: 100 } },
    { id: "circle-narrow", component: "progress_circle", w: 56, h: 56, props: { label: "量子燃料", unit: "%", value: 56, min: 0, max: 100 } },
    { id: "circle-seg-m", component: "progress_circle_segmented", w: 72, h: 72, props: { label: "护盾", unit: "%", value: 65, min: 0, max: 100, segments: 10 } },
    { id: "circle-seg-xl", component: "progress_circle_segmented", w: 135, h: 150, props: { label: "护盾", unit: "%", value: 65, min: 0, max: 100, segments: 10 } },
    { id: "circle-seg-null", component: "progress_circle_segmented", w: 96, h: 96, props: { label: "无数据", unit: "%", value: null, segments: 10 } },
    { id: "trace-s", component: "trace", w: 240, h: 40, props: { label: "速度", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10 } },
    { id: "trace-m", component: "trace", w: 240, h: 56, props: { label: "速度 gjy", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10 } },
    { id: "trace-l", component: "trace", w: 240, h: 72, props: { label: "速度", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10 } },
    { id: "trace-xl", component: "trace", w: 260, h: 100, props: { label: "速度", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10 } },
    { id: "trace-narrow", component: "trace", w: 100, h: 56, props: { label: "速度", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10 } },
    { id: "trace-null", component: "trace", w: 240, h: 56, props: { label: "速度", unit: "m/s", value: null, samples: [] } },
    { id: "trace-nobg", component: "trace", w: 240, h: 56, props: { label: "无背景", unit: "m/s", min: 0, max: 100, value: 58, samples, now: 6, windowS: 10, showBackground: false, outerBorder: true } },
  ],
  staticInput: [
    { id: "icon-20", component: "icon", w: 60, h: 20, props: { icon: "rocket" } },
    { id: "icon-28", component: "icon", w: 60, h: 28, props: { icon: "rocket" } },
    { id: "icon-40", component: "icon", w: 60, h: 40, props: { icon: "rocket" } },
    { id: "icon-56", component: "icon", w: 60, h: 56, props: { icon: "rocket" } },
    { id: "icon-72", component: "icon", w: 60, h: 72, props: { icon: "rocket" } },
    { id: "icon-100", component: "icon", w: 60, h: 100, props: { icon: "rocket" } },
    { id: "icon-128", component: "icon", w: 60, h: 128, props: { icon: "rocket" } },
    { id: "icon-bad", component: "icon", w: 60, h: 56, props: { icon: "not-a-real-icon" } },
    { id: "line-h", component: "line", w: 180, h: 24, props: { color: "Base", strength: 0.5 } },
    { id: "line-v", component: "line", w: 24, h: 180, props: { color: "Accent1", strength: 0.8 } },
    { id: "line-border", component: "line", w: 180, h: 24, props: { color: "Base", strength: 1, outerBorder: true } },
    { id: "placeholder-unknown", component: "placeholder", w: 190, h: 56, props: { kind: "unknown", identifier: "turret_heatmap" } },
    { id: "placeholder-invalid", component: "placeholder", w: 190, h: 56, props: { kind: "invalid", identifier: "color_range" } },
    { id: "placeholder-narrow", component: "placeholder", w: 64, h: 40, props: { kind: "unknown", identifier: "turret_heatmap" } },
    { id: "tap-h-20", component: "tap", w: 180, h: 20, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-h-28", component: "tap", w: 180, h: 28, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-h-40", component: "tap", w: 180, h: 40, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-h-56", component: "tap", w: 220, h: 56, props: { label: "锁定目标 gjy", icon: "crosshair" } },
    { id: "tap-h-72", component: "tap", w: 240, h: 72, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-h-100", component: "tap", w: 260, h: 100, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-h-128", component: "tap", w: 280, h: 128, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-long", component: "tap", w: 140, h: 56, props: { label: "这是一个非常非常长的按钮主文本需要换行或截断处理", icon: "crosshair" } },
    { id: "tap-disabled", component: "tap", w: 220, h: 56, props: { label: "禁用按钮", icon: "crosshair", disabled: true } },
    { id: "tap-sending", component: "tap", w: 220, h: 56, props: { label: "发送中", icon: "crosshair", sending: true } },
    { id: "tap-success", component: "tap", w: 220, h: 56, props: { label: "成功", icon: "crosshair", result: "success" } },
    { id: "tap-failed", component: "tap", w: 220, h: 56, props: { label: "失败", icon: "crosshair", result: "error" } },
    { id: "tap-unknown", component: "tap", w: 220, h: 56, props: { label: "未知", icon: "crosshair", result: "unknown" } },
    { id: "hold-h", component: "hold", w: 220, h: 56, props: { label: "投放干扰弹", icon: "rocket" } },
    { id: "hold-h-small", component: "hold", w: 140, h: 28, props: { label: "干扰弹", icon: "rocket" } },
    { id: "timed-h", component: "timed_hold", w: 220, h: 56, props: { label: "引擎预热", icon: "refresh-cw", holdMs: 2000 } },
    { id: "confirm-h", component: "confirm", w: 220, h: 56, props: { label: "紧急脱离", icon: "triangle-exclamation-point", confirmWindowMs: 3000 } },
    { id: "confirm-v", component: "confirm", w: 72, h: 120, props: { label: "紧急脱离", icon: "triangle-exclamation-point" } },
    { id: "tap-v-40", component: "tap", w: 40, h: 140, props: { label: "锁定", icon: "crosshair" } },
    { id: "tap-v-52", component: "tap", w: 52, h: 140, props: { label: "锁定", icon: "crosshair" } },
    { id: "tap-v-60", component: "tap", w: 60, h: 140, props: { label: "锁定", icon: "crosshair" } },
    { id: "tap-v-68", component: "tap", w: 68, h: 140, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-v-80", component: "tap", w: 80, h: 160, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-v-92", component: "tap", w: 92, h: 160, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "tap-v-104", component: "tap", w: 104, h: 180, props: { label: "锁定目标", icon: "crosshair" } },
    { id: "hold-v", component: "hold", w: 72, h: 120, props: { label: "干扰弹", icon: "rocket" } },
    { id: "switch-off", component: "switch", w: 220, h: 56, props: { label: "外部灯", state: "off" } },
    { id: "switch-on", component: "switch", w: 220, h: 56, props: { label: "外部灯", state: "on", color: "Base" } },
    { id: "switch-opening", component: "switch", w: 220, h: 56, props: { label: "起落架", state: "opening" } },
    { id: "switch-closing", component: "switch", w: 220, h: 56, props: { label: "起落架", state: "closing" } },
    { id: "switch-v", component: "switch", w: 72, h: 120, props: { label: "护盾", state: "on" } },
    { id: "switch-disabled", component: "switch", w: 220, h: 56, props: { label: "外部灯", state: "off", disabled: true } },
    { id: "switch-long", component: "switch", w: 120, h: 40, props: { label: "这是一个较长的开关标签会被处理", state: "on" } },
  ],
  notices: [
    { id: "notice-rate", component: "notice", w: 320, h: 56, props: { scene: "rate_limit" } },
    { id: "notice-unknown", component: "notice", w: 320, h: 56, props: { scene: "result_unknown" } },
    { id: "notice-failed", component: "notice", w: 320, h: 56, props: { scene: "send_failed" } },
    { id: "notice-permission", component: "notice", w: 320, h: 56, props: { scene: "unavailable", reason: "permission" } },
    { id: "notice-telemetry", component: "notice", w: 320, h: 56, props: { scene: "unavailable", reason: "connection" } },
    { id: "notice-state", component: "notice", w: 320, h: 56, props: { scene: "unavailable", reason: "state" } },
  ],
  tierBoundaries: [
    { id: "tb-title-43", component: "title", w: 190, h: 43, props: { text: "43" }, expectTier: "small" },
    { id: "tb-title-44", component: "title", w: 190, h: 44, props: { text: "44" }, expectTier: "standard" },
    { id: "tb-title-59", component: "title", w: 190, h: 59, props: { text: "59" }, expectTier: "standard" },
    { id: "tb-title-60", component: "title", w: 190, h: 60, props: { text: "60" }, expectTier: "large" },
    { id: "tb-title-79", component: "title", w: 190, h: 79, props: { text: "79" }, expectTier: "large" },
    { id: "tb-title-80", component: "title", w: 190, h: 80, props: { text: "80" }, expectTier: "xlarge" },
    { id: "tb-title-119", component: "title", w: 190, h: 119, props: { text: "119" }, expectTier: "xlarge" },
    { id: "tb-title-120", component: "title", w: 190, h: 120, props: { text: "120" }, expectTier: "display" },
    { id: "tb-value-43", component: "value", w: 150, h: 43, props: { label: "值", value: 1 }, expectTier: "small" },
    { id: "tb-value-44", component: "value", w: 150, h: 44, props: { label: "值", value: 1 }, expectTier: "standard" },
    { id: "tb-value-59", component: "value", w: 150, h: 59, props: { label: "值", value: 1 }, expectTier: "standard" },
    { id: "tb-value-60", component: "value", w: 150, h: 60, props: { label: "值", value: 1 }, expectTier: "large" },
    { id: "tb-value-79", component: "value", w: 150, h: 79, props: { label: "值", value: 1 }, expectTier: "large" },
    { id: "tb-value-80", component: "value", w: 150, h: 80, props: { label: "值", value: 1 }, expectTier: "xlarge" },
    { id: "tb-bar-43", component: "progress_bar", w: 150, h: 43, props: { label: "值", value: 0.5 }, expectTier: "small" },
    { id: "tb-bar-44", component: "progress_bar", w: 150, h: 44, props: { label: "值", value: 0.5 }, expectTier: "standard" },
    { id: "tb-bar-60", component: "progress_bar", w: 150, h: 60, props: { label: "值", value: 0.5 }, expectTier: "large" },
    { id: "tb-bar-80", component: "progress_bar", w: 150, h: 80, props: { label: "值", value: 0.5 }, expectTier: "xlarge" },
    { id: "tb-circle-43", component: "progress_circle", w: 43, h: 43, props: { value: 0.5 }, expectTier: "small" },
    { id: "tb-circle-44", component: "progress_circle", w: 44, h: 44, props: { value: 0.5 }, expectTier: "standard" },
    { id: "tb-circle-60", component: "progress_circle", w: 60, h: 60, props: { value: 0.5 }, expectTier: "large" },
    { id: "tb-circle-80", component: "progress_circle", w: 80, h: 80, props: { value: 0.5 }, expectTier: "xlarge" },
    { id: "tb-icon-23", component: "icon", w: 60, h: 23, props: { icon: "circle" }, expectTier: "micro" },
    { id: "tb-icon-24", component: "icon", w: 60, h: 24, props: { icon: "circle" }, expectTier: "compact" },
    { id: "tb-icon-31", component: "icon", w: 60, h: 31, props: { icon: "circle" }, expectTier: "compact" },
    { id: "tb-icon-32", component: "icon", w: 60, h: 32, props: { icon: "circle" }, expectTier: "small" },
    { id: "tb-icon-43", component: "icon", w: 60, h: 43, props: { icon: "circle" }, expectTier: "small" },
    { id: "tb-icon-44", component: "icon", w: 60, h: 44, props: { icon: "circle" }, expectTier: "standard" },
    { id: "tb-icon-59", component: "icon", w: 60, h: 59, props: { icon: "circle" }, expectTier: "standard" },
    { id: "tb-icon-60", component: "icon", w: 60, h: 60, props: { icon: "circle" }, expectTier: "large" },
    { id: "tb-icon-79", component: "icon", w: 60, h: 79, props: { icon: "circle" }, expectTier: "large" },
    { id: "tb-icon-80", component: "icon", w: 60, h: 80, props: { icon: "circle" }, expectTier: "xlarge" },
    { id: "tb-icon-119", component: "icon", w: 60, h: 119, props: { icon: "circle" }, expectTier: "xlarge" },
    { id: "tb-icon-120", component: "icon", w: 60, h: 120, props: { icon: "circle" }, expectTier: "display" },
    { id: "tb-tap-43", component: "tap", w: 180, h: 43, props: { label: "按" }, expectTier: "small" },
    { id: "tb-tap-44", component: "tap", w: 180, h: 44, props: { label: "按" }, expectTier: "standard" },
    { id: "tb-tap-border-44", component: "tap", w: 180, h: 44, props: { label: "按", outerBorder: true }, expectTier: "standard" },
    { id: "tb-tap-v-47", component: "tap", w: 47, h: 140, props: { label: "按" }, expectTier: "micro" },
    { id: "tb-tap-v-48", component: "tap", w: 48, h: 140, props: { label: "按" }, expectTier: "compact" },
    { id: "tb-tap-v-63", component: "tap", w: 63, h: 140, props: { label: "按" }, expectTier: "small" },
    { id: "tb-tap-v-64", component: "tap", w: 64, h: 140, props: { label: "按" }, expectTier: "standard" },
    { id: "tb-lamp-43", component: "lamp", w: 150, h: 43, props: { text: "灯", hint: "开" }, expectTier: "small" },
    { id: "tb-lamp-44", component: "lamp", w: 150, h: 44, props: { text: "灯", hint: "开" }, expectTier: "standard" },
    { id: "tb-lamp-60", component: "lamp", w: 150, h: 60, props: { text: "灯", hint: "开" }, expectTier: "large" },
    { id: "tb-lamp-80", component: "lamp", w: 150, h: 80, props: { text: "灯", hint: "开" }, expectTier: "xlarge" },
    { id: "tb-text-43", component: "text", w: 150, h: 43, props: { text: "文" }, expectTier: "small" },
    { id: "tb-text-44", component: "text", w: 150, h: 44, props: { text: "文" }, expectTier: "standard" },
    { id: "tb-text-60", component: "text", w: 150, h: 60, props: { text: "文" }, expectTier: "large" },
    { id: "tb-text-80", component: "text", w: 150, h: 80, props: { text: "文" }, expectTier: "xlarge" },
  ],
};

const COMPONENTS: Record<string, Component> = {
  placeholder: UiPlaceholder,
  tap: UiTap,
  hold: UiHold,
  timed_hold: UiTimedHold,
  confirm: UiConfirm,
  switch: UiSwitch,
  notice: UiNotice,
};

const READ_ONLY_KEYS: Readonly<Record<string, ComponentKey>> = {
  title: "title@1",
  text: "text@1",
  value: "value@1",
  lamp: "lamp@1",
  progress_bar: "progress_bar@1",
  progress_segmented: "progress_segmented@1",
  progress_fill: "progress_fill@1",
  progress_circle: "progress_circle@1",
  progress_circle_segmented: "progress_circle_segmented@1",
  trace: "trace@1",
  icon: "icon@1",
  line: "line@1",
};

function matrixComponent(item: MatrixCase): Component | undefined {
  const key = READ_ONLY_KEYS[item.component];
  if (key !== undefined && key in DEFAULT_VIEWS) {
    return DEFAULT_VIEWS[key as keyof typeof DEFAULT_VIEWS] as Component;
  }
  return COMPONENTS[item.component];
}

function matrixProps(item: MatrixCase): Record<string, unknown> {
  const raw = item.props;
  switch (item.component) {
    case "title":
      return { model: makeTitleModel(raw as Parameters<typeof makeTitleModel>[0]) };
    case "text":
      return { model: makeTextModel(raw as Parameters<typeof makeTextModel>[0]) };
    case "icon":
      return { model: makeIconModel(raw as Parameters<typeof makeIconModel>[0]) };
    case "line":
      return { model: makeLineModel(raw as Parameters<typeof makeLineModel>[0]) };
    case "value":
      return { model: makeValueModel(raw as Parameters<typeof makeValueModel>[0]) };
    case "lamp":
      return { model: makeLampModel(raw as Parameters<typeof makeLampModel>[0]) };
    case "progress_bar":
      return { model: makeProgressBarModel(raw as Parameters<typeof makeProgressBarModel>[0]) };
    case "progress_segmented":
      return {
        model: makeProgressSegmentedModel(raw as Parameters<typeof makeProgressSegmentedModel>[0]),
      };
    case "progress_fill":
      return { model: makeProgressFillModel(raw as Parameters<typeof makeProgressFillModel>[0]) };
    case "progress_circle":
      return {
        model: makeProgressCircleModel(raw as Parameters<typeof makeProgressCircleModel>[0]),
      };
    case "progress_circle_segmented":
      return {
        model: makeProgressCircleSegmentedModel(
          raw as Parameters<typeof makeProgressCircleSegmentedModel>[0],
        ),
      };
    case "trace":
      return { model: makeTraceModel(raw as Parameters<typeof makeTraceModel>[0]) };
    default:
      return raw;
  }
}

const querySuite = new URLSearchParams(window.location.search).get("suite");
const isInteractive = querySuite === "interactive";
const isOrientationProbe = querySuite === "orientationProbe";
const activeSuites = computed(() => {
  if (isInteractive || isOrientationProbe) return [];
  if (querySuite && SUITES[querySuite]) return [querySuite];
  return Object.keys(SUITES);
});

const probeResults = computed(() =>
  ORIENTATION_PROBE_CASES.map((item) => ({
    ...item,
    result: analyzeButtonOrientations(item),
  })),
);

const labResult = ref<"success" | "error" | "unknown" | null>(null);
const labSending = ref(false);
const labWindowMs = ref(600);

function casesOf(name: string): MatrixCase[] {
  return SUITES[name] ?? [];
}
</script>

<template>
  <div class="matrix" :style="themeStyle">
    <header class="matrix__header">
      <h1>sc-remote · UI 样式测试矩阵</h1>
      <p>测试专用页面，精确像素尺寸渲染全部通用组件、占位与弹框。</p>
    </header>
    <section v-if="isInteractive" class="matrix__suite" data-suite="interactive">
      <h2>interactive</h2>
      <div class="matrix__controls">
        <button type="button" data-lab-result="success" @click="labResult = 'success'">结果 success</button>
        <button type="button" data-lab-result="error" @click="labResult = 'error'">结果 error</button>
        <button type="button" data-lab-result="unknown" @click="labResult = 'unknown'">结果 unknown</button>
        <button type="button" data-lab-result="clear" @click="labResult = null">结果清除</button>
        <button type="button" data-lab-sending="true" @click="labSending = true">发送中</button>
        <button type="button" data-lab-sending="false" @click="labSending = false">发送结束</button>
      </div>
      <div class="matrix__grid">
        <div class="matrix-case" data-case="lab-result" data-component="tap" data-w="220" data-h="56">
          <div class="matrix-frame" style="width: 220px; height: 56px">
            <UiTap label="结果反馈" icon="crosshair" :sending="labSending" :result="labResult" />
          </div>
          <code>lab-result · result / sending</code>
        </div>
        <div class="matrix-case" data-case="lab-confirm-short" data-component="confirm" data-w="220" data-h="56">
          <div class="matrix-frame" style="width: 220px; height: 56px">
            <UiConfirm label="超时取消" icon="triangle-exclamation-point" :confirm-window-ms="labWindowMs" />
          </div>
          <code>lab-confirm-short · {{ labWindowMs }}ms</code>
        </div>
      </div>
    </section>
    <section v-if="isOrientationProbe" class="matrix__suite" data-suite="orientationProbe">
      <h2>orientationProbe · 纵向布局按钮：竖排文本试排对照</h2>
      <p class="matrix__probe-hint">
        仅评估 auto 判定为纵向布局的按钮（两列均为纵向布局）：左侧是当前横向文本换行，右侧是测试模拟的竖排文本排布（不修改生产逻辑）。竖排文本若需要多列换行则不算更优，只有单列放得下且字号更大才计入。
      </p>
      <div class="matrix__grid">
        <div
          v-for="item in probeResults"
          :key="item.id"
          class="matrix-case orientation-probe"
          :data-case="item.id"
          :data-component="item.component ?? 'tap'"
          :data-kind="item.kind ?? 'normal'"
          :data-w="item.width"
          :data-h="item.height"
          :data-auto-orientation="item.result.auto.orientation"
          :data-auto-tier="item.result.auto.tier"
          :data-auto-font-size="item.result.auto.fontSize"
          :data-auto-truncated="String(item.result.auto.truncated)"
          :data-current-vertical-tier="item.result.currentVertical.tier"
          :data-current-vertical-font-size="item.result.currentVertical.fontSize"
          :data-current-vertical-truncated="String(item.result.currentVertical.truncated)"
          :data-current-vertical-icon-visible="String(item.result.currentVertical.iconVisible)"
          :data-vertical-text-tier="item.result.verticalText.tier"
          :data-vertical-text-font-size="item.result.verticalText.fontSize"
          :data-vertical-text-truncated="String(item.result.verticalText.truncated)"
          :data-vertical-text-icon-visible="String(item.result.verticalText.iconVisible)"
          :data-vertical-text-sub-visible="String(item.result.verticalText.subVisible)"
          :data-vertical-text-columns="item.result.verticalText.columns"
          :data-vertical-text-single-column="String(item.result.singleColumn)"
          :data-vertical-text-better="String(item.result.verticalTextBetter)"
          :data-fixes-truncation="String(item.result.fixesTruncation)"
        >
          <div class="matrix__probe-row">
            <div class="matrix__probe-card probe-card--current">
              <div class="matrix-frame" :style="{ width: `${item.width}px`, height: `${item.height}px` }">
                <UiSwitch
                  v-if="item.component === 'switch'"
                  :label="item.label"
                  state="on"
                  orientation="vertical"
                />
                <UiHold
                  v-else-if="item.component === 'hold'"
                  :label="item.label"
                  icon="circle"
                  orientation="vertical"
                />
                <UiTimedHold
                  v-else-if="item.component === 'timed_hold'"
                  :label="item.label"
                  icon="circle"
                  orientation="vertical"
                />
                <UiConfirm
                  v-else-if="item.component === 'confirm'"
                  :label="item.label"
                  icon="circle"
                  orientation="vertical"
                />
                <UiTap v-else :label="item.label" icon="circle" orientation="vertical" />
              </div>
              <code>
                当前纵向（横排文本）{{ item.result.currentVertical.tier }} ·
                {{ item.result.currentVertical.fontSize }}px ·
                {{ item.result.currentVertical.truncated ? "截断" : "放得下" }}
              </code>
            </div>
            <div class="matrix__probe-card probe-card--vertical-text">
              <div
                class="probe-vtext"
                :class="{ 'probe-vtext--switch': item.kind === 'switch' }"
                :style="{
                  width: `${item.width}px`,
                  height: `${item.height}px`,
                  padding: `${item.result.verticalText.padX}px`,
                  '--probe-vtext-fs': `${item.result.verticalText.fontSize}px`,
                  '--probe-vtext-sub-fs': `${item.result.verticalText.subFont}px`,
                }"
              >
                <div
                  v-if="item.result.verticalText.iconVisible"
                  class="probe-vtext__icon"
                  :style="{ marginBottom: `${item.result.verticalText.iconGap}px` }"
                >
                  <UiIcon name="circle" :size="item.result.verticalText.iconSize" />
                </div>
                <div class="probe-vtext__main">
                  <span class="probe-vtext__label">{{ item.label }}</span>
                </div>
                <span
                  v-if="item.result.verticalText.subVisible && item.sub"
                  class="probe-vtext__sub"
                >{{ item.sub }}</span>
              </div>
              <code>
                纵向（竖排文本模拟）{{ item.result.verticalText.tier }} ·
                {{ item.result.verticalText.fontSize }}px · 列数 {{ item.result.verticalText.columns }}
                （{{ item.result.singleColumn ? "单列" : "多列不算更优" }}） ·
                {{ item.result.verticalText.truncated ? "截断" : "放得下" }}
              </code>
            </div>
          </div>
          <code>
            {{ item.id }} · {{ item.component ?? "tap" }} · {{ item.label }} · {{ item.width }}×{{ item.height }} ·
            当前 auto: {{ item.result.auto.orientation }} {{ item.result.auto.tier }}
            {{ item.result.auto.fontSize }}px ·
            竖排更优={{ item.result.verticalTextBetter ? "是" : "否" }} · 修复截断={{ item.result.fixesTruncation ? "是" : "否" }}
          </code>
        </div>
      </div>
    </section>
    <section v-for="suite in activeSuites" :key="suite" class="matrix__suite" :data-suite="suite">
      <h2>{{ suite }}</h2>
      <div class="matrix__grid">
        <div
          v-for="item in casesOf(suite)"
          :key="item.id"
          class="matrix-case"
          :data-case="item.id"
          :data-component="item.component"
          :data-w="item.w"
          :data-h="item.h"
          :data-expect-tier="item.expectTier"
        >
          <div class="matrix-frame" :style="{ width: `${item.w}px`, height: `${item.h}px` }">
            <component :is="matrixComponent(item)" v-bind="matrixProps(item)" />
          </div>
          <code>{{ item.id }} · {{ item.w }}×{{ item.h }}</code>
        </div>
      </div>
    </section>
  </div>
</template>

<style>
html,
body {
  margin: 0;
  background: #080808;
}
</style>

<style scoped>
.matrix {
  min-height: 100vh;
  padding: 24px;
  box-sizing: border-box;
  background: var(--sc-background);
  color: var(--sc-bright);
  font-family: Inter, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}

.matrix__header h1 {
  margin: 0 0 6px;
  font-size: 20px;
}

.matrix__header p {
  margin: 0 0 18px;
  color: color-mix(in srgb, var(--sc-bright) 65%, var(--sc-background));
  font-size: 13px;
}

.matrix__suite {
  margin-bottom: 22px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--sc-base) 25%, var(--sc-background) 75%);
}

.matrix__suite h2 {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 600;
}

.matrix__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 22px 26px;
  align-items: flex-end;
}

.matrix__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.matrix__probe-hint {
  margin: 0 0 14px;
  color: color-mix(in srgb, var(--sc-bright) 65%, var(--sc-background));
  font-size: 12px;
}

.matrix__probe-row {
  display: flex;
  gap: 14px;
  align-items: flex-end;
}

.matrix__probe-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.probe-vtext {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  border: 1px solid color-mix(in srgb, var(--sc-base) 50%, var(--sc-background));
  border-bottom: 4px solid var(--sc-base);
  background: color-mix(in srgb, var(--sc-base) 20%, var(--sc-background));
  color: var(--sc-base);
  overflow: hidden;
}

.probe-vtext--switch {
  border-left: 4px solid var(--sc-positive);
}

.probe-vtext__icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
}

.probe-vtext__main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  min-height: 0;
  overflow: hidden;
}

.probe-vtext__label {
  height: 100%;
  max-width: 100%;
  color: var(--sc-bright);
  font-size: var(--probe-vtext-fs);
  font-weight: 700;
  line-height: 1.1;
  writing-mode: vertical-rl;
  text-orientation: upright;
  letter-spacing: 0;
  text-align: center;
  overflow: hidden;
}

.probe-vtext__sub {
  flex: none;
  margin-top: 8px;
  color: color-mix(in srgb, var(--sc-base) 80%, var(--sc-background));
  font-size: var(--probe-vtext-sub-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.probe-vtext--switch .probe-vtext__sub {
  color: color-mix(in srgb, var(--sc-positive) 80%, var(--sc-background));
}

.matrix-case {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.matrix-frame {
  flex: none;
}

.matrix-case code {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  color: color-mix(in srgb, var(--sc-bright) 60%, var(--sc-background));
}
</style>
