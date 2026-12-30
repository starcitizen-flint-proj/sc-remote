// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";

import PresetRenderer from "../src/components/PresetRenderer.vue";
import { listComponents } from "../src/components/registry";
import type { JsonObject } from "../src/contracts";
import {
  ALL_COMPONENT_KEYS,
  INPUT_COMPONENT_KEYS,
  READ_ONLY_COMPONENT_KEYS,
  type ComponentKey,
} from "../src/packs/api/types";
import {
  buildIconModel,
  buildLampModel,
  buildLineModel,
  buildProgressCircleModel,
  buildProgressCircleSegmentedModel,
  buildProgressFillModel,
  buildProgressBarModel,
  buildProgressSegmentedModel,
  buildTextModel,
  buildTitleModel,
  buildTraceModel,
  buildValueModel,
  makeProgressSegmentedModel,
  makeValueModel,
  type ModelBuildInput,
} from "../src/packs/core/models";
import { ViewResolver } from "../src/packs/core/resolver";
import { defaultViewResolver } from "../src/packs/core/resolver-default";
import { TraceSampler } from "../src/packs/core/trace";
import ViewBoundary from "../src/packs/core/ViewBoundary.vue";
import type { Preset } from "../src/presets/types";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const style = { showBackground: true, outerBorder: false };

function input(config: JsonObject, extra: Partial<ModelBuildInput> = {}): ModelBuildInput {
  return { config, binding: { path: "vehicle.speed" }, state: null, ...style, ...extra };
}

describe("P1 视图解析器与错误边界", () => {
  it("按层顺序查找，缺项回退下一层，找不到返回 null", () => {
    const external = defineComponent({ render: () => h("div", "ext") });
    const builtin = defineComponent({ render: () => h("div", "builtin") });
    const resolver = new ViewResolver([
      { name: "external:demo", views: { "value@1": external } },
      { name: "builtin:default", views: { "value@1": builtin, "title@1": builtin } },
    ]);
    expect(resolver.resolve("value@1")).toEqual({ component: external, layer: "external:demo" });
    expect(resolver.resolve("title@1")).toEqual({ component: builtin, layer: "builtin:default" });
    expect(resolver.resolve("confirm@1")).toBeNull();
    expect(resolver.has("confirm@1")).toBe(false);
  });

  it("默认解析器覆盖全部 17 个组件键", () => {
    for (const key of READ_ONLY_COMPONENT_KEYS) {
      expect(defaultViewResolver.resolve(key)?.layer).toBe("builtin:default");
    }
    for (const key of INPUT_COMPONENT_KEYS) {
      expect(defaultViewResolver.resolve(key)?.layer).toBe("builtin:default");
    }
    expect(ALL_COMPONENT_KEYS).toHaveLength(17);
  });

  it("内置清单只保留语义元数据，不挂 Vue 实现", () => {
    const manifests = listComponents();
    expect(manifests).toHaveLength(17);
    expect(manifests.every((manifest) => manifest.component === undefined)).toBe(true);
  });

  it("视图抛错时隔离到宿主故障占位并发出失败事件", async () => {
    const broken = defineComponent({
      setup() {
        throw new Error("poc view boom");
      },
      render: () => null,
    });
    const wrapper = mount(ViewBoundary, {
      props: { component: broken, model: {}, componentKey: "value@1" },
    });
    await flushPromises();
    expect(wrapper.text()).toContain("组件故障");
    expect(wrapper.text()).toContain("value@1");
    expect(wrapper.emitted("failed")).toEqual([["value@1"]]);
    await wrapper.setProps({
      component: defineComponent({
        props: ["model"],
        render() {
          return h("div", { class: "ok-view" }, (this.model as { label?: string }).label ?? "");
        },
      }),
      model: { label: "恢复" },
    });
    expect(wrapper.find(".ok-view").text()).toBe("恢复");
    expect(wrapper.text()).not.toContain("组件故障");
  });

  it("外部视图失败回退一次内置视图；内置也失败时显示故障占位", async () => {
    const broken = defineComponent({
      setup() {
        throw new Error("external boom");
      },
      render: () => null,
    });
    const builtin = defineComponent({
      props: ["model"],
      render() {
        return h("div", { class: "builtin-fallback" }, (this.model as { label?: string }).label ?? "");
      },
    });
    const fallback = mount(ViewBoundary, {
      props: {
        component: broken,
        model: { label: "回退内容" },
        componentKey: "value@1",
        external: true,
        fallbackComponent: builtin,
        fallbackModel: { label: "回退内容" },
      },
    });
    await flushPromises();
    expect(fallback.find(".builtin-fallback").text()).toBe("回退内容");
    expect(fallback.emitted("failed")).toEqual([["value@1"]]);

    const bothBroken = mount(ViewBoundary, {
      props: {
        component: broken,
        model: {},
        componentKey: "value@1",
        external: true,
        fallbackComponent: broken,
        fallbackModel: {},
      },
    });
    await flushPromises();
    expect(bothBroken.text()).toContain("组件故障");
    expect(bothBroken.text()).toContain("value@1");
  });
});

describe("P1 只读视图模型构造", () => {
  const state: JsonObject = {
    frame: { stale: false },
    vehicle: { speed: 90, lamp: "GAME_STATE_IN_GAME" },
  };

  it("A/B 批：静态组件、数值与状态灯模型", () => {
    expect(
      buildTitleModel(
        input({ content: "备用标题", align: "center", color: "Critical" }, {
          binding: { path: "missing" },
          state,
        }),
      ),
    ).toEqual({
      text: "备用标题",
      align: "center",
      color: "Critical",
      showBackground: true,
      outerBorder: false,
    });
    expect(
      buildTextModel(input({ content: "c", color: "bad", scale: "lock", scroll: "wat" })),
    ).toMatchObject({ text: "c", color: "Bright", scale: "lock", scroll: "auto" });
    expect(buildIconModel(input({ icon: "", color: "Base" }))).toMatchObject({
      icon: "circle",
      color: "Base",
    });
    expect(buildLineModel(input({ color: "Accent1", strength: 0.8 }))).toEqual({
      color: "Accent1",
      strength: 0.8,
      outerBorder: false,
    });
    expect(buildLineModel(input({ strength: 0.3 }))).toMatchObject({ strength: 0.5 });

    const value = buildValueModel(
      input(
        {
          label: "速度",
          unit: "m/s",
          precision: 1,
          multiply: 2,
          warning_lamp: {
            enabled: true,
            ranges: [
              { value: 150, color: "Positive" },
              { value: 300, color: "Critical" },
            ],
          },
        },
        { state: { frame: { stale: false }, vehicle: { speed: 90 } } },
      ),
    );
    expect(value).toMatchObject({
      valueText: "180.0",
      valid: true,
      lampColor: "Positive",
    });
    expect(buildValueModel(input({}, { state: { frame: { stale: true }, vehicle: { speed: 90 } } }))).toMatchObject({
      valueText: "--",
      valid: false,
      stale: true,
      lampColor: null,
    });
    expect(buildValueModel(input({}, { state: null }))).toMatchObject({
      valueText: "--",
      valid: false,
      lampColor: null,
    });

    expect(
      buildLampModel(
        input(
          {
            content: "着陆状态",
            color: "Base",
            default: { hint: "--", color: "Disabled" },
          },
          {
            binding: {
              path: "game.state",
              cases: [{ match: { eq: "GAME_STATE_IN_GAME" }, hint: "飞行中", color: "Moderate" }],
              default: { hint: "--", color: "Disabled" },
            },
            state: { game: { state: "GAME_STATE_IN_GAME" } },
          },
        ),
      ),
    ).toMatchObject({ text: "着陆状态", hint: "飞行中", color: "Moderate" });
  });

  it("C 批：进度条数值、分段权重与区间取色", () => {
    const bar = buildProgressBarModel(
      input(
        {
          label: "氢燃料",
          unit: "%",
          precision: 0,
          multiply: 100,
          min: 0,
          max: 1,
          show_percentage: false,
          color: "Base",
          color_range: [
            { value: 0.5, color: "Positive" },
            { value: 1, color: "Critical" },
          ],
        },
        { state: { frame: { stale: false }, vehicle: { speed: 0.65 } } },
      ),
    );
    expect(bar).toMatchObject({
      numberText: "65",
      valid: true,
      ratio: 0.65,
      progress: 0.65,
      tone: "Critical",
    });

    const percentage = buildProgressBarModel(
      input({ precision: 1, show_percentage: true, min: 0, max: 100 }, {
        state: { frame: { stale: false }, vehicle: { speed: 42.3 } },
      }),
    );
    expect(percentage.numberText).toBe("42.3%");
    expect(percentage.showPercentage).toBe(true);

    const segmented = makeProgressSegmentedModel({
      label: "分段",
      value: 0.65,
      min: 0,
      max: 1,
      segments: 10,
      color: "Base",
      colorRange: [
        { value: 0.5, color: "Positive" },
        { value: 1, color: "Critical" },
      ],
      colorRangeSegmented: true,
      showBackground: true,
      outerBorder: false,
    });
    expect(segmented.segments).toBe(10);
    expect(segmented.cells).toHaveLength(10);
    expect(segmented.cells.slice(0, 5).every((cell) => cell.tone === "Positive")).toBe(true);
    expect(segmented.cells.slice(5).every((cell) => cell.tone === "Critical")).toBe(true);
    expect(segmented.cells[5]?.weight).toBe(100);
    expect(segmented.cells[6]?.weight).toBe(60);
    expect(segmented.cells[7]?.weight).toBe(20);

    expect(
      buildProgressSegmentedModel(
        input(
          { segments: 999, color_range_segmented: false, show_percentage: true, min: 0, max: 10 },
          { state: { frame: { stale: false }, vehicle: { speed: 5 } } },
        ),
      ),
    ).toMatchObject({ segments: 32, numberText: "50%", colorRangeSegmented: false });

    const fill = buildProgressFillModel(
      input({ orientation: "vertical", min: 0, max: 10 }, { state: { frame: { stale: false }, vehicle: { speed: 4 } } }),
    );
    expect(fill).toMatchObject({ orientation: "vertical", progress: 0.4 });
    expect(buildProgressFillModel(input({ orientation: "bad" }, { state: null }))).toMatchObject({
      orientation: "auto",
      valid: false,
      progress: 0,
      numberText: "--",
    });

    expect(buildProgressCircleModel(input({ reverse: true, min: 0, max: 10 }, { state: { frame: { stale: false }, vehicle: { speed: 3 } } }))).toMatchObject({
      reverse: true,
      progress: 0.3,
    });
    const circleSeg = buildProgressCircleSegmentedModel(
      input(
        { reverse: true, segments: 12, color_range_segmented: true, min: 0, max: 10 },
        { state: { frame: { stale: false }, vehicle: { speed: 3 } } },
      ),
    );
    expect(circleSeg).toMatchObject({ reverse: true, segments: 12 });
    expect(circleSeg.cells).toHaveLength(12);
  });

  it("D 批：trace 模型按窗口过滤并格式化读数", () => {
    const model = buildTraceModel(
      input(
        {
          label: "速度",
          unit: "m/s",
          precision: 0,
          min: 0,
          max: 100,
          window_s: 10,
          color: "Base",
          color_range: [{ value: 0.5, color: "Positive" }, { value: 1, color: "Critical" }],
        },
        { state: { frame: { stale: false }, vehicle: { speed: 80 } } },
      ),
      {
        now: 20000,
        samples: [
          { value: 10, timestamp: 9000 },
          { value: 20, timestamp: 12000 },
          { value: null, timestamp: 14000 },
          { value: 80, timestamp: 18000 },
        ],
      },
    );
    expect(model).toMatchObject({
      label: "速度",
      unit: "m/s",
      numberText: "80",
      valid: true,
      min: 0,
      max: 100,
      windowS: 10,
      tone: "Critical",
    });
    expect(model.samples.map((sample) => sample.timestamp)).toEqual([12000, 14000, 18000]);
  });

  it("兼容工厂对旧平铺 props 保持同等规范化", () => {
    expect(makeValueModel({ value: 1.23, precision: 2 })).toMatchObject({
      valueText: "1.23",
      valid: true,
    });
  });
});

describe("P1 trace 宿主采样与预设切换隔离", () => {
  it("同一状态更新只采一次，切换预设同 ID 实例清空历史", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(10_000));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      width: 240,
      height: 56,
      top: 0,
      left: 0,
      right: 240,
      bottom: 56,
      toJSON: () => ({}),
    } as DOMRect);

    const layout = { type: "grid" as const, columns: 8, rows: 4, cell_size: 60 };
    const preset: Preset = {
      schema_version: 1,
      name: "曲线采样",
      style: { border: false, background: true },
      layout,
      components: [
        {
          id: "same-instance",
          component: "trace",
          component_version: 1,
          placement: { x: 0, y: 0, w: 4, h: 1 },
          config: { label: "速度", unit: "m/s", precision: 0, min: 0, max: 100, window_s: 10 },
          binding: { path: "vehicle.speed" },
        },
      ],
    };
    const wrapper = mount(PresetRenderer, {
      props: { preset, presetKey: "preset-a", state: { vehicle: { speed: 10 } } },
    });
    await nextTick();
    expect(wrapper.find(".ui-trace__svg").exists()).toBe(false);

    // 一次状态更新只产生一个新样本：两个样本应只有一段 2 点折线。
    vi.setSystemTime(new Date(12_000));
    await wrapper.setProps({ state: { vehicle: { speed: 50 } } });
    await nextTick();
    expect(wrapper.find(".ui-trace__svg").exists()).toBe(true);
    let line = wrapper.findAll("path").find((path) => path.attributes("fill") === "none");
    expect(line?.attributes("d")?.match(/L/g)).toHaveLength(1);
    expect(line?.attributes("d")).toContain("M 0.000");
    expect(line?.attributes("d")).toContain("L 100.000");

    // 其他 props 变化不重复采样。
    await wrapper.setProps({ selectedId: "same-instance" });
    await nextTick();
    line = wrapper.findAll("path").find((path) => path.attributes("fill") === "none");
    expect(line?.attributes("d")?.match(/L/g)).toHaveLength(1);

    vi.setSystemTime(new Date(14_000));
    await wrapper.setProps({ state: { vehicle: { speed: 80 } } });
    await nextTick();
    line = wrapper.findAll("path").find((path) => path.attributes("fill") === "none");
    expect(line?.attributes("d")?.match(/L/g)).toHaveLength(2);

    // 同实例 ID 切换到另一份预设：按 presetKey 重建，旧采样历史不能带入。
    await wrapper.setProps({
      presetKey: "preset-b",
      state: { vehicle: { speed: 30 } },
    });
    await nextTick();
    expect(wrapper.find(".ui-trace__svg").exists()).toBe(false);
  });

  it("采样器在时间窗口外淘汰旧样本，缺失/STALE 不追加", () => {
    const sampler = new TraceSampler();
    sampler.record(10, false, 1000, 10);
    sampler.record(null, false, 2000, 10);
    sampler.record(20, true, 3000, 10);
    sampler.record(30, false, 4000, 10);
    expect(sampler.snapshot(4000, 10)).toEqual([
      { value: 10, timestamp: 1000 },
      { value: 30, timestamp: 4000 },
    ]);
    sampler.record(40, false, 12_500, 10);
    expect(sampler.snapshot(12_500, 10)).toEqual([
      { value: 30, timestamp: 4000 },
      { value: 40, timestamp: 12_500 },
    ]);
    sampler.clear();
    expect(sampler.snapshot(12_500, 10)).toEqual([]);
  });
});
