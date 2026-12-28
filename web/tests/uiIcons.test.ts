// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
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

  it("非法或不存在名称回退 shield", () => {
    expect(resolveLucideIconName("rocket")).toBe("rocket");
    expect(resolveLucideIconName("not-a-real-icon")).toBe("shield");
    expect(resolveLucideIconName("Bad Name")).toBe("shield");
    expect(resolveLucideIconName(undefined)).toBe("shield");
  });

  it("按名加载独立图标模块，非法名称加载 shield 且结果缓存", async () => {
    __resetLucideIconCacheForTests();
    const shield = await loadLucideIcon("shield");
    const fallback = await loadLucideIcon("not-a-real-icon");
    expect(fallback).toBe(shield);
    expect(await loadLucideIcon("shield")).toBe(shield);

    const rocket = await loadLucideIcon("rocket");
    expect(rocket).not.toBe(shield);
  });

  it("UiIcon 渲染 Lucide SVG 并按 size 设置边长，非法名称标记回退", async () => {
    const wrapper = mount(UiIcon, { props: { name: "rocket", size: 24 } });
    expect(wrapper.attributes("data-icon")).toBe("rocket");
    expect(wrapper.attributes("style")).toContain("width: 24px");
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();
    expect(wrapper.find("svg").exists()).toBe(true);
    expect(wrapper.find("svg").attributes("width")).toBe("24");

    const invalid = mount(UiIcon, { props: { name: "not-a-real-icon" } });
    expect(invalid.attributes("data-icon")).toBe("shield");

    const labelled = mount(UiIcon, { props: { name: "shield", label: "护盾" } });
    expect(labelled.attributes("role")).toBe("img");
    expect(labelled.attributes("aria-label")).toBe("护盾");
  });
});
