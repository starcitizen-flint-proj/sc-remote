// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { describe, expect, it } from "vitest";

import ValueFlip from "../pack-sdk/examples/partial-pack/ValueFlip.vue";

describe("partial-pack 示例 value 视图", () => {
  it("在正式宿主缺少 POC 生命周期全局时可正常挂载与卸载", async () => {
    delete (globalThis as { __POC_LIFECYCLE__?: unknown }).__POC_LIFECYCLE__;
    const wrapper = mount(ValueFlip, {
      props: {
        model: {
          label: "速度",
          unit: "m/s",
          valueText: "152.4",
          valid: true,
          stale: false,
          lampColor: null,
          showBackground: true,
          outerBorder: false,
        },
        settings: {
          glow: 0.5,
          accent: "#4aa8ff",
          flipSpeed: 1,
          scanlines: true,
          font: "poc" as const,
        },
        assets: {},
      },
    });
    await nextTick();
    expect(wrapper.find(".poc-value").exists()).toBe(true);
    expect(wrapper.find(".poc-value__label").text()).toBe("速度");
    expect(wrapper.attributes("data-mounted")).toBe("true");
    expect(() => wrapper.unmount()).not.toThrow();
  });
});
