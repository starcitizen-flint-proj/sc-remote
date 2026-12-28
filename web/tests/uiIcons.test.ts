// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { UiIcon } from "../src/ui";
import {
  __resetLucideIconCacheForTests,
  hasLucideIcon,
  listLucideIconNames,
  loadLucideIcon,
  normalizeLucideIconName,
  resolveLucideIconName,
} from "../src/ui/icons/lucideLoader";

vi.mock("virtual:lucide-icons", async () => {
  const { h } = await import("vue");
  const make = (label: string) =>
    (props: { size?: number }) =>
      h("svg", { "data-fake": label, width: props.size, height: props.size });
  return { iconEntries: { shield: make("shield"), circle: make("circle"), rocket: make("rocket") } };
});

describe("Lucide 图标按名加载", () => {
  it("规范化名称并校验白名单", () => {
    expect(normalizeLucideIconName("  Rocket ")).toBe("rocket");
    expect(normalizeLucideIconName("bad_name")).toBeNull();
    expect(normalizeLucideIconName(null)).toBeNull();
    expect(hasLucideIcon("shield")).toBe(true);
    expect(hasLucideIcon("rocket")).toBe(true);
    expect(hasLucideIcon("not-a-real-icon")).toBe(false);
    expect(listLucideIconNames().length).toBeGreaterThan(1000);
    expect(listLucideIconNames()).toContain("triangle-exclamation-point");
    expect(listLucideIconNames()).not.toContain("index");
  });

  it("非法或不存在名称回退 circle", () => {
    expect(resolveLucideIconName("rocket")).toBe("rocket");
    expect(resolveLucideIconName("not-a-real-icon")).toBe("circle");
    expect(resolveLucideIconName("Bad Name")).toBe("circle");
    expect(resolveLucideIconName(undefined)).toBe("circle");
  });

  it("按名加载独立图标模块，非法名称加载 circle 且结果缓存", async () => {
    __resetLucideIconCacheForTests();
    const circle = await loadLucideIcon("circle");
    const fallback = await loadLucideIcon("not-a-real-icon");
    expect(fallback).toBe(circle);
    expect(await loadLucideIcon("circle")).toBe(circle);

    const rocket = await loadLucideIcon("rocket");
    expect(rocket).not.toBe(circle);
  });

  it("UiIcon 渲染懒加载图标并按 size 设置边长，非法名称标记回退", async () => {
    const wrapper = mount(UiIcon, { props: { name: "rocket", size: 24 } });
    expect(wrapper.attributes("data-icon")).toBe("rocket");
    expect(wrapper.attributes("style")).toContain("width: 24px");
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();
    expect(wrapper.find('svg[data-fake="rocket"]').exists()).toBe(true);
    expect(wrapper.find("svg").attributes("width")).toBe("24");

    const invalid = mount(UiIcon, { props: { name: "not-a-real-icon" } });
    expect(invalid.attributes("data-icon")).toBe("circle");
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();
    expect(invalid.find('svg[data-fake="circle"]').exists()).toBe(true);

    const labelled = mount(UiIcon, { props: { name: "shield", label: "护盾" } });
    expect(labelled.attributes("role")).toBe("img");
    expect(labelled.attributes("aria-label")).toBe("护盾");
  });
});
