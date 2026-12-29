// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import PresetRenderer from "../src/components/PresetRenderer.vue";
import {
  getComponent,
  listComponents,
  listCustomComponents,
  registerComponent,
  resolveComponent,
  unregisterComponent,
  validateComponentConfig,
} from "../src/components/registry";
import type { JsonObject } from "../src/contracts";
import { registerExampleComponents } from "../src/examples/speedKmh";
import { validatePreset } from "../src/presets/schema";
import type { Preset } from "../src/presets/types";

function readContract(relative: string): JsonObject {
  const path = resolve(process.cwd(), "..", "contracts", relative);
  return JSON.parse(readFileSync(path, "utf8")) as JsonObject;
}

afterEach(() => {
  unregisterComponent("temp_widget", 1);
  unregisterComponent("speed_kmh", 1);
});

describe("开发者代码级扩展组件示例", () => {
  it("示例预设通过通用预设校验（走未知组件分支）且路径有效", () => {
    const raw = readContract("presets/v1/examples/custom-component.json");
    const result = validatePreset(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.diagnostics.filter((item) => item.severity === "warning")).toEqual([]);
    const custom = result.preset.components.find((item) => item.id === "speed-kmh");
    expect(custom?.component).toBe("speed_kmh");
    expect(validatePreset(result.preset).ok).toBe(true);
  });

  it("注册后使用与内置组件相同的解析与配置校验规则", () => {
    const builtinIds = listComponents().map((manifest) => manifest.id);
    registerExampleComponents();
    registerExampleComponents();
    expect(listComponents().map((manifest) => manifest.id)).toEqual(builtinIds);
    expect(listCustomComponents().map((manifest) => manifest.id)).toEqual(["speed_kmh"]);
    expect(getComponent("speed_kmh", 1)?.title).toBe("速度（km/h）");

    const ok = resolveComponent("speed_kmh", 1, { label: "速度", precision: 1 }, {
      path: "vehicle.flight.instruments.speed",
    });
    expect(ok.kind).toBe("ok");
    if (ok.kind === "ok") {
      expect(validateComponentConfig(ok.manifest, { unknown: true })).not.toEqual([]);
    }
    expect(
      resolveComponent("speed_kmh", 1, { unknown: true }, { path: "vehicle.flight.instruments.speed" })
        .kind,
    ).toBe("invalid_config");
    expect(resolveComponent("speed_kmh", 1, {}, undefined).kind).toBe("invalid_config");
    expect(
      resolveComponent(
        "speed_kmh",
        1,
        {},
        { path: "vehicle.flight.instruments.speed" },
        { action_name: "v_lights" },
      ).kind,
    ).toBe("invalid_config");

    expect(() =>
      registerComponent({
        id: "value",
        version: 1,
        title: "覆盖",
        component: defineComponent({ render: () => h("div") }),
        kind: "display",
        supports_action: false,
      }),
    ).toThrowError(/内置组件/);
    expect(() =>
      registerComponent({
        id: "speed_kmh",
        version: 1,
        title: "重复",
        component: defineComponent({ render: () => h("div") }),
        kind: "display",
        supports_action: false,
      }),
    ).toThrowError(/已注册/);
  });

  it("渲染器把标准属性传给扩展组件并显示换算结果", () => {
    registerExampleComponents();
    const snapshot = readContract("v2/examples/snapshot.json");
    const raw = readContract("presets/v1/examples/custom-component.json");
    const validated = validatePreset(raw);
    if (!validated.ok) throw new Error(validated.errors.join("; "));
    const preset = validated.preset;

    const wrapper = mount(PresetRenderer, {
      props: { preset, state: snapshot.state as JsonObject },
    });
    expect(wrapper.text()).toContain("速度");
    expect(wrapper.text()).toContain("555.5");
    expect(wrapper.text()).toContain("km/h");
    expect(wrapper.text()).toContain("154.3");
    expect(wrapper.text()).toContain("m/s");

    const missing = mount(PresetRenderer, { props: { preset, state: null } });
    expect(missing.text()).toContain("--");
  });

  it("未注册扩展组件显示未知组件占位，非法配置显示非法占位", () => {
    const layout = { type: "grid" as const, columns: 12, rows: 4, cell_size: 64 };
    const style = { border: false, background: true };
    const preset: Preset = {
      schema_version: 1,
      name: "临时扩展",
      style,
      layout,
      components: [
        {
          id: "temp",
          component: "temp_widget",
          component_version: 1,
          placement: { x: 0, y: 0, w: 4, h: 2 },
          config: { text: "原文" },
          binding: { path: "game.state" },
        },
      ],
    };
    const missing = mount(PresetRenderer, { props: { preset, state: null } });
    expect(missing.text()).toContain("未知组件：temp_widget@1");

    registerComponent({
      id: "temp_widget",
      version: 1,
      title: "临时扩展",
      component: defineComponent({
        props: ["config", "binding", "action", "state", "instanceId", "showBackground", "outerBorder"],
        render() {
          return h("span", { class: "temp-widget" }, String(this.config.text));
        },
      }),
      kind: "display",
      supports_action: false,
      configSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    });

    const rendered = mount(PresetRenderer, { props: { preset, state: null } });
    expect(rendered.find(".temp-widget").text()).toBe("原文");

    const broken: Preset = {
      ...preset,
      components: [{ ...preset.components[0]!, config: { text: 1 } }],
    };
    const invalid = mount(PresetRenderer, { props: { preset: broken, state: null } });
    expect(invalid.text()).toContain("配置无效：");
  });
});
