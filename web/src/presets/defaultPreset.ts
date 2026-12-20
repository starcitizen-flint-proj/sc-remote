import type { Preset } from "./types";

export const defaultPreset: Preset = {
  schema_version: 1,
  name: "默认只读面板",
  description: "Phase 1A 合成示例：仅显示规范化状态，不包含任何动作绑定。",
  layout: { type: "grid", columns: 2, gap: 12 },
  components: [
    {
      id: "speed",
      component: "value_text",
      component_version: 1,
      config: { label: "速度", unit: "m/s", precision: 1 },
      binding: { path: "vehicle.flight.instruments.speed" },
    },
    {
      id: "hydrogen",
      component: "progress_bar",
      component_version: 1,
      config: { label: "氢燃料", min: 0, max: 1 },
      binding: { path: "vehicle.flight.instruments.hydrogen_fuel" },
    },
    {
      id: "game-state",
      component: "status_indicator",
      component_version: 1,
      config: {
        label: "游戏状态",
        mapping: {
          GAME_STATE_IN_GAME: { label: "游戏内", tone: "ok" },
          GAME_STATE_FRONT_END: { label: "主菜单", tone: "neutral" },
          GAME_STATE_LOADING: { label: "加载中", tone: "warn" },
        },
      },
      binding: { path: "game.state" },
    },
    {
      id: "landed",
      component: "boolean_indicator",
      component_version: 1,
      config: { label: "着陆状态", true_label: "已着陆", false_label: "飞行中" },
      binding: { path: "vehicle.flight.state.is_landed" },
    },
  ],
};
