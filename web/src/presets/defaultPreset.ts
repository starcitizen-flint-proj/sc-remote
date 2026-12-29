import type { Preset } from "./types";

export const defaultPreset: Preset = {
  schema_version: 1,
  name: "默认只读面板",
  description: "合成示例：只读显示组件与状态绑定，不包含任何动作绑定。",
  style: { border: false, background: true },
  layout: { type: "grid", columns: 12, rows: 6, cell_size: 48 },
  components: [
    {
      id: "speed",
      component: "value",
      component_version: 1,
      placement: { x: 0, y: 0, w: 4, h: 2 },
      config: { label: "速度", unit: "m/s", precision: 1 },
      binding: { path: "vehicle.flight.instruments.speed" },
    },
    {
      id: "hydrogen",
      component: "progress_bar",
      component_version: 1,
      placement: { x: 4, y: 0, w: 4, h: 2 },
      config: { label: "氢燃料", show_percentage: true },
      binding: { path: "vehicle.flight.instruments.hydrogen_fuel" },
    },
    {
      id: "game-state",
      component: "lamp",
      component_version: 1,
      placement: { x: 8, y: 0, w: 4, h: 2 },
      config: { content: "游戏状态", color: "Base" },
      binding: {
        path: "game.state",
        cases: [
          { match: { in: ["GAME_STATE_IN_GAME"] }, hint: "游戏内", color: "Positive" },
          { match: { in: ["GAME_STATE_FRONT_END"] }, hint: "主菜单", color: "Base" },
          { match: { in: ["GAME_STATE_LOADING"] }, hint: "加载中", color: "Moderate" },
        ],
        default: { hint: "--", color: "Disabled" },
      },
    },
    {
      id: "landed",
      component: "lamp",
      component_version: 1,
      placement: { x: 0, y: 2, w: 4, h: 2 },
      config: { content: "着陆状态", color: "Base" },
      binding: {
        path: "vehicle.flight.state.is_landed",
        cases: [
          { match: { eq: true }, hint: "已着陆", color: "Positive" },
          { match: { eq: false }, hint: "飞行中", color: "Base" },
        ],
        default: { hint: "--", color: "Disabled" },
      },
    },
  ],
};
