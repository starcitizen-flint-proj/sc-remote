// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import presetSchema from "../../contracts/presets/v1/preset.schema.json";
import PanelEditorDrawer from "../src/components/PanelEditorDrawer.vue";
import SchemaForm from "../src/components/SchemaForm.vue";
import SchemaPathPicker from "../src/components/SchemaPathPicker.vue";
import {
  getComponentCatalog,
  getPresetConcepts,
  type CatalogFieldHelp,
} from "../src/catalog/presetCatalog";
import { defaultPreset } from "../src/presets/defaultPreset";
import { useEditorStore } from "../src/stores/editor";
import { useNormalizedState } from "../src/stores/normalizedState";
import { usePresetStore } from "../src/stores/preset";

type Schema = Record<string, unknown>;
const DEFS = (presetSchema as unknown as { $defs: Record<string, Schema> }).$defs;
const GLOBAL_FIELD_HELP: Record<string, CatalogFieldHelp> = Object.fromEntries(
  getPresetConcepts().topics.flatMap((topic) => Object.entries(topic.fields ?? {})),
);

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  setActivePinia(createPinia());
});

describe("编辑器配置帮助", () => {
  it("SchemaForm 按语义目录显示中文字段标题、逐项说明与示例", () => {
    const catalog = getComponentCatalog("value");
    expect(catalog).toBeDefined();
    const wrapper = mount(SchemaForm, {
      props: {
        schema: DEFS.valueConfig ?? {},
        modelValue: {
          label: "速度",
          unit: "m/s",
          warning_lamp: { enabled: true, ranges: [{ color: "Critical", value: 0.2 }] },
        },
        help: catalog?.config,
      },
    });
    expect(wrapper.text()).toContain("标签");
    expect(wrapper.text()).toContain("小数位数");
    expect(wrapper.text()).toContain("警示灯");
    expect(wrapper.text()).toContain("启用警示灯");
    expect(wrapper.find('[data-help-for="label"]').text()).toContain("显示在数值旁的说明文本");
    expect(wrapper.find('[data-help-for="warning_lamp.enabled"]').text()).toContain(
      "是否显示警示灯",
    );
    expect(wrapper.find('[data-help-for="warning_lamp.ranges[].value"]').text()).toContain(
      "按绑定值比较的上界",
    );
    expect(wrapper.text()).toContain("示例：0.2");
  });

  it("binding/action 通用字段使用概念说明，嵌套条件字段也能命中", () => {
    const wrapper = mount(SchemaForm, {
      props: {
        schema: DEFS.lampBinding ?? {},
        modelValue: {
          path: "vehicle.flight.state.is_landed",
          cases: [{ match: { eq: true }, hint: "已着陆", color: "Positive" }],
          default: { hint: "--", color: "Base" },
        },
        help: GLOBAL_FIELD_HELP,
        pathPicker: true,
      },
    });
    expect(wrapper.text()).toContain("状态路径");
    expect(wrapper.text()).toContain("条件列表");
    expect(wrapper.find('[data-help-for="path"]').text()).toContain("绑定到规范化状态树");
    expect(wrapper.find('[data-help-for="cases"]').text()).toContain("第一条命中生效");
    // 嵌套路径 cases[].match 不在帮助表里，应按叶子键 match/eq 回退命中概念说明。
    expect(wrapper.find('[data-help-for="cases[].match"]').text()).toContain("多个键按 AND 组合");
    expect(wrapper.find('[data-help-for="cases[].match.eq"]').text()).toContain(
      "状态值等于给定值",
    );
    expect(wrapper.find('[data-help-for="cases[].hint"]').text()).toContain("提示文字");
    expect(wrapper.find('[data-help-for="default"]').text()).toContain("未命中、路径缺失");
  });

  it("路径选择器显示中文标签、类型、单位、当前值与目录选择项", async () => {
    const state = {
      vehicle: {
        flight: {
          instruments: {
            speed: 143.2,
            hydrogen_fuel: 0.45,
          },
        },
        flightSettings: {},
      },
      game: { state: "GAME_STATE_IN_GAME" },
    };
    const wrapper = mount(SchemaForm, {
      props: {
        schema: DEFS.pathBinding ?? {},
        modelValue: { path: "vehicle.flight.instruments.speed" },
        help: GLOBAL_FIELD_HELP,
        pathPicker: true,
        currentState: state,
      },
    });
    const picker = wrapper.findComponent(SchemaPathPicker);
    expect(picker.exists()).toBe(true);
    const meta = picker.find(".path-picker__meta").text();
    expect(meta).toContain("速度");
    expect(meta).toContain("数值");
    expect(meta).toContain("m/s");
    expect(picker.find(".path-picker__summary").text()).toContain("载具当前飞行速度");
    expect(picker.find(".path-picker__current").text()).toBe("当前值：143.2");

    const options = picker.findAll(".path-picker__select option");
    expect(options.length).toBeGreaterThan(20);
    expect(options.some((option) => option.text().includes("氢燃料"))).toBe(true);

    const search = picker.find(".path-picker__search");
    await search.setValue("氢燃料");
    const filtered = picker.findAll(".path-picker__select option");
    expect(filtered.length).toBe(2); // “不选择” + 氢燃料
    expect(filtered.some((option) => option.text().includes("hydrogen_fuel"))).toBe(true);

    await picker.find(".path-picker__select").setValue("vehicle.flight.instruments.hydrogen_fuel");
    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted?.at(-1)).toEqual([{ path: "vehicle.flight.instruments.hydrogen_fuel" }]);
  });

  it("路径选择器对未知路径给出告警并支持枚举含义显示", () => {
    const unknown = mount(SchemaPathPicker, {
      props: {
        modelValue: "vehicle.flight.instruments.not_a_field",
        currentState: { vehicle: { flight: { instruments: {} } } },
      },
    });
    expect(unknown.find(".path-picker__warn").text()).toContain("未出现在状态路径目录中");
    expect(unknown.find(".path-picker__current").text()).toBe("当前值：缺失");

    const enumValue = mount(SchemaPathPicker, {
      props: {
        modelValue: "game.state",
        currentState: { game: { state: "GAME_STATE_IN_GAME" } },
      },
    });
    expect(enumValue.find(".path-picker__meta").text()).toContain("枚举");
    expect(enumValue.find(".path-picker__current").text()).toContain("GAME_STATE_IN_GAME（游戏内）");
  });
});

describe("编辑器两层帮助接入", () => {
  function setupEditorPreset() {
    const presetStore = usePresetStore();
    expect(
      presetStore.setPreset({
        ...structuredClone(defaultPreset),
        layout: { type: "grid", columns: 12, rows: 6, cell_size: 32 },
        components: [],
      }),
    ).toBe(true);
    const editor = useEditorStore();
    editor.setEditing(true);
    return { presetStore, editor };
  }

  it("添加组件菜单在选择组件后显示职责与适用/不适用提示", async () => {
    setupEditorPreset();
    const wrapper = mount(PanelEditorDrawer);
    const select = wrapper.find('select[aria-label="组件类型"]');
    expect(select.exists()).toBe(true);
    const initialTip = wrapper.find('[data-testid="component-add-tip"]');
    expect(initialTip.text()).toContain("数值");
    expect(initialTip.text()).toContain("数值读数");

    await select.setValue("progress_segmented");
    const tip = wrapper.find('[data-testid="component-add-tip"]');
    expect(tip.text()).toContain("分段进度条");
    expect(tip.text()).toContain("离散格子");
    expect(tip.text()).toContain("适合：");
    expect(tip.text()).toContain("不适合：");
    expect(tip.text()).toContain("连续轨道填充");

    await select.setValue("title");
    expect(wrapper.find('[data-testid="component-add-tip"]').text()).toContain("静态标题");
  });

  it("选中组件后配置字段显示帮助，绑定区域显示路径选择器与实时当前值", async () => {
    const { editor } = setupEditorPreset();
    expect(editor.addComponent("value")).toBe("value-1");
    const normalized = useNormalizedState();
    normalized.state = { vehicle: { flight: { instruments: { speed: 123.4 } } } };
    await nextTick();

    const wrapper = mount(PanelEditorDrawer);
    expect(wrapper.text()).toContain("数值读数");
    expect(wrapper.find('[data-help-for="precision"]').text()).toContain("显示数值保留的小数位数");
    expect(wrapper.find('[data-help-for="label"]').text()).toContain("显示在数值旁的说明文本");

    expect(wrapper.find("details.editor-drawer__help summary").text()).toContain("binding 说明");
    const picker = wrapper.findComponent(SchemaPathPicker);
    expect(picker.exists()).toBe(true);
    expect(picker.find(".path-picker__meta").text()).toContain("速度");
    expect(picker.find(".path-picker__current").text()).toBe("当前值：123.4");
  });

  it("输入组件显示 action 说明与动作字段帮助", async () => {
    const { editor } = setupEditorPreset();
    expect(editor.addComponent("confirm")).toBe("confirm-1");
    const wrapper = mount(PanelEditorDrawer);
    const summaries = wrapper.findAll("details.editor-drawer__help summary").map((item) => item.text());
    expect(summaries.some((text) => text.includes("action 说明"))).toBe(true);
    expect(wrapper.find('[data-help-for="action_name"]').text()).toContain("要触发的游戏动作标识");
    expect(wrapper.find('[data-help-for="confirm_window_ms"]').text()).toContain(
      "首次点击后等待第二次点击",
    );
  });

  it("binding 表单修改路径后即时保存并保留", async () => {
    const { editor, presetStore } = setupEditorPreset();
    expect(editor.addComponent("value")).toBe("value-1");
    const wrapper = mount(PanelEditorDrawer);
    const picker = wrapper.findComponent(SchemaPathPicker);
    expect(picker.exists()).toBe(true);

    const input = picker.find(".path-picker__input");
    (input.element as HTMLInputElement).value = "vehicle.flight.instruments.alt";
    await input.trigger("input");
    const normalized = useNormalizedState();
    normalized.state = { vehicle: { flight: { instruments: { altitude: 12 } } } };
    await nextTick();
    expect((input.element as HTMLInputElement).value).toBe("vehicle.flight.instruments.alt");
    (input.element as HTMLInputElement).value = "vehicle.flight.instruments.altitude";
    await input.trigger("input");
    await input.trigger("change");
    await nextTick();
    expect(
      presetStore.preset.components.find((item) => item.id === "value-1")?.binding?.path,
    ).toBe("vehicle.flight.instruments.altitude");

    const select = wrapper.findComponent(SchemaPathPicker).find(".path-picker__select");
    const targetPath = "vehicle.flight.instruments.hydrogen_fuel";
    (select.element as HTMLSelectElement).value = targetPath;
    const targetOption = select
      .findAll("option")
      .find((option) => (option.element as HTMLOptionElement).value === targetPath);
    expect(targetOption).toBeDefined();
    targetOption?.element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    normalized.state = { vehicle: { flight: { instruments: { speed: 1 } } } };
    await nextTick();
    expect((select.element as HTMLSelectElement).value).toBe(targetPath);
    await select.trigger("input");
    await nextTick();
    expect(
      presetStore.preset.components.find((item) => item.id === "value-1")?.binding?.path,
    ).toBe(targetPath);

    const secondPath = "vehicle.flight.instruments.altitude";
    await select.setValue(secondPath);
    await nextTick();
    expect(
      presetStore.preset.components.find((item) => item.id === "value-1")?.binding?.path,
    ).toBe(secondPath);
  });

  it("switch 的拆分可用性绑定路径也可以从表单修改", async () => {
    const { editor, presetStore } = setupEditorPreset();
    presetStore.setPreset({
      ...structuredClone(defaultPreset),
      layout: { type: "grid", columns: 16, rows: 24, cell_size: 60 },
      components: [
        {
          id: "test-switch",
          component: "switch",
          component_version: 1,
          placement: { x: 0, y: 0, w: 4, h: 2 },
          config: { label: "测试开关", orientation: "auto" },
          binding: {
            path: "vehicle.flight.settings.ifcs_coupled.active",
            cases: [
              { match: { eq: true }, state: "on" },
              { match: { eq: false }, state: "off" },
            ],
            default: { state: "off" },
            enabled_path: "",
            enabled_cases: [],
          },
          action: {
            on: { action_name: "v_lights" },
            off: { action_name: "v_lights" },
          },
        },
      ],
    });
    editor.setEditing(true);
    editor.select("test-switch");
    const wrapper = mount(PanelEditorDrawer);
    const pickers = wrapper.findAllComponents(SchemaPathPicker);
    expect(pickers).toHaveLength(2);
    const pathInput = pickers[0]!.find(".path-picker__input");
    await pathInput.setValue("vehicle.lights_enabled");
    await pathInput.trigger("change");
    await nextTick();
    expect(presetStore.preset.components[0]?.binding?.path).toBe("vehicle.lights_enabled");

    const enabledSelect = pickers[1]!.find(".path-picker__select");
    await enabledSelect.setValue("vehicle.flight.settings.ifcs_coupled.enabled");
    await nextTick();
    expect(presetStore.preset.components[0]?.binding?.enabled_path).toBe(
      "vehicle.flight.settings.ifcs_coupled.enabled",
    );
    expect(presetStore.preset.components[0]?.binding?.enabled_cases).toEqual([
      { match: { eq: true }, enabled: true },
      { match: { eq: false }, enabled: false },
    ]);
  });
});
