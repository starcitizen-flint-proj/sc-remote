import { describe, expect, it } from "vitest";

import {
  matchCondition,
  resolveInputBinding,
  resolveLampBinding,
  resolveNumberBinding,
  resolveStringBinding,
  resolveSwitchBinding,
} from "../src/presets/binding";

const availabilityState = (enabled: boolean, active: boolean) => ({
  vehicle: { flight: { settings: { ifcs_coupled: { enabled, active } } } },
});

const splitSwitchBinding = {
  path: "vehicle.flight.settings.ifcs_coupled.active",
  cases: [
    { match: { eq: true }, state: "on" },
    { match: { eq: false }, state: "off" },
  ],
  default: { state: "off" },
  enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
  enabled_cases: [
    { match: { eq: true }, enabled: true },
    { match: { eq: false }, enabled: false },
  ],
};

describe("条件匹配", () => {
  it("eq / in / gte / lte 多键 AND", () => {
    expect(matchCondition(true, { eq: true })).toBe(true);
    expect(matchCondition("A", { in: ["A", "B"] })).toBe(true);
    expect(matchCondition(5, { gte: 5, lte: 10 })).toBe(true);
    expect(matchCondition(11, { gte: 5, lte: 10 })).toBe(false);
    expect(matchCondition(undefined, { eq: true })).toBe(false);
  });
});

describe("switch 绑定解析", () => {
  it("Availability 四态：enabled 与 active 独立判定", () => {
    expect(resolveSwitchBinding(availabilityState(true, true), splitSwitchBinding)).toEqual({
      state: "on",
      enabled: true,
    });
    expect(resolveSwitchBinding(availabilityState(true, false), splitSwitchBinding)).toEqual({
      state: "off",
      enabled: true,
    });
    expect(resolveSwitchBinding(availabilityState(false, true), splitSwitchBinding)).toEqual({
      state: "on",
      enabled: false,
    });
    expect(resolveSwitchBinding(availabilityState(false, false), splitSwitchBinding)).toEqual({
      state: "off",
      enabled: false,
    });
  });

  it("拆分模式路径缺失/STALE 走 default 并强制禁用，enabled_path 异常只禁用", () => {
    expect(resolveSwitchBinding({}, splitSwitchBinding)).toEqual({
      state: "off",
      enabled: false,
    });
    const stale = {
      frame: { stale: true },
      ...availabilityState(true, true),
    };
    expect(resolveSwitchBinding(stale, splitSwitchBinding)).toEqual({
      state: "off",
      enabled: false,
    });
    const missingEnabled = {
      vehicle: { flight: { settings: { ifcs_coupled: { active: true } } } },
    };
    expect(resolveSwitchBinding(missingEnabled, splitSwitchBinding)).toEqual({
      state: "on",
      enabled: false,
    });
    const invalidType = {
      vehicle: { flight: { settings: { ifcs_coupled: { enabled: "yes", active: true } } } },
    };
    expect(resolveSwitchBinding(invalidType, splitSwitchBinding)).toEqual({
      state: "on",
      enabled: false,
    });
  });

  it("enabled_path 留空时不做额外可用性限制，主状态有效即可用", () => {
    const blankBinding = { ...splitSwitchBinding, enabled_path: "", enabled_cases: [] };
    expect(resolveSwitchBinding(availabilityState(false, true), blankBinding)).toEqual({
      state: "on",
      enabled: true,
    });
    expect(resolveSwitchBinding(availabilityState(false, false), blankBinding)).toEqual({
      state: "off",
      enabled: true,
    });
    expect(resolveSwitchBinding({}, blankBinding)).toEqual({ state: "off", enabled: false });
    const stale = { frame: { stale: true }, ...availabilityState(true, true) };
    expect(resolveSwitchBinding(stale, blankBinding)).toEqual({ state: "off", enabled: false });
  });

  it("单路径模式保持原有 case/default enabled 语义", () => {
    const binding = {
      path: "vehicle.lights_enabled",
      cases: [
        { match: { eq: true }, state: "on" },
        { match: { eq: false }, state: "off", enabled: false },
      ],
      default: { state: "off", enabled: false },
    };
    expect(resolveSwitchBinding({ vehicle: { lights_enabled: true } }, binding)).toEqual({
      state: "on",
      enabled: true,
    });
    expect(resolveSwitchBinding({ vehicle: { lights_enabled: false } }, binding)).toEqual({
      state: "off",
      enabled: false,
    });
    expect(resolveSwitchBinding(null, binding)).toEqual({ state: "off", enabled: false });
    expect(
      resolveSwitchBinding(
        { vehicle: { lights_enabled: true } },
        { ...binding, cases: [{ match: { eq: "other" }, state: "on" }] },
      ),
    ).toEqual({ state: "off", enabled: false });
  });
});

describe("非 switch 输入组件绑定解析", () => {
  const config = { label: "默认", icon: "circle", color: "Base", orientation: "vertical" };

  it("无绑定直接使用配置并可用；单路径按 case/default", () => {
    expect(resolveInputBinding(null, config, undefined)).toEqual({
      label: "默认",
      icon: "circle",
      color: "Base",
      orientation: "vertical",
      available: true,
    });
    const binding = {
      path: "vehicle.lights_enabled",
      cases: [
        { match: { eq: true }, label: "已开", icon: "lightbulb", color: "Positive" },
        { match: { eq: false }, label: "已关", available: false },
      ],
      default: { label: "未知", color: "Disabled" },
    };
    expect(resolveInputBinding({ vehicle: { lights_enabled: true } }, config, binding)).toEqual({
      label: "已开",
      icon: "lightbulb",
      color: "Positive",
      orientation: "vertical",
      available: true,
    });
    expect(resolveInputBinding({ vehicle: { lights_enabled: false } }, config, binding)).toEqual({
      label: "已关",
      icon: "circle",
      color: "Base",
      orientation: "vertical",
      available: false,
    });
    expect(resolveInputBinding(null, config, binding)).toEqual({
      label: "未知",
      icon: "circle",
      color: "Disabled",
      orientation: "vertical",
      available: false,
    });
  });

  it("可用性拆分与 enabled_cases 独立判定，路径异常强制禁用", () => {
    const binding = {
      path: "vehicle.flight.settings.ifcs_coupled.active",
      cases: [
        { match: { eq: true }, label: "开" },
        { match: { eq: false }, label: "关" },
      ],
      default: { label: "未知" },
      enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
      enabled_cases: [{ match: { eq: true }, enabled: true }],
    };
    expect(
      resolveInputBinding(availabilityState(true, true), config, binding),
    ).toMatchObject({ label: "开", available: true });
    expect(
      resolveInputBinding(availabilityState(true, false), config, binding),
    ).toMatchObject({ label: "关", available: true });
    expect(
      resolveInputBinding(availabilityState(false, true), config, binding),
    ).toMatchObject({ label: "开", available: false });
    expect(
      resolveInputBinding(availabilityState(false, false), config, binding),
    ).toMatchObject({ label: "关", available: false });
    expect(resolveInputBinding({}, config, binding)).toMatchObject({
      label: "未知",
      available: false,
    });
    const stale = { frame: { stale: true }, ...availabilityState(true, true) };
    expect(resolveInputBinding(stale, config, binding)).toMatchObject({
      label: "未知",
      available: false,
    });
    const blankBinding = { ...binding, enabled_path: "", enabled_cases: [] };
    expect(
      resolveInputBinding(availabilityState(false, false), config, blankBinding),
    ).toMatchObject({ label: "关", available: true });
    expect(resolveInputBinding({}, config, blankBinding)).toMatchObject({
      label: "未知",
      available: false,
    });
  });
});

describe("lamp 与简单路径解析", () => {
  it("lamp 条件输出 hint/color 与 default 回退", () => {
    const binding = {
      path: "vehicle.flight.state.is_landed",
      cases: [
        { match: { eq: true }, hint: "已着陆", color: "Positive" },
        { match: { eq: false } },
      ],
      default: { hint: "--", color: "Disabled" },
    };
    expect(
      resolveLampBinding({ vehicle: { flight: { state: { is_landed: true } } } }, {}, binding),
    ).toEqual({ hint: "已着陆", color: "Positive" });
    expect(
      resolveLampBinding({ vehicle: { flight: { state: { is_landed: false } } } }, {}, binding),
    ).toEqual({ hint: "", color: "Disabled" });
    expect(resolveLampBinding(null, {}, binding)).toEqual({ hint: "--", color: "Disabled" });
    const stale = { frame: { stale: true }, vehicle: { flight: { state: { is_landed: true } } } };
    expect(resolveLampBinding(stale, {}, binding)).toEqual({ hint: "--", color: "Disabled" });
    expect(
      resolveLampBinding({ a: true }, { hint: "静态", color: "Positive" }, undefined),
    ).toEqual({ hint: "静态", color: "Positive" });
    const noDefault = {
      path: "a",
      cases: [{ match: { eq: true }, hint: "命中" }],
    };
    expect(resolveLampBinding({ a: true }, {}, noDefault)).toEqual({ hint: "命中", color: "Base" });
    expect(resolveLampBinding({ a: false }, {}, noDefault)).toEqual({ hint: "", color: "Base" });
  });

  it("数值/字符串绑定区分缺失、非数值与 STALE", () => {
    expect(resolveNumberBinding({ a: 12 }, "a")).toEqual({ value: 12, stale: false });
    expect(resolveNumberBinding({ a: "12" }, "a")).toEqual({ value: null, stale: false });
    expect(resolveNumberBinding({ a: 12, frame: { stale: true } }, "a")).toEqual({
      value: 12,
      stale: true,
    });
    expect(resolveStringBinding({ a: "" }, { path: "a" }, "回退")).toBe("");
    expect(resolveStringBinding({ a: 3 }, { path: "a" }, "回退")).toBe("回退");
    expect(resolveStringBinding(null, { path: "a" }, "回退")).toBe("回退");
  });
});
