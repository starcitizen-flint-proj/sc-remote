import { describe, expect, it } from "vitest";

import {
  RAIL_ENTER_LEFT_RATIO,
  RAIL_EXIT_LEFT_RATIO,
  resolveRailPlacement,
} from "../src/shell/railPlacement";

describe("常驻栏方向判定", () => {
  it("阈值常量为进入 1.25 / 退出 1.15", () => {
    expect(RAIL_ENTER_LEFT_RATIO).toBe(1.25);
    expect(RAIL_EXIT_LEFT_RATIO).toBe(1.15);
  });

  it("初始方向按进入阈值判定：宽屏左侧、竖屏/窄页面顶部", () => {
    expect(resolveRailPlacement(1600, 900, null)).toBe("left");
    expect(resolveRailPlacement(844, 390, null)).toBe("left");
    expect(resolveRailPlacement(100, 300, null)).toBe("top");
    expect(resolveRailPlacement(100, 100, null)).toBe("top");
    expect(resolveRailPlacement(124, 100, null)).toBe("top");
    expect(resolveRailPlacement(125, 100, null)).toBe("left");
  });

  it("临界区间内保持当前方向（滞回）", () => {
    // 当前左栏，宽高比 1.15~1.25 保持左栏，低于 1.15 才回顶部
    expect(resolveRailPlacement(120, 100, "left")).toBe("left");
    expect(resolveRailPlacement(115, 100, "left")).toBe("left");
    expect(resolveRailPlacement(114, 100, "left")).toBe("top");
    // 当前顶部，宽高比 1.15~1.25 保持顶部，达到 1.25 才进左栏
    expect(resolveRailPlacement(120, 100, "top")).toBe("top");
    expect(resolveRailPlacement(115, 100, "top")).toBe("top");
    expect(resolveRailPlacement(125, 100, "top")).toBe("left");
  });

  it("横竖屏旋转时可来回切换，非法尺寸保持当前方向", () => {
    let placement = resolveRailPlacement(844, 390, null);
    expect(placement).toBe("left");
    placement = resolveRailPlacement(390, 844, placement);
    expect(placement).toBe("top");
    placement = resolveRailPlacement(844, 390, placement);
    expect(placement).toBe("left");
    expect(resolveRailPlacement(0, 0, "left")).toBe("left");
    expect(resolveRailPlacement(0, 0, null)).toBe("top");
  });
});
